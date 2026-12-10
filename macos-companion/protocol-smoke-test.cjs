/* Stdio integration checks. No test sends start or samples a real application. */
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const test = require('node:test');

const hostPath = process.argv[2];
if (!hostPath) throw new Error('Pass the compiled native host path as the first argument.');

function frame(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}

function decodeFrames(bytes) {
  const messages = [];
  let offset = 0;
  while (offset < bytes.length) {
    assert.ok(bytes.length - offset >= 4, 'stdout has a complete length header');
    const length = bytes.readUInt32LE(offset);
    assert.ok(length > 0 && length <= 4096, 'stdout contains bounded framed JSON only');
    offset += 4;
    assert.ok(bytes.length - offset >= length, 'stdout has a complete JSON body');
    messages.push(JSON.parse(bytes.subarray(offset, offset + length).toString('utf8')));
    offset += length;
  }
  return messages;
}

function runHost(input, { delayMS = 0, splitAt = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(hostPath, ['chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/'], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const output = [];
    let outputBytes = 0;
    let settled = false;
    let inputTimer;
    let fragmentTimer;
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error('Host did not exit promptly after stop/EOF.'));
    }, 4000);
    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(inputTimer);
      clearTimeout(fragmentTimer);
      if (error) reject(error);
      else resolve(result);
    }
    child.stdout.on('data', chunk => {
      outputBytes += chunk.length;
      if (outputBytes > 65536) {
        child.kill('SIGKILL');
        finish(new Error('Host produced unexpectedly large output.'));
      } else output.push(chunk);
    });
    child.stderr.resume(); // Diagnostics are not part of the framing protocol.
    child.stdin.on('error', () => {}); // The host may reject input before EOF.
    child.on('error', error => finish(error));
    child.on('close', (code, signal) => {
      try {
        assert.equal(signal, null, 'host exited without a signal');
        finish(null, { code, messages: decodeFrames(Buffer.concat(output)) });
      } catch (error) { finish(error); }
    });
    child.on('spawn', () => {
      inputTimer = setTimeout(() => {
        if (splitAt > 0) {
          child.stdin.write(input.subarray(0, splitAt));
          fragmentTimer = setTimeout(() => child.stdin.end(input.subarray(splitAt)), 30);
        } else child.stdin.end(input);
      }, delayMS);
    });
  });
}

function assertStatuses(result, expected) {
  assert.deepEqual(result.messages.map(message => message.type), expected.map(() => 'status'));
  assert.deepEqual(result.messages.map(message => message.status), expected);
  assert.ok(result.messages.every(message => message.v === 1));
}

test('launch stays inactive, then stop exits without a sample', async () => {
  const result = await runHost(frame({ v: 1, type: 'stop' }), { delayMS: 1150 });
  assert.equal(result.code, 0);
  assertStatuses(result, ['ready', 'stopped']);
});

test('EOF before start exits without a sample', async () => {
  const result = await runHost(Buffer.alloc(0));
  assert.equal(result.code, 0);
  assertStatuses(result, ['ready']);
});

test('a fragmented stop command is accepted', async () => {
  const result = await runHost(frame({ v: 1, type: 'stop' }), { splitAt: 2 });
  assert.equal(result.code, 0);
  assertStatuses(result, ['ready', 'stopped']);
});

test('unknown commands fail closed', async () => {
  const result = await runHost(frame({ v: 1, type: 'open-file', path: '/not-read' }));
  assert.notEqual(result.code, 0);
  assertStatuses(result, ['ready', 'error']);
  assert.ok(result.messages.at(-1).message.length <= 160);
});

test('an oversized input header is rejected before receiving its payload', async () => {
  const header = Buffer.alloc(4);
  header.writeUInt32LE(65537);
  const result = await runHost(header);
  assert.notEqual(result.code, 0);
  assertStatuses(result, ['ready', 'error']);
});

test('EOF in a partial frame fails closed', async () => {
  const result = await runHost(Buffer.from([10, 0, 0, 0, 123]));
  assert.notEqual(result.code, 0);
  assertStatuses(result, ['ready', 'error']);
});
