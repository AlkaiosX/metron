import AppKit
import CoreGraphics
import Darwin
import Foundation

// Chrome Native Messaging host: com.metron.activity.
// The normal entry point never writes unframed data to stdout, persists samples,
// reads documents, launches commands, or opens network connections.
private enum HostLimits {
    static let maximumInputBytes = 65_536
    static let maximumOutputBytes = 4_096
    static let sampleInterval: TimeInterval = 1
    static let maximumObservedGapMS: Int64 = 2_500
    static let defaultIdleSeconds = 120
}

private enum HostError: Error {
    case invalidLength
    case truncatedFrame
    case invalidCommand
    case outputFailure
}

private enum Command: Equatable {
    case start(idleSeconds: Int)
    case stop

    private struct Envelope: Decodable {
        let v: Int
        let type: String
        let idleSeconds: Int?
    }

    static func decode(_ data: Data) throws -> Command {
        guard !data.isEmpty, data.count <= HostLimits.maximumInputBytes,
              String(data: data, encoding: .utf8) != nil,
              let envelope = try? JSONDecoder().decode(Envelope.self, from: data),
              envelope.v == 1 else {
            throw HostError.invalidCommand
        }
        switch envelope.type {
        case "start":
            let seconds = envelope.idleSeconds ?? HostLimits.defaultIdleSeconds
            guard (15...3_600).contains(seconds) else { throw HostError.invalidCommand }
            return .start(idleSeconds: seconds)
        case "stop":
            guard envelope.idleSeconds == nil else { throw HostError.invalidCommand }
            return .stop
        default:
            throw HostError.invalidCommand
        }
    }
}

// A streaming decoder retains at most one 4-byte header and one 64 KiB payload.
// It handles fragmented headers/bodies and multiple messages in the same read.
private struct FrameDecoder {
    private var header = Data()
    private var payload = Data()
    private var expectedLength: Int?

    var hasPartialFrame: Bool { !header.isEmpty || expectedLength != nil }

    mutating func receive(_ chunk: Data, onFrame: (Data) throws -> Void) throws {
        var offset = 0
        while offset < chunk.count {
            if expectedLength == nil {
                let count = min(4 - header.count, chunk.count - offset)
                header.append(chunk.subdata(in: offset..<(offset + count)))
                offset += count
                if header.count < 4 { continue }
                // Both supported Mac architectures are little-endian. Avoid an
                // unaligned UInt32 load from Data's storage.
                let length = UInt32(header[0]) | (UInt32(header[1]) << 8)
                    | (UInt32(header[2]) << 16) | (UInt32(header[3]) << 24)
                guard length > 0, length <= UInt32(HostLimits.maximumInputBytes) else {
                    throw HostError.invalidLength
                }
                expectedLength = Int(length)
                header.removeAll(keepingCapacity: true)
                payload.reserveCapacity(Int(length))
            }
            guard let length = expectedLength else { continue }
            let count = min(length - payload.count, chunk.count - offset)
            payload.append(chunk.subdata(in: offset..<(offset + count)))
            offset += count
            if payload.count == length {
                let complete = payload
                payload = Data()
                expectedLength = nil
                try onFrame(complete)
            }
        }
    }

    func finish() throws {
        if hasPartialFrame { throw HostError.truncatedFrame }
    }

    static func frame(_ payload: Data) throws -> Data {
        guard !payload.isEmpty, payload.count <= HostLimits.maximumInputBytes else {
            throw HostError.invalidLength
        }
        let length = UInt32(payload.count)
        var result = Data([
            UInt8(truncatingIfNeeded: length),
            UInt8(truncatingIfNeeded: length >> 8),
            UInt8(truncatingIfNeeded: length >> 16),
            UInt8(truncatingIfNeeded: length >> 24)
        ])
        result.append(payload)
        return result
    }
}

