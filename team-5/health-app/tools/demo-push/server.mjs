import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ControlError, loadConfig } from './config.mjs';
import { createControl, fileJournal } from './control.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const assets = new Map([['/', ['index.html', 'text/html']], ['/app.css', ['app.css', 'text/css']], ['/app.mjs', ['app.mjs', 'text/javascript']]]);
const securityHeaders = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
};
const safeErrors = new Set(['INVALID_ACTION', 'EXPIRED', 'LOCAL_STATE_UNAVAILABLE', 'CHECK_FIRST', 'COOLDOWN', 'NOT_SENT', 'BUSY']);

function sameToken(actual, expected) {
  if (typeof actual !== 'string' || actual.length !== expected.length) return false;
  const supplied = Buffer.from(actual); const wanted = Buffer.from(expected);
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}
async function body(request) {
  let size = 0; const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 1024) throw new ControlError('INVALID_ACTION');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ControlError('INVALID_ACTION'); }
}

export async function createServer({ config, fingerprint, journal, fetchImpl, now, port = 8792 }) {
  const csrf = randomBytes(32).toString('base64url');
  const instance = randomBytes(16).toString('hex');
  const control = await createControl({ config, journal, fetchImpl, now });
  const files = new Map(await Promise.all([...assets].map(async ([route, [name, type]]) => [route, [await readFile(path.join(directory, name)), type]])));
  let actualPort = port;
  const server = http.createServer(async (request, response) => {
    const send = (status, data, type = 'application/json') => {
      response.writeHead(status, { ...securityHeaders, 'Content-Type': `${type}; charset=utf-8` });
      response.end(type === 'application/json' ? JSON.stringify(data) : data);
    };
    const origin = `http://127.0.0.1:${actualPort}`;
    if (request.headers.host !== `127.0.0.1:${actualPort}`
      || (request.headers.origin && request.headers.origin !== origin)
      || request.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'LOCAL_ACCESS_ONLY' });
    const route = request.url;
    if (request.method === 'GET' && route === '/health') return send(200, { app: 'forme-demo-push', version: 1, instance, fingerprint });
    if (request.method === 'GET' && route === '/api/state') return send(200, { csrf, state: control.state() });
    if (request.method === 'GET' && files.has(route)) {
      const [data, type] = files.get(route); return send(200, data, type);
    }
    if (request.method !== 'POST' || route !== '/api/action') return send(404, { error: 'NOT_FOUND' });
    if (request.headers.origin !== origin || !sameToken(request.headers['x-forme-csrf'], csrf)
      || request.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(403, { error: 'LOCAL_ACCESS_ONLY' });
    try {
      const data = await body(request);
      if (!data || Object.keys(data).length !== 1 || !['send', 'status'].includes(data.action)) throw new ControlError('INVALID_ACTION');
      return send(200, { state: await control.execute(data.action) });
    } catch (error) {
      const code = error instanceof ControlError && safeErrors.has(error.code) ? error.code : 'UNCONFIRMED';
      return send(code === 'INVALID_ACTION' ? 400 : 409, { error: code, state: control.state() });
    }
  });
  server.requestTimeout = 35000; server.headersTimeout = 10000;
  server.on('clientError', (_error, socket) => socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'));
  server.on('listening', () => { actualPort = server.address().port; });
  return server;
}

export async function main(args = process.argv.slice(2)) {
  const configFlag = args.indexOf('--config'); const portFlag = args.indexOf('--port');
  const configPath = configFlag < 0 ? null : args[configFlag + 1];
  const port = portFlag < 0 ? 8792 : Number(args[portFlag + 1]);
  if (!configPath || !Number.isInteger(port) || port < 1024 || port > 65535) throw new ControlError('INVALID_CONFIG');
  const { config, fingerprint } = await loadConfig(path.resolve(configPath));
  const server = await createServer({ config, fingerprint, port, journal: fileJournal(`${path.resolve(configPath)}.state.json`, config.control_id) });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { process.stderr.write('Forme control could not start. Check its local configuration and port.\n'); process.exitCode = 1; });
}
