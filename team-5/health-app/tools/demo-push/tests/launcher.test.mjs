import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from '../server.mjs';
import { ENDPOINT, validateConfig } from '../config.mjs';

const windows = { skip: process.platform !== 'win32' };
const launchPath = fileURLToPath(new URL('../launch.ps1', import.meta.url));
const serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url));
const config = validateConfig({ version: 1, endpoint: ENDPOINT, control_id: '10000000-0000-4000-8000-000000000001',
  secret: Buffer.alloc(32, 7).toString('base64url'), expires_at: '2099-01-01T00:00:00Z' });
const baseState = () => ({ status: 'ready', busy: false, expired: false, expiresAt: config.expires_at,
  cooldownSeconds: 0, sendCount: 0, notice: '', canSend: true, canCheck: false });

async function directoryFixture(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forme-launch-'));
  const filename = path.join(directory, 'synthetic control.bin');
  const bytes = Buffer.from('synthetic encrypted-file stand-in; no credentials');
  await writeFile(filename, bytes);
  const fingerprint = createHash('sha256').update(bytes).digest('hex');
  try { return await run({ directory, filename, fingerprint }); }
  finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep + 'forme-launch-'));
    // Windows may release a terminated child's working directory shortly after exit.
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
function launch(filename, port, send = false, script = launchPath) {
  return new Promise((resolve, reject) => {
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
      '-ConfigPath', filename, '-Port', String(port), '-NodePath', process.execPath, '-NoBrowser', ...(send ? ['-Send'] : [])];
    const child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', bytes => { output += bytes.toString(); });
    child.stderr.on('data', bytes => { output += bytes.toString(); });
    const timeout = setTimeout(() => { child.kill(); reject(Error('Synthetic launcher did not finish')); }, 25000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', code => { clearTimeout(timeout); resolve({ code, output }); });
  });
}
async function listen(server) {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return server.address().port;
}
async function close(server) {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

test('actual PowerShell defaults to read-only and explicit Send uses one authenticated local action', windows, async () => {
  await directoryFixture(async ({ filename, fingerprint }) => {
    let sends = 0; let record;
    const server = await createServer({ config, fingerprint, port: 0,
      journal: { load: async () => null, save: async value => { record = { ...value }; } },
      fetchImpl: async (_url, options) => { sends++; const request = JSON.parse(options.body); return Response.json({ ...request, status: 'accepted' }); } });
    const port = await listen(server);
    try {
      assert.equal((await launch(filename, port)).code, 0); assert.equal(sends, 0);
      const sent = await launch(filename, port, true);
      assert.equal(sent.code, 0, sent.output); assert.equal(sends, 1); assert.equal(record.send_count, 1);
      const requestId = record.request_id;
      const duplicate = await launch(filename, port, true);
      assert.equal(duplicate.code, 0, duplicate.output); assert.match(duplicate.output, /No new message was sent/);
      assert.equal(sends, 1); assert.equal(record.request_id, requestId);
      assert.ok(!sent.output.includes(config.secret)); assert.ok(!sent.output.includes(config.control_id));
    } finally { await close(server); }
  });
});

test('actual PowerShell preserves an unknown outcome after cooldown instead of creating another request', windows, async () => {
  await directoryFixture(async ({ filename, fingerprint }) => {
    let time = Date.now(); let sends = 0; let record;
    const server = await createServer({ config, fingerprint, port: 0, now: () => time,
      journal: { load: async () => null, save: async value => { record = { ...value }; } },
      fetchImpl: async () => { sends++; throw Error('Synthetic lost provider response'); } });
    const port = await listen(server);
    try {
      const first = await launch(filename, port, true); assert.equal(first.code, 0, first.output);
      const requestId = record.request_id; assert.equal(record.status, 'unknown');
      time += 61000;
      const second = await launch(filename, port, true); assert.equal(second.code, 0, second.output);
      assert.equal(sends, 1); assert.equal(record.request_id, requestId);
    } finally { await close(server); }
  });
});

async function rawFixture(run, overrides = {}) {
  return directoryFixture(async ({ filename, fingerprint }) => {
    let sends = 0; let state = baseState(); let healthReads = 0; let traps = 0;
    const instance = 'a'.repeat(32), csrf = 'b'.repeat(43);
    const server = http.createServer(async (request, response) => {
      const reply = value => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
      if (request.url === '/health') {
        healthReads++;
        return reply({ app: 'forme-demo-push', version: 1, instance: overrides.changedInstance && healthReads > 1 ? 'c'.repeat(32) : instance,
          fingerprint: overrides.badFingerprint ? '0'.repeat(64) : fingerprint });
      }
      if (request.url === '/api/state') return reply({ csrf: overrides.badCsrf ? 'bad' : csrf, state: { ...state, ...overrides.state } });
      if (request.url === '/api/action') {
        assert.equal(request.method, 'POST'); assert.equal(request.headers.origin, `http://127.0.0.1:${server.address().port}`);
        assert.equal(request.headers['x-forme-csrf'], csrf);
        const chunks = []; for await (const chunk of request) chunks.push(chunk);
        assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), { action: 'send' });
        sends++;
        state = { ...state, status: 'unknown', canSend: false, canCheck: true, sendCount: 1 };
        if (overrides.redirect) { response.writeHead(307, { Location: '/trap' }); response.end(); }
        else response.destroy();
        return;
      }
      traps++; response.writeHead(500); response.end();
    });
    const port = await listen(server);
    try { return await run({ filename, port, sends: () => sends, traps: () => traps }); }
    finally { await close(server); }
  });
}

