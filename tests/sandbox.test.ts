import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import net from 'node:net';
import { LocalSandbox, LocalSandboxProvider, buildSandboxProfile, scrubEnv } from '../src/runner/sandbox/local.js';
import { DockerSandboxProvider } from '../src/runner/sandbox/docker.js';
import { createSandboxProvider, selectSandboxKind } from '../src/runner/sandbox/index.js';
import { EnvironmentError } from '../src/core/errors.js';
import type { Task } from '../src/core/types.js';

function fakeTask(): Task {
  return {
    id: 'fake-task-001',
    title: 'Fake task',
    category: 'coding',
    goal: 'Do nothing.',
    difficulty: 'easy',
    tags: [],
    limits: { steps: 5, seconds: 30 },
    sim: { baseline: 0.5 },
    dir: tmpdir(),
    hasSolution: false,
  };
}

async function withServer<T>(fn: (port: number) => Promise<T>): Promise<T> {
  // A sandboxed client that is killed by the OS profile resets its connection;
  // without an error listener that reset would surface as an uncaught ECONNRESET.
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.end('ok');
  });
  server.on('error', () => {});
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    return await fn(port);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function netClientScript(port: number): string {
  return `node -e "const net=require('net');const s=net.connect({host:'127.0.0.1',port:${port}});s.on('connect',()=>{console.log('CONNECTED');process.exit(0)});s.on('error',e=>{console.log('BLOCKED',e.code);process.exit(0)});setTimeout(()=>{console.log('BLOCKED','timeout');process.exit(0)},2500)"`;
}

