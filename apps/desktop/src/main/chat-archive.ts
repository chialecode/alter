import { createHash, randomUUID } from 'node:crypto';
import { link, open, rm, writeFile } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { type BrowserWindow, dialog } from 'electron';
import { z } from 'zod';

export const chatTitle = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\r\n\0]+$/);
const date = z.int().min(0).max(8640000000000000);
const turn = z.strictObject({
  id: z.uuid(),
  text: z
    .string()
    .max(100000)
    .refine((value) => !!value.trim()),
  model: z.string().min(1),
  answer: z.string(),
  status: z.enum(['complete', 'failed', 'stopped']),
  error: z.string(),
  created: date,
  search: z
    .strictObject({
      status: z.enum(['enabled', 'searching', 'completed', 'failed']),
      sources: z.array(z.strictObject({ url: z.url({ protocol: /^https?$/ }), title: z.string() })),
    })
    .nullable(),
});
const conversation = z.strictObject({
  id: z.uuid(),
  title: chatTitle.nullable(),
  turns: z.array(turn),
  origin: z
    .strictObject({ parent: z.uuid(), source: z.uuid(), kind: z.literal('edit') })
    .or(
      z.strictObject({
        parent: z.uuid(),
        source: z.uuid(),
        kind: z.literal('reply'),
        created: date,
      }),
    )
    .nullable(),
});
type Conversation = z.infer<typeof conversation>;
const header = z.strictObject({
  format: z.literal('ALTER conversations'),
  version: z.literal(1),
  count: z.int().positive(),
  sha256: z.string(),
});
const filters = [{ name: 'ALTER 对话备份', extensions: ['jsonl'] }];
const maxBytes = 64 * 1024 * 1024;
const tooLarge = '单个对话备份最大支持 64 MiB。';

// Only published turns and their metadata belong in an archive.
function* snapshot(db: DatabaseSync, selected?: Map<string, Conversation>) {
  const rows = db.prepare(`
    WITH chats AS (SELECT thread FROM turns UNION SELECT thread FROM origins)
    SELECT c.thread AS id, n.title, a.parent, a.source, a.include_source, r.created
    FROM chats c LEFT JOIN origins a ON a.thread=c.thread
    LEFT JOIN reply_branches r ON r.thread=c.thread
    LEFT JOIN chat_titles n ON n.thread=c.thread`);
  const messages =
    db.prepare(`SELECT t.id,t.text,t.model,t.answer,t.status,t.error,t.created,s.result
    FROM turns t LEFT JOIN turn_search s ON s.turn=t.id WHERE t.thread=? ORDER BY t.rowid LIMIT ?`);
  for (const row of rows.iterate()) {
    if (selected && !selected.has(String(row.id))) continue;
    const source = { parent: row.parent, source: row.source };
    const origin = row.include_source
      ? { ...source, kind: 'reply', created: row.created }
      : row.parent
        ? { ...source, kind: 'edit' }
        : null;
    const item = conversation.parse({ id: row.id, title: row.title, origin, turns: [] });
    const count = selected?.get(item.id)?.turns.length ?? -1;
    for (const { result, ...fields } of messages.iterate(item.id, count)) {
      item.turns.push(
        turn.parse({ ...fields, search: result ? JSON.parse(String(result)) : null }),
      );
    }
    yield item;
  }
}

function checksum(body: string) {
  return createHash('sha256').update(body).digest('hex');
}