test('actual PowerShell never retries a lost local POST response or follows a redirect', windows, async () => {
  for (const redirect of [false, true]) await rawFixture(async ({ filename, port, sends, traps }) => {
    const first = await launch(filename, port, true); assert.equal(first.code, 1, first.output);
    assert.equal(sends(), 1); assert.equal(traps(), 0);
    const second = await launch(filename, port, true); assert.equal(second.code, 0, second.output);
    assert.equal(sends(), 1); assert.equal(traps(), 0);
  }, { redirect });
});

test('actual PowerShell fails closed on mismatched control, malformed state/CSRF or a replaced server', windows, async () => {
  for (const overrides of [{ badFingerprint: true }, { badCsrf: true }, { state: { canSend: 'true' } }, { changedInstance: true }]) {
    await rawFixture(async ({ filename, port, sends }) => {
      const result = await launch(filename, port, true); assert.equal(result.code, 1, result.output); assert.equal(sends(), 0);
    }, overrides);
  }
});

test('two concurrent actual PowerShell cold launches start one server and send once', windows, async () => {
  await directoryFixture(async ({ directory, filename }) => {
    const probe = http.createServer(); const port = await listen(probe); await close(probe);
    const script = path.join(directory, 'launch.ps1'); await copyFile(launchPath, script);
    const fixture = `
      import { createServer } from ${JSON.stringify(pathToFileURL(serverPath).href)};
      import { readFile, writeFile, appendFile } from 'node:fs/promises';
      import { createHash } from 'node:crypto';
      const args=process.argv.slice(2), file=args[args.indexOf('--config')+1], port=Number(args[args.indexOf('--port')+1]);
      await appendFile(file+'.starts', 'start\\n');
      const fingerprint=createHash('sha256').update(await readFile(file)).digest('hex');
      const server=await createServer({config:${JSON.stringify(config)},fingerprint,port,journal:{load:async()=>null,save:async()=>{}},fetchImpl:async(_url,options)=>{
        await appendFile(file+'.sends', 'send\\n'); return Response.json({...JSON.parse(options.body),status:'accepted'});
      }});
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
      await writeFile(file+'.pid', String(process.pid));
    `;
    await writeFile(path.join(directory, 'server.mjs'), fixture);
    try {
      const results = await Promise.all([launch(filename, port, true, script), launch(filename, port, true, script)]);
      assert.ok(results.every(result => result.code === 0), JSON.stringify(results));
      assert.equal((await readFile(filename + '.starts', 'utf8')).trim().split('\n').length, 1);
      assert.equal((await readFile(filename + '.sends', 'utf8')).trim().split('\n').length, 1);
    } finally {
      try { const pid = Number(await readFile(filename + '.pid', 'utf8')); assert.ok(Number.isSafeInteger(pid) && pid > 0); process.kill(pid); } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error; }
    }
  });
});