private struct Message: Encodable {
    let v = 1
    let type: String
    var at: Int64?
    var kind: String?
    var appId: String?
    var label: String?
    var status: String?
    var message: String?

    static func status(_ value: String, message: String? = nil) -> Message {
        Message(type: "status", status: value, message: message)
    }

    static func sample(at: Int64, kind: String, appId: String? = nil,
                       label: String? = nil) -> Message {
        Message(type: "sample", at: at, kind: kind, appId: appId, label: label)
    }
}

// Bound UTF-16 length as well as payload size, matching JavaScript consumers.
// Do not transmit control characters, file paths, executable paths, or PIDs.
private func safeLabel(_ value: String?, fallback: String = "Unknown application") -> String {
    var result = ""
    var units = 0
    for scalar in (value ?? "").unicodeScalars {
        if CharacterSet.controlCharacters.contains(scalar) { continue }
        let width = scalar.value > 0xffff ? 2 : 1
        if units + width > 80 { break }
        result.unicodeScalars.append(scalar)
        units += width
    }
    result = result.trimmingCharacters(in: .whitespacesAndNewlines)
    return result.isEmpty ? fallback : result
}

private func safeAppID(_ value: String?) -> String {
    guard let value = value, !value.isEmpty, value.utf8.count <= 160,
          value.utf8.allSatisfy({ byte in
              (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122)
                  || (byte >= 48 && byte <= 57) || byte == 45 || byte == 46 || byte == 95
          }) else { return "metron.unknown-app" }
    return value
}

private struct ObservationClock {
    private var lastWallMS: Int64?
    private var lastUptimeMS: UInt64?

    mutating func isContinuous(wallMS: Int64, uptimeMS: UInt64) -> Bool {
        defer {
            lastWallMS = wallMS
            lastUptimeMS = uptimeMS
        }
        guard let wall = lastWallMS, let uptime = lastUptimeMS else { return true }
        guard wallMS >= wall, uptimeMS >= uptime else { return false }
        return wallMS - wall <= HostLimits.maximumObservedGapMS
            && uptimeMS - uptime <= UInt64(HostLimits.maximumObservedGapMS)
    }
}

private func diagnostic(_ message: String) {
    // Callers supply fixed strings only. Never log received payloads or apps.
    let data = Data(("Metron Activity: " + message + "\n").utf8)
    data.withUnsafeBytes { bytes in
        if let base = bytes.baseAddress { _ = Darwin.write(STDERR_FILENO, base, bytes.count) }
    }
}

private final class ActivityHost {
    private var decoder = FrameDecoder()
    private var inputSource: DispatchSourceRead?
    private var timer: Timer?
    private var notificationCenter: NotificationCenter?
    private var observers: [NSObjectProtocol] = []
    private let keepAlivePort = Port()
    private var started = false
    private var finishing = false
    private var idleSeconds = HostLimits.defaultIdleSeconds
    private var clock = ObservationClock()
    private var unavailableReasons = Set<String>()

