import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, safeStorage } from 'electron';

function path() {
  return join(app.getPath('userData'), 'deepseek.key');
}

export function configured() {
  return existsSync(path());
}

async function requireEncryption() {
  if (
    !(await safeStorage.isAsyncEncryptionAvailable()) ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  ) {
    throw new Error('Secure storage unavailable');
  }
}

export async function saveKey(value: string | null) {
  if (value === null) return rm(path(), { force: true });
  await requireEncryption();
  const encrypted = await safeStorage.encryptStringAsync(value);
  const temp = `${path()}.${randomUUID()}`;
  try {
    await writeFile(temp, encrypted, { flag: 'wx', mode: 0o600, flush: true });
    await rename(temp, path());
  } finally {
    await rm(temp, { force: true });
  }
}

export async function readKey() {
  await requireEncryption();
  const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(await readFile(path()));
  if (shouldReEncrypt) await saveKey(result);
  return result;
}
