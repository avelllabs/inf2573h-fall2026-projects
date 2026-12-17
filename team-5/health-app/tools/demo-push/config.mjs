import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const ENDPOINT = 'https://your-project-ref.supabase.co/functions/v1/demo-push';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class ControlError extends Error {
  constructor(code) { super(code); this.name = 'ControlError'; this.code = code; }
}

export function validateConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).sort().join(',') !== 'control_id,endpoint,expires_at,secret,version'
    || value.version !== 1 || value.endpoint !== ENDPOINT
    || !UUID.test(value.control_id) || !/^[A-Za-z0-9_-]{43}$/.test(value.secret)
    || Buffer.from(value.secret, 'base64url').toString('base64url') !== value.secret
    || typeof value.expires_at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value.expires_at)
    || !Number.isFinite(Date.parse(value.expires_at))) throw new ControlError('INVALID_CONFIG');
  return Object.freeze({ ...value });
}

// Only a path crosses the process boundary. Decrypted bytes stay on this pipe;
// they are never command arguments, environment values, browser data or logs.
const DECRYPT_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Security
  $encrypted = [System.IO.File]::ReadAllBytes($env:FORME_DEMO_CONFIG_PATH)
  if ($encrypted.Length -gt 16384) { throw 'Invalid configuration' }
  $plain = [System.Security.Cryptography.ProtectedData]::Unprotect($encrypted, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($plain))
  [Array]::Clear($plain, 0, $plain.Length)
} catch { exit 1 }
`;

export function decryptConfig(configPath, { spawnProcess = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnProcess('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '-'], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, FORME_DEMO_CONFIG_PATH: configPath },
    });
    const chunks = []; let bytes = 0; let settled = false;
    const finish = (error, result) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (error) reject(new ControlError('CONFIG_UNAVAILABLE')); else resolve(result);
    };
    const timer = setTimeout(() => { child.kill(); finish(true); }, 10000);
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > 4096) { child.kill(); finish(true); } else chunks.push(chunk);
    });
    child.stderr.on('data', () => {});
    child.on('error', () => finish(true));
    child.on('close', code => finish(code !== 0, Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')));
    child.stdin.on('error', () => finish(true));
    // PowerShell's stdin command reader needs a blank line after a compound
    // statement; EOF alone can discard a trailing try/catch block.
    child.stdin.end(`${DECRYPT_SCRIPT}\n`);
  });
}

export async function loadConfig(configPath, { decrypt = decryptConfig, read = readFile } = {}) {
  if (typeof configPath !== 'string' || !path.isAbsolute(configPath)) throw new ControlError('INVALID_CONFIG_PATH');
  try {
    const encrypted = await read(configPath);
    if (!encrypted.length || encrypted.length > 16384) throw new ControlError('INVALID_CONFIG');
    const config = validateConfig(JSON.parse(await decrypt(configPath)));
    return { config, fingerprint: createHash('sha256').update(encrypted).digest('hex') };
  } catch { throw new ControlError('CONFIG_UNAVAILABLE'); }
}