    func run() -> Never {
        // A stopped reader must never leave sampling alive. Nonblocking I/O also
        // prevents a blocked Chrome pipe from delaying stop/EOF handling.
        signal(SIGPIPE, SIG_IGN)
        for descriptor in [STDIN_FILENO, STDOUT_FILENO] {
            let flags = fcntl(descriptor, F_GETFL)
            guard flags >= 0, fcntl(descriptor, F_SETFL, flags | O_NONBLOCK) >= 0 else {
                diagnostic("Could not initialize the message channel.")
                exit(EXIT_FAILURE)
            }
        }
        let source = DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .main)
        source.setEventHandler { [weak self] in self?.readInput() }
        inputSource = source
        RunLoop.main.add(keepAlivePort, forMode: .common)
        send(.status("ready"))
        source.resume()
        // NSRunningApplication properties and NSWorkspace notifications require
        // a main run loop. No NSWorkspace is accessed before a valid start.
        RunLoop.main.run()
        finish(status: nil, code: EXIT_SUCCESS)
    }

    private func readInput() {
        var bytes = [UInt8](repeating: 0, count: 4_096)
        // Bound work per dispatch so an input flood cannot starve the run loop.
        for _ in 0..<32 {
            let count = bytes.withUnsafeMutableBytes {
                Darwin.read(STDIN_FILENO, $0.baseAddress, $0.count)
            }
            if count > 0 {
                do {
                    try decoder.receive(Data(bytes.prefix(count))) { [self] data in
                        accept(try Command.decode(data))
                    }
                } catch {
                    fail("Invalid native message.")
                }
            } else if count == 0 {
                do { try decoder.finish() }
                catch { fail("Incomplete native message.") }
                finish(status: nil, code: EXIT_SUCCESS)
            } else if errno == EINTR {
                continue
            } else if errno == EAGAIN || errno == EWOULDBLOCK {
                return
            } else {
                fail("Could not read the message channel.")
            }
        }
    }

    private func accept(_ command: Command) {
        switch command {
        case .stop:
            finish(status: .status("stopped"), code: EXIT_SUCCESS)
        case .start(let seconds):
            idleSeconds = seconds
            if started { return } // A repeated start cannot create extra timers.
            started = true
            clock = ObservationClock()
            registerAvailabilityNotifications()
            let timer = Timer(timeInterval: HostLimits.sampleInterval, repeats: true) { [weak self] _ in
                self?.sample()
            }
            timer.tolerance = 0.1
            self.timer = timer
            RunLoop.main.add(timer, forMode: .common)
            sample()
        }
    }

    private func registerAvailabilityNotifications() {
        let center = NSWorkspace.shared.notificationCenter
        notificationCenter = center
        let changes: [(Notification.Name, String, Bool)] = [
            (NSWorkspace.willSleepNotification, "sleep", true),
            (NSWorkspace.didWakeNotification, "sleep", false),
            (NSWorkspace.screensDidSleepNotification, "screen", true),
            (NSWorkspace.screensDidWakeNotification, "screen", false),
            (NSWorkspace.sessionDidResignActiveNotification, "session", true),
            (NSWorkspace.sessionDidBecomeActiveNotification, "session", false)
        ]
        for (name, reason, unavailable) in changes {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) {
                [weak self] _ in
                guard let self = self, self.started else { return }
                if unavailable { self.unavailableReasons.insert(reason) }
                else { self.unavailableReasons.remove(reason) }
                // Both sides of a sleep/session transition break attribution.
                // Chrome's idle API supplies the definitive locked state.
                self.send(.sample(at: self.nowMS(), kind: "unavailable"))
                self.clock = ObservationClock()
            })
        }
    }

    private func nowMS() -> Int64 { Int64(Date().timeIntervalSince1970 * 1_000) }

    private func sample() {
        guard started, !finishing else { return }
        let at = nowMS()
        let continuous = clock.isContinuous(
            wallMS: at, uptimeMS: DispatchTime.now().uptimeNanoseconds / 1_000_000
        )
        guard continuous, unavailableReasons.isEmpty else {
            send(.sample(at: at, kind: "unavailable"))
            return
        }
        // Apple's kCGAnyInputEventType macro is ~0 as a CGEventType. Construct
        // that public sentinel explicitly because the C macro is not exposed
        // by every Swift SDK. Read elapsed time only, never individual events.
        guard let anyInput = CGEventType(rawValue: UInt32.max) else {
            send(.sample(at: at, kind: "unavailable"))
            return
        }
        let idle = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyInput)
        guard idle.isFinite, idle >= 0 else {
            send(.sample(at: at, kind: "unavailable"))
            return
        }
        if idle >= Double(idleSeconds) {
            send(.sample(at: at, kind: "idle"))
            return
        }
        guard let app = NSWorkspace.shared.frontmostApplication, !app.isTerminated else {
            send(.sample(at: at, kind: "unavailable"))
            return
        }
        let appID = safeAppID(app.bundleIdentifier)
        if appID == "com.apple.loginwindow" {
            send(.sample(at: at, kind: "unavailable"))
            return
        }
        send(.sample(at: at, kind: "app", appId: appID, label: safeLabel(app.localizedName)))
    }

    private func write(_ message: Message) throws {
        let data = try JSONEncoder().encode(message)
        guard data.count <= HostLimits.maximumOutputBytes else { throw HostError.outputFailure }
        let framed = try FrameDecoder.frame(data)
        try framed.withUnsafeBytes { bytes in
            guard let base = bytes.baseAddress else { throw HostError.outputFailure }
            var offset = 0
            while offset < bytes.count {
                let count = Darwin.write(STDOUT_FILENO, base.advanced(by: offset), bytes.count - offset)
                if count > 0 { offset += count }
                else if count < 0 && errno == EINTR { continue }
                else { throw HostError.outputFailure }
            }
        }
    }

    private func send(_ message: Message) {
        do { try write(message) }
        catch {
            diagnostic("Message channel closed or unavailable.")
            finish(status: nil, code: EXIT_FAILURE)
        }
    }

    private func fail(_ message: String) -> Never {
        diagnostic(message)
        finish(status: .status("error", message: message), code: EXIT_FAILURE)
    }

    private func finish(status: Message?, code: Int32) -> Never {
        finishing = true
        started = false
        timer?.invalidate()
        timer = nil
        if let center = notificationCenter {
            for observer in observers { center.removeObserver(observer) }
        }
        observers.removeAll()
        notificationCenter = nil
        inputSource?.cancel()
        if let status = status { try? write(status) }
        // All observations were memory-only. Exiting also closes the pipe, with
        // no launch agent, daemon, or detached process left running.
        exit(code)
    }
}