test('buildSandboxProfile denies writes outside the root and denies network when asked', () => {
  const profile = buildSandboxProfile({ root: '/private/tmp/sp-root', homeDir: '/Users/example', network: false });
  assert.match(profile, /\(version 1\)/);
  assert.match(profile, /\(deny file-write\*\)/);
  assert.match(profile, /\(allow file-write\* \(subpath "\/private\/tmp\/sp-root"\) \(literal "\/dev\/null"\)\)/);
  assert.match(profile, /\(deny network\*\)/);
  assert.match(profile, /\(deny file-read\* .*"\/Users\/example\/\.ssh".*"\/Users\/example\/\.aws"/);
  assert.match(profile, /"\/Users\/example\/Library\/Keychains"/);

  const online = buildSandboxProfile({ root: '/tmp/sp-root', homeDir: '/home/u', network: true });
  assert.doesNotMatch(online, /\(deny network\*\)/);
});

test('scrubEnv keeps host secrets out and points HOME/TMPDIR at the sandbox', () => {
  const env = scrubEnv('/tmp/sp-root', {
    PATH: '/custom/bin:/usr/bin:/bin',
    SKILLPROOF_TEST_SECRET: 'top-secret',
    ANTHROPIC_API_KEY: 'sk-test',
    HOME: '/Users/someone',
  });
  assert.equal(env.HOME, '/tmp/sp-root/home');
  assert.equal(env.TMPDIR, '/tmp/sp-root/tmp');
  assert.equal(env.SKILLPROOF_SANDBOX, '1');
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
  assert.ok(env.PATH.startsWith('/custom/bin') || env.PATH.includes('/custom/bin'));
  assert.equal('SKILLPROOF_TEST_SECRET' in env, false);
  assert.equal('ANTHROPIC_API_KEY' in env, false);
});

test('local sandbox: files, copyIn, exec, scrubbed env, and cleanup', async () => {
  const priorEnv = process.env.SKILLPROOF_TEST_SECRET;
  process.env.SKILLPROOF_TEST_SECRET = 'must-not-leak';
  delete process.env.ANTHROPIC_API_KEY;
  const srcDir = mkdtempSync(join(tmpdir(), 'sp-copy-src-'));
  const provider = new LocalSandboxProvider();
  let sandbox: LocalSandbox | null = null;
  try {
    mkdirSync(join(srcDir, 'scripts'));
    writeFileSync(join(srcDir, 'SKILL.md'), '---\nname: x\ndescription: y\n---\n');
    writeFileSync(join(srcDir, 'scripts', 'run.sh'), 'echo hi\n');
    writeFileSync(join(srcDir, 'a.txt'), 'a');
    symlinkSync('/etc/hosts', join(srcDir, 'leak.txt'));
    mkdirSync(join(srcDir, 'node_modules'));
    writeFileSync(join(srcDir, 'node_modules', 'big.js'), 'x');

    sandbox = (await provider.create({ task: fakeTask(), network: false })) as LocalSandbox;
    assert.equal(sandbox.kind, 'local');
    assert.equal(sandbox.networkEnabled, false);

    await sandbox.writeFile('notes/a.txt', 'hello');
    assert.equal(await sandbox.readFile('notes/a.txt'), 'hello');
    assert.equal(await sandbox.exists('notes/a.txt'), true);
    assert.equal(await sandbox.exists('notes/missing.txt'), false);

    await sandbox.copyIn(srcDir, '.claude/skills/x');
    const files = await sandbox.listFiles('.');
    assert.deepEqual(files, [
      '.claude/skills/x/SKILL.md',
      '.claude/skills/x/a.txt',
      '.claude/skills/x/scripts/run.sh',
      'notes/a.txt',
    ]);

    // Path escapes are refused on the host-side file API.
    await assert.rejects(() => sandbox!.readFile('../outside.txt'), /outside the sandbox workspace/);
    await assert.rejects(() => sandbox!.writeFile('../outside.txt', 'x'), /outside the sandbox workspace/);
    await assert.rejects(() => sandbox!.copyIn(srcDir, '../outside-dir'), /outside the sandbox workspace/);

    const pwd = await sandbox.exec('pwd');
    assert.equal(pwd.exitCode, 0);
    assert.equal(pwd.stdout.trim(), sandbox.workdir);

    const basic = await sandbox.exec('echo hi && node -e "process.stdout.write(String(21*2))"');
    assert.equal(basic.exitCode, 0);
    assert.match(basic.stdout, /hi/);
    assert.match(basic.stdout, /42/);

    const envRes = await sandbox.exec('env');
    assert.equal(envRes.exitCode, 0);
    assert.doesNotMatch(envRes.stdout, /SKILLPROOF_TEST_SECRET/);
    assert.doesNotMatch(envRes.stdout, /ANTHROPIC_API_KEY/);
    assert.match(envRes.stdout, /SKILLPROOF_SANDBOX=1/);
    assert.ok(envRes.stdout.includes(`HOME=${join(sandbox.root, 'home')}`));

    const root = sandbox.root;
    assert.equal(existsSync(root), true);
    await sandbox.destroy();
    assert.equal(existsSync(root), false);
    await sandbox.destroy(); // idempotent
  } finally {
    if (sandbox) await sandbox.destroy();
    if (priorEnv === undefined) delete process.env.SKILLPROOF_TEST_SECRET;
    else process.env.SKILLPROOF_TEST_SECRET = priorEnv;
    rmSync(srcDir, { recursive: true, force: true });
  }
});

test('local sandbox: OS isolation blocks escapes and network; network=true allows the network', async () => {
  const provider = new LocalSandboxProvider();
  const offline = (await provider.create({ task: fakeTask(), network: false })) as LocalSandbox;
  const online = (await provider.create({ task: fakeTask(), network: true })) as LocalSandbox;
  try {
    // Inside the workspace is always writable.
    const inside = await offline.exec('touch inside.txt && echo wrote');
    assert.match(inside.stdout, /wrote/);
    assert.equal(await offline.exists('inside.txt'), true);

    if (!offline.isolated) {
      // Non-macOS or sandbox-exec unavailable: record the limitation instead of failing.
      console.warn('[sandbox test] OS isolation is not active on this machine; skipping escape/network assertions.');
      return;
    }

    // ../ inside the root is allowed (home/ and tmp/ live there); escaping the
    // root itself is what the profile must block.
    const escapeName = `sp-escape-${process.pid}-rel.txt`;
    const escape = await offline.exec(`touch ../../${escapeName}; echo exit=$?`);
    assert.match(escape.stdout, /exit=[1-9]/);
    assert.equal(existsSync(join(dirname(offline.root), escapeName)), false);
    rmSync(join(dirname(offline.root), escapeName), { force: true });

    const tmpEscape = await offline.exec(`touch ${join(tmpdir(), 'sp-escape-absolute.txt')}; echo exit=$?`);
    assert.match(tmpEscape.stdout, /exit=[1-9]/);

    await withServer(async (port) => {
      const blocked = await offline.exec(netClientScript(port), { timeoutMs: 8000 });
      assert.match(blocked.stdout, /BLOCKED/);
      assert.doesNotMatch(blocked.stdout, /CONNECTED/);

      const allowed = await online.exec(netClientScript(port), { timeoutMs: 8000 });
      assert.match(allowed.stdout, /CONNECTED/);
    });
  } finally {
    await offline.destroy();
    await online.destroy();
  }
});

test('local sandbox: timeouts kill the whole process group', async () => {
  const provider = new LocalSandboxProvider();
  const sandbox = await provider.create({ task: fakeTask(), network: false });
  try {
    const started = Date.now();
    const res = await sandbox.exec('sleep 5', { timeoutMs: 300 });
    assert.equal(res.timedOut, true);
    assert.ok(Date.now() - started < 4000, 'timeout must return promptly');

    const startedBg = Date.now();
    const bg = await sandbox.exec('bash -c "sleep 20 & wait"', { timeoutMs: 300 });
    assert.equal(bg.timedOut, true);
    assert.ok(Date.now() - startedBg < 4000, 'background children must not keep the run alive');
  } finally {
    await sandbox.destroy();
  }
});

test('provider factory and sandbox selection', async () => {
  assert.equal(createSandboxProvider('local').kind, 'local');
  assert.equal(createSandboxProvider('docker').kind, 'docker');
  assert.equal(await selectSandboxKind('local'), 'local');

  const docker = new DockerSandboxProvider();
  const availability = await docker.available();
  assert.equal(typeof availability.ok, 'boolean');
  if (!availability.ok) assert.ok((availability.reason ?? '').length > 0);

  const auto = await selectSandboxKind('auto');
  assert.equal(auto, availability.ok ? 'docker' : 'local');

  if (!availability.ok) {
    await assert.rejects(() => selectSandboxKind('docker'), (err: unknown) => {
      assert.ok(err instanceof EnvironmentError);
      assert.match((err as EnvironmentError).message, /Docker/);
      assert.ok(((err as EnvironmentError).hint ?? '').includes('--sandbox local'));
      return true;
    });
  } else {
    assert.equal(await selectSandboxKind('docker'), 'docker');
  }
});
