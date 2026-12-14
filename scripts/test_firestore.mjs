// Run both Friends suites against one disposable emulator. No CLI, login or download.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const host = '127.0.0.1';
const project = 'demo-metron-friends';
const sha256 = '9b6498b7f62714d67f48f59b3818883cd682dbcd46b9f59511de81c97bb5166c';
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';

async function verifiedJar() {
  if (!process.env.FIRESTORE_EMULATOR_JAR) {
    throw new Error('Set FIRESTORE_EMULATOR_JAR to the local v1.22.0 JAR. See docs/FRIENDS.md.');
  }
  const jar = resolve(process.env.FIRESTORE_EMULATOR_JAR);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(jar)) hash.update(chunk);
  if (hash.digest('hex') !== sha256) throw new Error('Firestore v1.22.0 JAR failed SHA-256 verification.');
  return jar;
}

async function localPorts() {
  const servers = [createServer(), createServer()];
  try {
    for (const server of servers) {
      server.listen(0, host);
      await once(server, 'listening');
    }
    return servers.map(server => String(server.address().port));
  } finally {
    for (const server of servers) server.close();
  }
}

async function stop(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const force = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await exited; } finally { clearTimeout(force); }
}

async function run(jar, home) {
  // Deliberately omit credentials, cloud config, proxy settings and Java/Node options.
  const env = {
    HOME: home, PATH: process.env.PATH, LANG: 'en_US.UTF-8', TZ: 'Europe/Athens',
    NO_PROXY: '127.0.0.1,localhost', GCLOUD_PROJECT: project, GOOGLE_CLOUD_PROJECT: project
  };
  const version = spawnSync(java, ['-version'], { env, encoding: 'utf8', timeout: 10000 });
  if (version.status !== 0 || !/version "21[."]/.test(version.stderr + version.stdout)) {
    throw new Error('Provide Java 21 via JAVA_HOME or PATH. See docs/FRIENDS.md.');
  }
  const [port, websocket] = await localPorts();
  const endpoint = host + ':' + port;
  const emulator = spawn(java, [
    '-Xms64m', '-Xmx512m', '-XX:ActiveProcessorCount=2', '-Duser.home=' + home,
    '-jar', jar, '--host', host, '--port', port, '--websocket_port', websocket,
    '--project_id', project, '--single_project_mode', '--single_project_mode_error',
    '--rules', join(root, 'firestore.rules')
  ], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let tests, timer, log = '';
  const failure = Promise.withResolvers();
  const interrupt = () => failure.reject(new Error('Interrupted.'));
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    emulator.once('error', failure.reject);
    emulator.once('exit', () => failure.reject(new Error('Emulator stopped unexpectedly.')));
    const ready = Promise.withResolvers();
    for (const stream of [emulator.stdout, emulator.stderr]) {
      stream.on('data', chunk => {
        log = (log + chunk).slice(-4096);
        if (log.replaceAll('\r', '').includes('API endpoint: http://' + endpoint + '\n')) ready.resolve();
      });
    }
    timer = setTimeout(() => failure.reject(new Error('Emulator startup timed out.')), 40000);
    await Promise.race([ready.promise, failure.promise]);
    clearTimeout(timer);
    console.log('Firestore emulator ready on', endpoint, 'for', project);
    tests = spawn(process.execPath, [
      '--test', '--test-concurrency=1', 'tests/friends-rules.test.cjs', 'tests/friends-controller.test.cjs'
    ], {
      cwd: root, stdio: 'inherit',
      env: { ...env, FIRESTORE_EMULATOR_HOST: endpoint }
    });
    timer = setTimeout(() => failure.reject(new Error('Friends tests timed out.')), 180000);
    const [exitCode] = await Promise.race([once(tests, 'exit'), failure.promise]);
    process.exitCode = exitCode ?? 1;
  } catch (error) {
    if (log) console.error(log);
    throw error;
  } finally {
    clearTimeout(timer);
    await Promise.all([stop(tests), stop(emulator)]);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}

try {
  const jar = await verifiedJar();
  const home = await mkdtemp(join(tmpdir(), 'metron-emulator-'));
  try {
    await run(jar, home);
  } finally {
    try { await rm(home, { recursive: true, force: true }); }
    catch (error) { console.warn('Temporary emulator directory still present:', error.message); }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
