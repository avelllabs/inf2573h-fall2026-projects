import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ENDPOINT, loadConfig } from '../config.mjs';

test('Windows CurrentUser DPAPI binary round-trips through the actual fixed-script reader', { skip: process.platform !== 'win32' }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forme-dpapi-'));
  const filename = path.join(directory, 'synthetic control.bin');
  const config = { version: 1, endpoint: ENDPOINT, control_id: '10000000-0000-4000-8000-000000000001', secret: Buffer.alloc(32, 7).toString('base64url'), expires_at: '2099-01-01T00:00:00Z' };
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $plain = [System.Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd())
    $cipher = [System.Security.Cryptography.ProtectedData]::Protect($plain, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
    [System.IO.File]::WriteAllBytes($env:FORME_SYNTHETIC_CONFIG, $cipher)
  `;
  try {
    await new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
        windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, FORME_SYNTHETIC_CONFIG: filename },
      });
      child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(Error('Synthetic encryption failed')));
      child.stdin.end(JSON.stringify(config));
    });
    const loaded = await loadConfig(filename);
    assert.deepEqual(loaded.config, config); assert.match(loaded.fingerprint, /^[a-f0-9]{64}$/);
  } finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep + 'forme-dpapi-'));
    await rm(directory, { recursive: true });
  }
});
