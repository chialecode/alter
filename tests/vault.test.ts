import { randomUUID } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Vault } from '../apps/desktop/src/main/vault';

let profile: string;
let vault: Vault;
const draft = { id: randomUUID(), text: '时间与风险\n旧的观点' };

beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'alter-vault-'));
  vault = new Vault(profile);
});
afterEach(async () => {
  vault.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
});

it('separates retry, new intent, and an in-flight draft revision', async () => {
  vault.updateDraft(draft);
  const saving = vault.save(draft);
  const newer = { id: randomUUID(), text: `${draft.text}，待补充` };
  vault.updateDraft(newer);
  await saving;
  await vault.save(draft);
  expect(await readdir(vault.directory)).toHaveLength(1);
  await vault.save({ ...draft, id: randomUUID() });
  expect(await vault.scan()).toHaveLength(2);
  expect(vault.loadDraft()).toEqual(newer);
});

it('detects changed bytes even after timestamp restoration, replacement, move and restart', async () => {
  await vault.save(draft);
  const path = vault.revealPath(draft.id);
  const initial = await stat(path);
  const raw = await readFile(path, 'utf8');
  const updated = raw.replace('旧', '新');
  const moved = join(vault.directory, '阅读', '改名.md');
  await mkdir(join(vault.directory, '阅读'));
  await writeFile(moved, updated);
  await rename(moved, path);
  await utimes(path, initial.atime, initial.mtime);
  const [changed] = await vault.scan();
  expect(changed).toMatchObject({ previous: draft.text, text: '时间与风险\n新的观点' });
  expect(await vault.scan()).toEqual([changed]);
  vault.close();
  await rename(path, moved);
  vault = new Vault(profile);
  expect(await vault.scan()).toMatchObject([{ id: draft.id, previous: draft.text }]);
  expect(vault.revealPath(draft.id)).toBe(moved);
  await copyFile(moved, path);
  expect((await vault.scan()).map((n) => n.status)).toEqual(['conflict', 'conflict']);
  await rm(moved);
  await rm(path);
  expect(await vault.scan()).toMatchObject([{ status: 'missing' }]);
  await writeFile(path, updated);
  expect(await vault.scan()).toMatchObject([{ status: 'available', id: draft.id }]);
  await writeFile(path, '外部移除了记录标识');
  expect(await vault.scan()).toMatchObject([{ status: 'conflict' }]);
  expect(await readFile(path, 'utf8')).toBe('外部移除了记录标识');
});

it('recovers a published file after interruption without appending a duplicate', async () => {
  vault.updateDraft(draft);
  const db = new DatabaseSync(join(profile, 'workspace.sqlite'));
  try {
    db.exec(
      "CREATE TRIGGER interrupt BEFORE INSERT ON notes BEGIN SELECT RAISE(ABORT,'interrupted'); END",
    );
    await expect(vault.save(draft)).rejects.toThrow('interrupted');
    expect(vault.loadDraft()).toEqual(draft);
    db.exec('DROP TRIGGER interrupt');
  } finally {
    db.close();
  }
  vault.close();
  vault = new Vault(profile);
  expect(await vault.scan()).toMatchObject([{ text: draft.text, id: draft.id }]);
  expect(vault.loadDraft().text).toBe('');
  await vault.save(draft);
  expect(await readdir(vault.directory)).toHaveLength(1);
});

it('keeps external bytes intact and distinguishes an unavailable folder from an empty one', async () => {
  const path = join(vault.directory, '读书.md');
  const bytes = Buffer.from('\uFEFF读书\r\n\r\n今天的想法');
  await writeFile(path, bytes);
  const [external] = await vault.scan();
  expect(external?.text).toContain('今天的想法');
  await rename(vault.directory, join(profile, 'disconnected'));
  await expect(vault.scan()).rejects.toThrow();
  await expect(vault.save(draft)).rejects.toThrow();
  await rename(join(profile, 'disconnected'), vault.directory);
  expect(await vault.scan()).toEqual([external]);
  expect(await readFile(path)).toEqual(bytes);
});
