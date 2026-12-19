import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { BrowserWindow } from 'electron';
import type { ChatView, Question, SendOptions, Thread, Turn } from '../shared/workspace';
import { exportChats, restoreChats } from './chat-archive';
import { type Message, ReplyError, reply } from './deepseek';

export class Chat {
  private readonly db: DatabaseSync;
  private active: { turn: Turn; controller: AbortController } | undefined;

  constructor(
    profile: string,
    private readonly notify: (turn: Turn) => void,
  ) {
    this.db = new DatabaseSync(join(profile, 'conversations.sqlite'));
    try {
      const version = this.db.prepare('PRAGMA user_version').get()?.user_version;
      if (version === 0) {
        this.db.exec(`
          BEGIN;
          CREATE TABLE turns (
            id TEXT PRIMARY KEY, thread TEXT NOT NULL, text TEXT NOT NULL, model TEXT NOT NULL,
            answer TEXT NOT NULL, status TEXT NOT NULL, error TEXT NOT NULL, created INTEGER NOT NULL
          );
          CREATE INDEX thread_turns ON turns(thread);
          CREATE TABLE drafts (thread TEXT PRIMARY KEY, id TEXT NOT NULL, text TEXT NOT NULL);
          PRAGMA user_version = 1;
          COMMIT;
        `);
      } else if (version !== 1) throw new Error('Unsupported chat version');
      // Additive extension: earlier clients can still read and append to the v1 turns table.
      this.db.exec(
        'CREATE TABLE IF NOT EXISTS turn_search (turn TEXT PRIMARY KEY REFERENCES turns(id), result TEXT NOT NULL)',
      );
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS chat_titles (thread TEXT PRIMARY KEY, title TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS branches (
          thread TEXT PRIMARY KEY, parent TEXT NOT NULL, source TEXT NOT NULL REFERENCES turns(id)
        );
        CREATE TABLE IF NOT EXISTS reply_branches (
          thread TEXT PRIMARY KEY, parent TEXT NOT NULL, source TEXT NOT NULL REFERENCES turns(id), created INTEGER NOT NULL
        );
        CREATE TEMP VIEW origins AS
          SELECT thread, parent, source, 0 AS include_source FROM branches
          UNION ALL
          SELECT thread, parent, source, 1 FROM reply_branches;
        CREATE TABLE IF NOT EXISTS edits (
          thread TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES turns(id), id TEXT NOT NULL, text TEXT NOT NULL
        );
      `);
      this.db.exec("UPDATE turns SET status='stopped' WHERE status='streaming'");
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private turns(thread: string) {
    // The source can belong to an ancestor. Only a branch from a reply includes that turn.
    const rows = this.db
      .prepare(`
        WITH RECURSIVE path(thread, cutoff) AS (
          SELECT ?, NULL
          UNION
          SELECT t.thread, t.rowid + b.include_source FROM path p
          JOIN origins b ON b.thread=p.thread JOIN turns t ON t.id=b.source
        )
        SELECT t.*, s.result FROM path p JOIN turns t ON t.thread=p.thread
        LEFT JOIN turn_search s ON s.turn=t.id
        WHERE p.cutoff IS NULL OR t.rowid < p.cutoff ORDER BY t.rowid`)
      .all(thread) as unknown as (Omit<Turn, 'search'> & { result: string | null })[];
    return rows.map(({ result, ...turn }) => ({
      ...turn,
      search: result ? JSON.parse(result) : null,
    }));
  }

  history(query: string): Thread[] {
    // Search locally, returning one excerpt per matching conversation rather than every message.
    return this.db
      .prepare(`
        WITH summary AS (
          SELECT thread, min(rowid) AS first, max(rowid) AS last, count(*) AS total,
            max(rowid) FILTER (WHERE :query = '' OR instr(lower(text || char(10) || answer), lower(:query)) > 0) AS hit
          FROM turns GROUP BY thread
        )
        SELECT s.thread AS id, b.parent, coalesce(n.title, substr(trim(f.text), 1, 80)) AS title, l.created AS updated, s.total AS count,
          CASE WHEN :query = '' OR s.hit IS NULL THEN substr(l.answer, 1, 160)
          ELSE substr(h.text || char(10) || h.answer,
            max(1, instr(lower(h.text || char(10) || h.answer), lower(:query)) - 25), 160)
          END AS preview
        FROM summary s
        LEFT JOIN chat_titles n ON n.thread=s.thread
        LEFT JOIN origins b ON b.thread = s.thread
        JOIN turns f ON f.rowid = s.first
        JOIN turns l ON l.rowid = s.last
        LEFT JOIN turns h ON h.rowid = s.hit
        WHERE s.hit IS NOT NULL OR instr(lower(n.title),lower(:query)) > 0
        UNION ALL
        SELECT b.thread, b.parent, coalesce(n.title, substr(trim(t.text), 1, 80)), b.created, 0, '等待追问'
        FROM reply_branches b JOIN turns t ON t.id=b.source
        LEFT JOIN chat_titles n ON n.thread=b.thread
        WHERE NOT EXISTS (SELECT 1 FROM turns WHERE thread=b.thread)
          AND (instr(lower(t.text),lower(:query)) > 0 OR instr(lower(n.title),lower(:query)) > 0)
        ORDER BY updated DESC
    `)
      .all({ query: query.trim() }) as unknown as Thread[];
  }

  rename(thread: string, title: string) {
    const exists = this.db.prepare(
      'SELECT 1 FROM turns WHERE thread=? UNION ALL SELECT 1 FROM reply_branches WHERE thread=? LIMIT 1',
    );
    if (!exists.get(thread, thread)) throw new Error('Unknown conversation');
    this.db.prepare('INSERT OR REPLACE INTO chat_titles VALUES (?,?)').run(thread, title);
    return title;
  }

  exportChats(window: BrowserWindow) {
    if (this.active) return '请等待回答结束或停止生成后再导出。';
    return exportChats(this.db, window);
  }

  restoreChats(window: BrowserWindow) {
    if (this.active) return '请等待回答结束或停止生成后再恢复。';
    return restoreChats(this.db, window);
  }

  updateDraft({ thread, id, text, source }: Question) {
    if (source) {
      this.db
        .prepare('INSERT OR REPLACE INTO edits VALUES (?,?,?,?)')
        .run(thread, source, id, text);
      return;
    }
    if (text) this.db.prepare('INSERT OR REPLACE INTO drafts VALUES (?,?,?)').run(thread, id, text);
    else this.db.prepare('DELETE FROM drafts WHERE thread=?').run(thread);
  }

  private draft(thread: string): Question {
    const row = this.db.prepare('SELECT id,text FROM drafts WHERE thread=?').get(thread);
    return row
      ? { thread, id: String(row.id), text: String(row.text) }
      : { thread, id: randomUUID(), text: '' };
  }

  cancelEdit(thread: string) {
    const draft = this.draft(thread);
    this.db.prepare('DELETE FROM edits WHERE thread=?').run(thread);
    return draft;
  }

  view(requested: string | null): ChatView {
    const pending =
      requested ??
      this.active?.turn.thread ??
      this.db
        .prepare(
          `SELECT thread FROM drafts
           WHERE NOT EXISTS (SELECT 1 FROM turns WHERE turns.thread=drafts.thread)
             AND NOT EXISTS (SELECT 1 FROM origins WHERE origins.thread=drafts.thread) LIMIT 1`,
        )
        .get()?.thread;
    const thread = typeof pending === 'string' ? pending : randomUUID();
    const edit = this.db.prepare('SELECT * FROM edits WHERE thread=?').get(thread);
    const draft = edit
      ? { thread, id: String(edit.id), text: String(edit.text), source: String(edit.source) }
      : this.draft(thread);
    const branch = this.db.prepare('SELECT parent,source FROM origins WHERE thread=?').get(thread);
    const origin = branch ? { parent: String(branch.parent), source: String(branch.source) } : null;
    const turns = this.turns(thread);
    const last = turns.at(-1);
    if (last?.status === 'streaming' && last.id !== this.active?.turn.id) last.status = 'stopped';
    const title = this.db
      .prepare('SELECT title FROM chat_titles WHERE thread=?')
      .get(thread)?.title;
    return { turns, draft, origin, title: typeof title === 'string' ? title : null };
  }

  branchFromReply(parent: string, source: string): ChatView {
    if (this.active) throw new Error('Busy');
    const turns = this.turns(parent);
    const index = turns.findIndex((turn) => turn.id === source);
    if (turns[index]?.status !== 'complete') throw new Error('Expected a completed reply');
    const thread = randomUUID();
    const draft = { thread, id: randomUUID(), text: '' };
    this.db
      .prepare('INSERT INTO reply_branches VALUES (?,?,?,?)')
      .run(thread, parent, source, Date.now());
    return { turns: turns.slice(0, index + 1), draft, origin: { parent, source }, title: null };
  }

  start(question: Question, key: string, options: SendOptions) {
    if (this.active) throw new Error('Busy');
    const { source, thread, id, text } = question;
    const context = this.turns(thread);
    if (source) {
      const index = context.findIndex((turn) => turn.id === source);
      if (index < 0) throw new Error('Unknown branch source');
      context.length = index;
    }
    const messages: Message[] = [];
    for (const turn of context) {
      if (turn.status === 'complete') {
        messages.push(
          { role: 'user', content: turn.text },
          { role: 'assistant', content: turn.answer },
        );
      }
    }
    messages.push({ role: 'user', content: question.text });
    const turn: Turn = {
      thread: source ? randomUUID() : thread,
      id,
      text,
      model: options.model,
      search: options.web ? { status: 'enabled', sources: [] } : null,
      answer: '',
      status: 'streaming',
      error: '',
      created: Date.now(),
    };
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare('INSERT INTO turns VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(turn.id, turn.thread, turn.text, turn.model, '', turn.status, '', turn.created);
      if (source) {
        this.db.prepare('INSERT INTO branches VALUES (?,?,?)').run(turn.thread, thread, source);
        this.db
          .prepare('DELETE FROM edits WHERE thread=? AND id=? AND text=?')
          .run(thread, id, text);
      } else {
        this.db
          .prepare('DELETE FROM drafts WHERE thread=? AND id=? AND text=?')
          .run(thread, id, text);
      }
      if (turn.search)
        this.db
          .prepare('INSERT INTO turn_search VALUES (?,?)')
          .run(turn.id, JSON.stringify(turn.search));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    const controller = new AbortController();
    this.active = { turn, controller };
    this.notify(turn);
    void this.generate(turn, key, messages, controller.signal);
    return turn.thread;
  }

  private checkpoint(turn: Turn) {
    if (turn.search)
      this.db
        .prepare('UPDATE turn_search SET result=? WHERE turn=?')
        .run(JSON.stringify(turn.search), turn.id);
    this.db
      .prepare('UPDATE turns SET answer=?, status=?, error=? WHERE id=?')
      .run(turn.answer, turn.status, turn.error, turn.id);
  }

  private async generate(turn: Turn, key: string, messages: Message[], stop: AbortSignal) {
    const signal = AbortSignal.any([stop, AbortSignal.timeout(180000)]);
    let lastWrite = 0;
    try {
      for await (const text of reply(key, messages, turn, signal)) {
        if (stop.aborted) return;
        turn.answer += text;
        if (Date.now() - lastWrite >= 60) {
          this.checkpoint(turn);
          this.notify(turn);
          lastWrite = Date.now();
        }
      }
      if (stop.aborted) return;
      if (!turn.answer.trim()) throw new ReplyError('没有收到回答，请重试。');
      turn.status = 'complete';
    } catch (error) {
      if (stop.aborted) return;
      turn.status = 'failed';
      turn.error = error instanceof ReplyError ? error.message : '回答中断，请检查网络后重试。';
    }
    this.finish(turn);
  }

  private finish(turn: Turn) {
    this.active = undefined;
    try {
      this.checkpoint(turn);
    } catch {
      turn.status = 'failed';
      turn.error = '回答保存失败，请检查本机存储。';
    }
    this.notify(turn);
  }

  stop(id?: string) {
    if (!this.active || (id && id !== this.active.turn.id)) return;
    const { turn, controller } = this.active;
    controller.abort();
    turn.status = 'stopped';
    this.finish(turn);
  }

  close() {
    this.stop();
    this.db.close();
  }
}
