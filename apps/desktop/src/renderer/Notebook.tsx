import { diffLines } from 'diff';
import { ArrowUpRight, FileText, FolderOpen, GitCompareArrows, History } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../shared/workspace';

export function title(note: Note) {
  return (
    note.text
      .trim()
      .split(/\r?\n/)[0]
      ?.replace(/^#+\s+/, '')
      .slice(0, 80) || note.path
  );
}

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
function state(note: Note) {
  if (note.status === 'missing') return '文件缺失 · 上次快照';
  if (note.status === 'conflict') return '标识冲突 · 请核对文件';
  return note.changed ? '外部修改' : 'Markdown';
}

interface ListProps {
  changes: boolean;
  notes: Note[];
  open: (note: Note) => void;
  write: () => void;
}
export function List({ changes, notes, open, write }: ListProps) {
  const rows = changes
    ? notes
        .filter((n) => n.changed !== null || n.status !== 'available')
        .sort((a, b) => (b.changed ?? b.updated) - (a.changed ?? a.updated))
    : notes;
  return (
    <section className="document">
      <div className="row heading">
        <h2>{changes ? '最近变更' : '资料库'}</h2>
      </div>
      {rows.length === 0 && (
        <div className="empty">
          {changes ? <History /> : <FileText />}
          <p>{changes ? '还没有检测到外部修改' : '资料库里还没有笔记'}</p>
          {!changes && (
            <button type="button" onClick={write}>
              写下第一条记录
              <ArrowUpRight />
            </button>
          )}
        </div>
      )}
      {rows.map((note) => (
        <button
          type="button"
          className="entry"
          key={note.path + note.id}
          onClick={() => open(note)}
        >
          <strong>{title(note)}</strong>
          <span>{note.text.trim().split(/\r?\n/).slice(1).join(' ').trim()}</span>
          <small>
            {state(note)}　·　{date.format(changes ? (note.changed ?? note.updated) : note.updated)}
          </small>
        </button>
      ))}
    </section>
  );
}

export function FileInfo({ note, reveal }: { note: Note; reveal: () => void }) {
  return (
    <>
      <dl>
        <dt>位置</dt>
        <dd>Notes / {note.path}</dd>
        <dt>修改时间</dt>
        <dd>{date.format(note.updated)}</dd>
        {note.changed !== null && (
          <>
            <dt>发现修改</dt>
            <dd>{date.format(note.changed)}</dd>
          </>
        )}
        <dt>字符数</dt>
        <dd>{Array.from(note.text).length}</dd>
      </dl>
      {note.status === 'available' && (
        <button type="button" className="quiet" onClick={reveal}>
          <FolderOpen />
          定位文件
        </button>
      )}
    </>
  );
}

// A fixed scrollTop points at different text after a side panel changes the line width.
export function useReadingPosition() {
  const viewport = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ range: Range; top: number } | null>(null);
  useLayoutEffect(() => {
    const point = anchor.current;
    anchor.current = null;
    const view = viewport.current;
    if (!point || !view?.contains(point.range.startContainer)) return;
    const bounds = view.getBoundingClientRect();
    const line = point.range.getBoundingClientRect();
    const target = Math.min(point.top, bounds.bottom - line.height - 12);
    view.scrollTop += line.top - target;
  });

  function remember() {
    const view = viewport.current;
    const article = view?.querySelector('article');
    if (!view || !article) return;
    const bounds = view.getBoundingClientRect();
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && article.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0).cloneRange();
      range.collapse(true);
      const top = range.getBoundingClientRect().top;
      if (top >= bounds.top && top < bounds.bottom) {
        anchor.current = { range, top };
        return;
      }
    }
    if (!view.scrollTop) return;
    const caret = document.caretPositionFromPoint(
      article.getBoundingClientRect().left + 2,
      bounds.top + 20,
    );
    if (!caret || !article.contains(caret.offsetNode)) return;
    const range = document.createRange();
    range.setStart(caret.offsetNode, caret.offset);
    anchor.current = { range, top: range.getBoundingClientRect().top };
  }
  return { viewport, remember };
}

export function Detail({ note, changes }: { note: Note; changes: boolean }) {
  const [compare, setCompare] = useState(changes);
  const showDiff = compare && note.previous !== null;
  const lines = useMemo(() => {
    if (!showDiff || note.previous === null) return [];
    let offset = 0;
    return diffLines(note.previous, note.text).map((part) => {
      offset += part.value.length;
      return { ...part, offset };
    });
  }, [note, showDiff]);
  return (
    <section className="document">
      <div className="path">Notes / {note.path}</div>
      <div className="row meta">
        <small>
          {state(note)}　·　{date.format(note.changed ?? note.updated)}
        </small>
        {note.previous !== null && (
          <button type="button" className="quiet" onClick={() => setCompare(!compare)}>
            <GitCompareArrows />
            {showDiff ? '查看原文' : '查看修改'}
          </button>
        )}
      </div>
      {showDiff ? (
        <div className="diff">
          {lines.map((part) => (
            <div
              key={part.offset}
              className={part.added ? 'added' : part.removed ? 'removed' : 'same'}
            >
              <span>{part.added ? '+' : part.removed ? '−' : ' '}</span>
              {part.value}
            </div>
          ))}
        </div>
      ) : (
        <article>{note.text}</article>
      )}
    </section>
  );
}
