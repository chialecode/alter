import { diffLines } from 'diff';
import {
  ArrowLeft,
  ArrowUpRight,
  FileText,
  FolderOpen,
  GitCompareArrows,
  History,
  PanelRight,
  RefreshCw,
  SquarePen,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
  refresh: () => void;
}
export function List({ changes, notes, open, write, refresh }: ListProps) {
  const rows = changes
    ? notes
        .filter((n) => n.changed !== null || n.status !== 'available')
        .sort((a, b) => (b.changed ?? b.updated) - (a.changed ?? a.updated))
    : notes;
  return (
    <section className="document">
      <div className="row heading">
        <h2>{changes ? '最近变更' : '资料库'}</h2>
        <button
          type="button"
          className="icon"
          title="刷新资料库"
          aria-label="刷新资料库"
          onClick={refresh}
        >
          <RefreshCw />
        </button>
        <button type="button" className="quiet" onClick={write}>
          <SquarePen />
          随手记
        </button>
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

interface DetailProps {
  note: Note;
  changes: boolean;
  back: () => void;
  reveal: () => void;
}
export function Detail({ note, changes, back, reveal }: DetailProps) {
  const [info, setInfo] = useState(false);
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && event.code === 'Backslash') {
        event.preventDefault();
        setInfo((value) => !value);
      } else if (event.key === 'Escape') setInfo(false);
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, []);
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
    <>
      <section className="document">
        <div className="row">
          <button className="quiet" type="button" onClick={back}>
            <ArrowLeft />
            {changes ? '最近变更' : '资料库'}
          </button>
          <button
            type="button"
            className="quiet push"
            aria-pressed={info}
            onClick={() => setInfo(!info)}
          >
            <PanelRight />
            文件信息
          </button>
        </div>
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
      {info && (
        <section className="inspector" aria-label="文件信息">
          <div className="row">
            <h3>文件信息</h3>
            <button
              type="button"
              className="icon"
              aria-label="关闭文件信息"
              onClick={() => setInfo(false)}
            >
              <X />
            </button>
          </div>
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
        </section>
      )}
    </>
  );
}