// This mode exercises pure framing, decoding, sanitization, and gap rules. It
// deliberately never constructs ActivityHost or accesses NSWorkspace/CG events.
private func selfTest() -> Int32 {
    var assertions = 0
    func check(_ condition: @autoclosure () throws -> Bool, _ name: String) throws {
        guard try condition() else {
            diagnostic("Self-test failed: " + name)
            throw HostError.invalidCommand
        }
        assertions += 1
    }
    func rejects(_ body: () throws -> Void) -> Bool {
        do { try body(); return false } catch { return true }
    }
    do {
        let start = Data(#"{"v":1,"type":"start","idleSeconds":120}"#.utf8)
        let stop = Data(#"{"v":1,"type":"stop"}"#.utf8)
        try check(try Command.decode(start) == .start(idleSeconds: 120), "start command")
        try check(try Command.decode(stop) == .stop, "stop command")
        try check(try Command.decode(Data(#"{"v":1,"type":"start"}"#.utf8)) == .start(idleSeconds: 120), "default idle threshold")
        for invalid in [
            #"{"v":2,"type":"start","idleSeconds":120}"#,
            #"{"v":true,"type":"start","idleSeconds":120}"#,
            #"{"v":1,"type":"shell"}"#,
            #"{"v":1,"type":"start","idleSeconds":0}"#,
            #"{"v":1,"type":"start","idleSeconds":3601}"#,
            #"{"v":1,"type":"start","idleSeconds":1.5}"#,
            #"{"v":1,"type":"start","idleSeconds":true}"#,
            #"{"v":1,"type":"stop","idleSeconds":120}"#,
            #"[]"#, #"null"#, #"not-json"#
        ] {
            try check(rejects { _ = try Command.decode(Data(invalid.utf8)) }, "reject invalid command")
        }
        try check(rejects { _ = try Command.decode(Data([0xff, 0xfe])) }, "reject non-UTF-8 input")
        let first = try FrameDecoder.frame(start)
        let second = try FrameDecoder.frame(stop)
        try check(Array(first.prefix(4)) == [UInt8(start.count), 0, 0, 0], "little-endian header")
        var fragmented = FrameDecoder()
        var received: [Data] = []
        for byte in first + second {
            try fragmented.receive(Data([byte])) { received.append($0) }
        }
        try fragmented.finish()
        try check(received == [start, stop], "fragmented headers and bodies")
        var coalesced = FrameDecoder()
        received = []
        try coalesced.receive(first + second) { received.append($0) }
        try check(received == [start, stop], "coalesced frames")
        for invalidHeader in [Data([0, 0, 0, 0]), Data([1, 0, 1, 0]), Data([255, 255, 255, 255])] {
            var decoder = FrameDecoder()
            try check(rejects { try decoder.receive(invalidHeader) { _ in } }, "reject oversized or empty length")
        }
        for incomplete in [Data([1, 0]), Data([2, 0, 0, 0, 123])] {
            var decoder = FrameDecoder()
            try decoder.receive(incomplete) { _ in }
            try check(rejects { try decoder.finish() }, "reject truncated frame at EOF")
        }
        let maximumPayload = Data(repeating: 32, count: HostLimits.maximumInputBytes)
        var boundary = FrameDecoder()
        var maximumReceived = false
        try boundary.receive(try FrameDecoder.frame(maximumPayload)) { maximumReceived = $0 == maximumPayload }
        try check(maximumReceived, "accept the 64 KiB framing boundary")
        try check(rejects { _ = try FrameDecoder.frame(Data(repeating: 0, count: HostLimits.maximumInputBytes + 1)) }, "reject frame above boundary")
        try check(safeLabel("  Hello\n\u{0}  ") == "Hello", "strip label controls")
        try check(safeLabel(String(repeating: "🟢", count: 100)).utf16.count == 80, "bound Unicode labels")
        try check(safeLabel(nil) == "Unknown application", "missing app name")
        try check(safeAppID("com.google.Chrome") == "com.google.Chrome", "valid app identifier")
        try check(safeAppID(String(repeating: "a", count: 161)) == "metron.unknown-app", "bound app identifier")
        try check(safeAppID("/Applications/Private.app") == "metron.unknown-app", "reject paths as identifiers")
        try check(safeAppID(nil) == "metron.unknown-app", "safe app identifier fallback")
        var clock = ObservationClock()
        try check(clock.isContinuous(wallMS: 1_000, uptimeMS: 1_000), "first sample")
        try check(clock.isContinuous(wallMS: 2_000, uptimeMS: 2_000), "normal sample interval")
        try check(!clock.isContinuous(wallMS: 20_000, uptimeMS: 3_000), "sleep or wall-clock gap")
        try check(clock.isContinuous(wallMS: 21_000, uptimeMS: 4_000), "fresh sample after gap")
        try check(!clock.isContinuous(wallMS: 20_000, uptimeMS: 5_000), "clock rollback")
        try check(!clock.isContinuous(wallMS: 21_000, uptimeMS: 20_000), "monotonic scheduling gap")
        let idle = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Message.sample(at: 123, kind: "idle"))) as? [String: Any]
        try check(idle?["appId"] == nil && idle?["label"] == nil, "no stale app on idle sample")
        diagnostic("Self-test passed (\(assertions) checks; no activity sampled).")
        return EXIT_SUCCESS
    } catch {
        diagnostic("Self-test did not complete successfully.")
        return EXIT_FAILURE
    }
}

if CommandLine.arguments.count == 2, CommandLine.arguments[1] == "--self-test" {
    exit(selfTest())
}
// Chrome supplies its caller origin as an argument. It is not logged or used
// as a command. The per-user host manifest allowlists one extension ID.
// Keep a strong owner across the blocking run loop: the input, timer, and
// notification callbacks deliberately hold weak references to avoid cycles.
private let activityHost = ActivityHost()
withExtendedLifetime(activityHost) {
    activityHost.run()
}
