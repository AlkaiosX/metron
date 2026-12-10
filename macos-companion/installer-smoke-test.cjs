/* Real macOS install/remove checks in a disposable, browser-invisible folder.
 * HOME is never changed; no test connects Chrome or starts native recording.
 */
'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const test = require('node:test');

const execute = promisify(execFile);
const installScript = path.join(__dirname, 'install.command');
const uninstallScript = path.join(__dirname, 'uninstall.command');
const extensionID = 'abcdefghijklmnopabcdefghijklmnop';
const macOSOnly = { skip: process.platform !== 'darwin' };

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'metron-installer-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  // Quotes and spaces exercise the real manifest's path escaping.
  const support = path.join(directory, 'Support "with quotes"');
  return {
    directory, support,
    env: { ...process.env, METRON_ACTIVITY_TEST_SUPPORT_DIR: support },
    installation: path.join(support, 'MetronActivity'),
    hosts: path.join(support, 'Google', 'Chrome', 'NativeMessagingHosts'),
    binary: path.join(support, 'MetronActivity', 'metron-activity-host'),
    marker: path.join(support, 'MetronActivity', '.metron-activity-owner'),
    uninstaller: path.join(support, 'MetronActivity', 'uninstall.command'),
    manifest: path.join(support, 'Google', 'Chrome', 'NativeMessagingHosts', 'com.metron.activity.json')
  };
}

async function run(command, args, env) {
  try {
    const output = await execute(command, args, { env, timeout: 60000, maxBuffer: 1024 * 1024 });
    return { code: 0, ...output };
  } catch (error) {
    if (!Number.isInteger(error.code) || error.killed) throw error;
    return { code: error.code, stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}

function succeeded(result) {
  assert.equal(result.code, 0, result.stderr || result.stdout || 'Command failed.');
}

async function absent(file) {
  await assert.rejects(fs.lstat(file), error => error.code === 'ENOENT', `No file should exist at ${file}`);
}

test('invalid extension IDs cannot create an installation', macOSOnly, async t => {
  const f = await fixture(t);
  for (const invalidID of ['a'.repeat(31), 'a'.repeat(33), 'q'.repeat(32), 'A'.repeat(32)]) {
    const result = await run('/bin/bash', [installScript, invalidID], f.env);
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /exactly 32 lowercase letters/);
    await absent(f.support);
  }
});

test('a relative test destination is refused before writing files', macOSOnly, async t => {
  const f = await fixture(t);
  const env = { ...f.env, METRON_ACTIVITY_TEST_SUPPORT_DIR: 'relative-test-destination' };
  const result = await run('/bin/bash', [installScript, extensionID], env);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /absolute path/);
  await absent(f.support);
});

test('install, ownership checks, and uninstall preserve unrelated files', macOSOnly, async t => {
  const f = await fixture(t);
  succeeded(await run('/bin/bash', [installScript, extensionID], f.env));

  const originalManifest = await fs.readFile(f.manifest, 'utf8');
  const manifest = JSON.parse(originalManifest);
  assert.equal(manifest.name, 'com.metron.activity');
  assert.equal(manifest.type, 'stdio');
  assert.equal(manifest.path, f.binary);
  assert.deepEqual(manifest.allowed_origins, [`chrome-extension://${extensionID}/`]);
  assert.equal((await fs.stat(f.installation)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(f.binary)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(f.uninstaller)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(f.manifest)).mode & 0o777, 0o600);
  const originalMarker = await fs.readFile(f.marker, 'utf8');
  assert.equal(originalMarker, 'com.metron.activity:v1\n');

  const selfTest = await run(f.binary, ['--self-test'], f.env);
  succeeded(selfTest);
  assert.equal(selfTest.stdout, '', 'the self-test must not emit unframed stdout');
  assert.match(selfTest.stderr, /Self-test passed .*no activity sampled/);

  const unrelatedInInstallation = path.join(f.installation, 'keep-this-file.txt');
  const unrelatedHost = path.join(f.hosts, 'com.example.unrelated.json');
  const unrelatedOutside = path.join(f.directory, 'outside-installation.txt');
  await fs.writeFile(unrelatedInInstallation, 'Unrelated local file.\n');
  await fs.writeFile(unrelatedHost, '{"name":"com.example.unrelated"}\n');
  await fs.writeFile(unrelatedOutside, 'Outside the installation.\n');

  // Refuse to remove files when either proof of ownership is changed.
  await fs.writeFile(f.marker, 'not-this-companion\n');
  const badOwner = await run('/bin/bash', [f.uninstaller, '--yes'], f.env);
  assert.notEqual(badOwner.code, 0);
  assert.match(badOwner.stderr, /ownership marker/);
  assert.equal(await fs.readFile(f.manifest, 'utf8'), originalManifest);
  await fs.access(f.binary);
  await fs.writeFile(f.marker, originalMarker);

  await fs.writeFile(f.manifest, JSON.stringify({ ...manifest, path: path.join(f.directory, 'another-binary') }));
  const badManifest = await run('/bin/bash', [f.uninstaller, '--yes'], f.env);
  assert.notEqual(badManifest.code, 0);
  assert.match(badManifest.stderr, /manifest is different/);
  await fs.access(f.binary);
  assert.equal(await fs.readFile(f.marker, 'utf8'), originalMarker);
  await fs.writeFile(f.manifest, originalManifest);

  // This is the documented unattended flag, used only inside this temporary
  // fixture. There is no physical user prompt or Chrome connection involved.
  succeeded(await run('/bin/bash', [f.uninstaller, '--yes'], f.env));
  for (const owned of [f.binary, f.uninstaller, f.marker, f.manifest]) await absent(owned);
  assert.deepEqual(await fs.readdir(f.installation), ['keep-this-file.txt']);
  assert.equal(await fs.readFile(unrelatedInInstallation, 'utf8'), 'Unrelated local file.\n');
  assert.equal(await fs.readFile(unrelatedHost, 'utf8'), '{"name":"com.example.unrelated"}\n');
  assert.equal(await fs.readFile(unrelatedOutside, 'utf8'), 'Outside the installation.\n');
});