export async function exportChats(db: DatabaseSync, window: BrowserWindow) {
  const lines: string[] = [];
  let size = 0;
  for (const chat of snapshot(db)) {
    const line = `${JSON.stringify(chat)}\n`;
    size += Buffer.byteLength(line);
    if (size > maxBytes) return tooLarge;
    lines.push(line);
  }
  if (!lines.length) return '还没有可导出的对话。';
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    title: '导出全部对话（明文）',
    filters,
    defaultPath: `ALTER-chats-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.jsonl`,
  });
  if (canceled || !filePath) return '';
  if (!filePath.toLowerCase().endsWith('.jsonl')) return '请使用 .jsonl 扩展名。';
  const body = lines.join('');
  const metadata = {
    format: 'ALTER conversations',
    version: 1,
    count: lines.length,
    sha256: checksum(body),
  };
  const temp = `${filePath}.${randomUUID()}.tmp`;
  const data = `${JSON.stringify(metadata)}\n${body}`;
  if (Buffer.byteLength(data) > maxBytes) return tooLarge;
  try {
    await writeFile(temp, data, {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    await link(temp, filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      return '文件名已占用，请换一个名称导出。';
    throw error;
  } finally {
    await rm(temp, { force: true });
  }
  return `已导出 ${lines.length} 个对话（含分支）。`;
}

function parseBackup(data: string) {
  const split = data.indexOf('\n');
  const metadata = header.parse(JSON.parse(data.slice(0, split)));
  const body = data.slice(split + 1);
  if (checksum(body) !== metadata.sha256) throw new Error('Incomplete backup');
  const threads = new Map<string, Conversation>();
  for (const line of body.trimEnd().split('\n')) {
    const item = conversation.parse(JSON.parse(line));
    if (item.turns.length === 0 && item.origin?.kind !== 'reply') throw new Error('Missing turns');
    if (threads.has(item.id)) throw new Error('Duplicate conversation');
    threads.set(item.id, item);
  }
  if (threads.size !== metadata.count) throw new Error('Invalid count');
  return threads;
}

// Resolve parents first. A source may be inherited, but must be visible on the parent's path.
function ordered(threads: Map<string, Conversation>) {
  const result = new Map<string, Conversation>();
  const previous = new Map<string, string | undefined>();
  const tips = new Map<string, string | undefined>();
  const complete = new Set<string>();
  for (const item of threads.values()) {
    const chain = new Set<Conversation>();
    let current = item;
    while (!result.has(current.id)) {
      if (chain.has(current)) throw new Error('Circular branch');
      chain.add(current);
      if (!current.origin) break;
      const parent = threads.get(current.origin.parent);
      if (!parent) throw new Error('Missing parent');
      current = parent;
    }
    for (const chat of Array.from(chain).reverse()) {
      const origin = chat.origin;
      let tip: string | undefined;
      if (origin) {
        tip = tips.get(origin.parent);
        while (tip && tip !== origin.source) tip = previous.get(tip);
        if (!tip || (origin.kind === 'reply' && !complete.has(tip)))
          throw new Error('Invalid source');
        if (origin.kind === 'edit') tip = previous.get(tip);
      }
      for (const message of chat.turns) {
        if (previous.has(message.id)) throw new Error('Duplicate turn');
        previous.set(message.id, tip);
        if (message.status === 'complete') complete.add(message.id);
        tip = message.id;
      }
      tips.set(chat.id, tip);
      result.set(chat.id, chat);
    }
  }
  return result;
}

function insertChats(db: DatabaseSync, chats: Conversation[]) {
  const insert = db.prepare(
    'INSERT INTO turns (id,thread,text,model,answer,status,error,created) VALUES (?,?,?,?,?,?,?,?)',
  );
  const search = db.prepare('INSERT INTO turn_search VALUES (?,?)');
  const title = db.prepare('INSERT INTO chat_titles VALUES (?,?)');
  const edit = db.prepare('INSERT INTO branches VALUES (?,?,?)');
  const reply = db.prepare('INSERT INTO reply_branches VALUES (?,?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const chat of chats) {
      const { id, origin } = chat;
      if (chat.title) title.run(id, chat.title);
      if (origin?.kind === 'edit') edit.run(id, origin.parent, origin.source);
      if (origin?.kind === 'reply') reply.run(id, origin.parent, origin.source, origin.created);
      for (const message of chat.turns) {
        insert.run(
          message.id,
          id,
          message.text,
          message.model,
          message.answer,
          message.status,
          message.error,
          message.created,
        );
        if (message.search) search.run(message.id, JSON.stringify(message.search));
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function restoreChats(db: DatabaseSync, window: BrowserWindow) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: '选择 ALTER 对话备份',
    filters,
    properties: ['openFile'],
  });
  const file = filePaths[0];
  if (canceled || !file) return '';
  const handle = await open(file, 'r');
  let bytes: Buffer;
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) return tooLarge;
    bytes = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) return '备份读取中断，请重新选择。';
      offset += bytesRead;
    }
  } finally {
    await handle.close();
  }
  let archive: Map<string, Conversation>;
  try {
    archive = ordered(parseBackup(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch {
    return '备份无效、内容不完整或版本不受支持，请重新选择。';
  }
  const total = archive.size;
  for (const existing of snapshot(db, archive)) {
    const item = archive.get(existing.id);
    if (
      !item ||
      !isDeepStrictEqual(existing.origin, item.origin) ||
      !isDeepStrictEqual(existing.turns, item.turns)
    ) {
      return '备份与本机对话内容冲突，已取消恢复。可在空的用户数据目录中恢复。';
    }
    archive.delete(existing.id);
  }
  if (!archive.size) return '备份中的对话已全部存在。';
  const draftThreads = new Set<string>();
  const draftIds = new Set<string>();
  for (const draft of db
    .prepare('SELECT id,thread FROM drafts UNION ALL SELECT id,thread FROM edits')
    .iterate()) {
    draftThreads.add(String(draft.thread));
    draftIds.add(String(draft.id));
  }
  for (const item of archive.values()) {
    if (draftThreads.has(item.id) || item.turns.some((message) => draftIds.has(message.id)))
      return '备份与本机草稿冲突，已取消恢复。';
  }
  const additions = Array.from(archive.values());
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    message: `恢复 ${additions.length} 个对话？`,
    detail: `将跳过 ${total - additions.length} 个已有对话。恢复后可在「对话历史」中查看。`,
    buttons: ['恢复', '取消'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) return '';
  insertChats(db, additions);
  return `已恢复 ${additions.length} 个对话，请在「对话历史」中查看。`;
}
