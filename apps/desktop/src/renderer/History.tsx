import { ArrowLeft, GitBranch, MessagesSquare, Pencil, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Thread } from '../shared/workspace';

const date = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const time = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
function day(value: number) {
  const now = new Date();
  const label = date.format(value);
  if (label === date.format(now)) return '今天';
  now.setDate(now.getDate() - 1);
  return label === date.format(now) ? '昨天' : label;
}

export function RenameChat({
  chat,
  close,
  saved,
}: {
  chat: Pick<Thread, 'id' | 'title'>;
  close: () => void;
  saved: (title: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(chat.title.replace(/[\r\n]+/g, ' '));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    dialog?.querySelector('input')?.select();
    return () => dialog?.close();
  }, []);
  async function save() {
    if (!title.trim() || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      saved(await window.alter.renameChat(chat.id, title));
    } catch {
      setSaving(false);
      setFailed(true);
    }
  }
  return (
    <dialog
      className="rename-chat"
      aria-labelledby="rename-label"
      ref={modal}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          void save();
        }
      }}
    >
      <label id="rename-label" htmlFor="chat-title">
        编辑对话标题
      </label>
      <input
        id="chat-title"
        value={title}
        maxLength={120}
        disabled={saving}
        onChange={(event) => setTitle(event.target.value)}
      />
      {failed && <p role="alert">标题保存失败，请重试。</p>}
      <div className="row">
        <button type="button" className="push" disabled={saving} onClick={close}>
          取消
        </button>
        <button
          type="button"
          className="primary"
          disabled={!title.trim() || saving}
          onClick={() => void save()}
        >
          保存标题
        </button>
      </div>
    </dialog>
  );
}

export function History({
  current,
  rename,
  renaming,
  open,
  back,
}: {
  current: string | undefined;
  rename: (chat: Pick<Thread, 'id' | 'title'>) => void;
  renaming: boolean;
  open: (id: string) => void;
  back: () => void;
}) {
  const [query, setQuery] = useState('');
  const [threads, setThreads] = useState<Thread[]>();
  const [error, setError] = useState(false);

  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  useEffect(() => {
    if (error || renaming) return;
    let stale = false;
    const timer = setTimeout(
      () => {
        window.alter
          .history(query)
          .then((rows) => {
            if (!stale) setThreads(rows);
          })
          .catch(() => {
            if (!stale) setError(true);
          });
      },
      query ? 120 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, error, renaming]);
  return (
    <div className="history document">
      <button className="quiet" type="button" onClick={back}>
        <ArrowLeft />
        返回对话
      </button>
      <h2>对话历史</h2>
      <div className="row find-chat">
        <Search />
        <input
          ref={field}
          aria-label="搜索对话"
          placeholder="搜索标题、提问和回答"
          maxLength={200}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setError(false);
            setThreads(undefined);
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setError(false);
              setThreads(undefined);
              field.current?.focus();
            }}
            aria-label="清空搜索"
          >
            <X />
          </button>
        )}
      </div>
      {error ? (
        <button
          className="quiet"
          type="button"
          onClick={() => {
            setError(false);
          }}
        >
          读取失败，点击重试
        </button>
      ) : threads?.length === 0 ? (
        <div className="empty">
          <MessagesSquare />
          {query ? '没有找到匹配的对话' : '还没有对话'}
        </div>
      ) : null}
      {threads?.map((row, index) => {
        const previous = threads[index - 1];
        const group = day(row.updated);
        return (
          <div key={row.id}>
            {(!previous || day(previous.updated) !== group) && <h3>{group}</h3>}
            <div className="history-row">
              <button
                type="button"
                className="history-item"
                aria-current={row.id === current}
                onClick={() => open(row.id)}
              >
                {row.parent ? <GitBranch aria-label="对话分支" /> : <MessagesSquare />}
                <span>
                  <strong>{row.title}</strong>
                  <small>
                    {row.preview.replaceAll('**', '').replaceAll('`', '').trim() || '暂无回答'}
                  </small>
                </span>
                <small>
                  {time.format(row.updated)}
                  <br />
                  {row.id === current ? '当前对话' : row.parent ? '对话分支' : `${row.count} 轮`}
                </small>
              </button>
              <div className="turn-actions">
                <button type="button" aria-label="编辑对话标题" onClick={() => rename(row)}>
                  <Pencil />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
