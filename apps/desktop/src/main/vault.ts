import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync } from 'node:fs';
import { link, lstat, open, readdir, readFile, unlink } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Draft, Note } from '../shared/workspace';

const header = /^---\r?\nalter_id: ([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\r?\n---\r?\n/i;

function fileName(draft: Draft) {
  const title = Array.from(
    draft.text
      .trim()
      .replace(/^#+\s+/, '')
      .split(/\r?\n/)[0] ?? '',
  )
    .slice(0, 42)
    .join('')
    .replace(/[<>:"/\\|?*]|\p{Cc}/gu, '-')
    .trim()
    .replace(/^[.]+|[.]+$/g, '');
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(title);
  return `${reserved ? '_' : ''}${title || '笔记'}.md`;
}

async function readNotes(root: string, directory = root): Promise<Note[]> {
  const notes: Note[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      notes.push(...(await readNotes(root, path)));
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
      const before = await lstat(path);
      if (!before.isFile()) throw new Error('File changed during scan');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path));
      const after = await lstat(path);
      if (
        before.ino !== after.ino ||
        before.mtimeMs !== after.mtimeMs ||
        before.size !== after.size
      ) {
        throw new Error('File changed during scan');
      }
      const id = header.exec(raw)?.[1] ?? '';
      notes.push({
        id,
        embedded: id ? 1 : 0,
        path: relative(root, path),
        text: raw.replace(header, ''),
        updated: Math.round(after.mtimeMs),
        previous: null,
        changed: null,
        status: 'available',
      });
    }
  }
  return notes;
}

async function publish(directory: string, name: string, draft: Draft) {
  if (basename(name) !== name || !name.endsWith('.md')) throw new Error('Invalid note name');
  const target = join(directory, name);
  const raw = `---\nalter_id: ${draft.id}\n---\n${draft.text}`;
  if (existsSync(target)) {
    if (!lstatSync(target).isFile() || (await readFile(target, 'utf8')) !== raw)
      throw new Error('Existing file differs');
    return;
  }
  // Publish the complete file without replacing a concurrent external write.
  const temp = join(directory, `${randomUUID()}.tmp`);
  const handle = await open(temp, 'wx');
  try {
    try {
      await handle.writeFile(raw);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temp, target);
  } finally {
    await unlink(temp);
  }
}

export class Vault {
  readonly directory: string;
  private readonly db: DatabaseSync;

  constructor(profile: string) {
    mkdirSync(profile, { recursive: true });
    this.directory = join(profile, 'Vault', 'Notes');
    this.db = new DatabaseSync(join(profile, 'workspace.sqlite'));
    const schema = this.db.prepare('PRAGMA user_version').get();
    if (schema?.user_version === 0) {
      mkdirSync(this.directory, { recursive: true });
      this.db.exec(`
        BEGIN;
        CREATE TABLE draft (slot INTEGER PRIMARY KEY, id TEXT, text TEXT);
        CREATE TABLE pending (id TEXT PRIMARY KEY, path TEXT, text TEXT);
        CREATE TABLE notes (id TEXT PRIMARY KEY, path TEXT, text TEXT, updated INTEGER,
          previous TEXT, changed INTEGER, status TEXT, embedded INTEGER);
        PRAGMA user_version = 1;
        COMMIT;
      `);
    } else if (schema?.user_version !== 1) {
      this.db.close();
      throw new Error('Unsupported workspace version');
    }
  }

  private checkRoot() {
    for (const path of [join(this.directory, '..'), this.directory]) {
      if (!lstatSync(path).isDirectory()) throw new Error('Invalid notes directory');
    }
  }

  loadDraft(): Draft {
    const row = this.db.prepare('SELECT id, text FROM draft WHERE slot = 1').get();
    return row ? { id: String(row.id), text: String(row.text) } : { id: randomUUID(), text: '' };
  }

  updateDraft({ id, text }: Draft) {
    this.db.prepare('INSERT OR REPLACE INTO draft VALUES (1, ?, ?)').run(id, text);
  }

  private put(note: Note) {
    this.db
      .prepare('INSERT OR REPLACE INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(
        note.id,
        note.path,
        note.text,
        note.updated,
        note.previous,
        note.changed,
        note.status,
        note.embedded,
      );
  }

  private transaction(write: () => void) {
    this.db.exec('BEGIN');
    try {
      write();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private complete(note: Note) {
    this.put(note);
    this.db.prepare('DELETE FROM draft WHERE id = ? AND text = ?').run(note.id, note.text);
    this.db.prepare('DELETE FROM pending WHERE id = ?').run(note.id);
  }

  async save(draft: Draft) {
    this.checkRoot();
    const saved = this.db.prepare('SELECT text FROM notes WHERE id = ?').get(draft.id);
    if (saved) {
      if (saved.text !== draft.text) throw new Error('Record identity conflict');
      return;
    }
    const pending = this.db.prepare('SELECT path, text FROM pending WHERE id = ?').get(draft.id);
    if (pending && pending.text !== draft.text) throw new Error('Pending record conflict');
    let name = pending ? String(pending.path) : fileName(draft);
    if (!pending) {
      if (existsSync(join(this.directory, name)))
        name = `${name.slice(0, -3)} · ${draft.id.slice(0, 8)}.md`;
      this.db.prepare('INSERT INTO pending VALUES (?, ?, ?)').run(draft.id, name, draft.text);
    }
    await publish(this.directory, name, draft);
    this.transaction(() =>
      this.complete({
        ...draft,
        embedded: 1,
        path: name,
        updated: Date.now(),
        previous: null,
        changed: null,
        status: 'available',
      }),
    );
  }

  async scan(): Promise<Note[]> {
    this.checkRoot();
    const files = await readNotes(this.directory);
    this.checkRoot();
    const known = this.db.prepare('SELECT * FROM notes').all() as unknown as Note[];
    const byPath = new Map(known.map((note) => [note.path, note]));
    const byId = new Map(known.map((note) => [note.id, note]));
    const counts = new Map<string, number>();
    for (const file of files) {
      file.id ||= byPath.get(file.path)?.id ?? randomUUID();
      counts.set(file.id, (counts.get(file.id) ?? 0) + 1);
    }
    const pending = new Map(
      this.db
        .prepare('SELECT * FROM pending')
        .all()
        .map((row) => [row.id, row]),
    );
    this.transaction(() => {
      for (const file of files) {
        const prev = byId.get(file.id);
        const operation = pending.get(file.id);
        if (
          counts.get(file.id) !== 1 ||
          (prev?.embedded && !file.embedded) ||
          (operation && operation.text !== file.text)
        ) {
          file.status = 'conflict';
          continue;
        }
        if (operation) {
          this.complete(file);
          continue;
        }
        if (prev) {
          if (prev.text !== file.text) {
            file.previous = prev.text;
            file.changed = Date.now();
          } else {
            file.previous = prev.previous;
            file.changed = prev.changed;
            file.updated = prev.updated;
            if (prev.path === file.path && prev.status === 'available') continue;
          }
        }
        this.put(file);
      }
      for (const note of known) {
        if (!counts.has(note.id)) {
          if (note.status !== 'missing')
            this.db.prepare("UPDATE notes SET status='missing' WHERE id=?").run(note.id);
          files.push({ ...note, status: 'missing' });
        }
      }
    });
    return files.sort((a, b) => b.updated - a.updated);
  }

  revealPath(id?: string) {
    this.checkRoot();
    if (!id) return this.directory;
    const note = this.db
      .prepare("SELECT path FROM notes WHERE id=? AND status='available'")
      .get(id);
    if (!note) throw new Error('Unavailable note');
    const segments = String(note.path).split(sep);
    let path = this.directory;
    for (const segment of segments) {
      if (!segment || segment === '..' || segment === '.') throw new Error('Invalid path');
      path = join(path, segment);
      if (lstatSync(path).isSymbolicLink()) throw new Error('Linked file');
    }
    if (!/\.md$/i.test(path) || !lstatSync(path).isFile()) throw new Error('Missing file');
    return path;
  }

  close() {
    this.db.close();
  }
}
