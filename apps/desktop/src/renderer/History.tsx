import { ArrowLeft, GitBranch, MessagesSquare, Search, X } from 'lucide-react';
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

export function History({
  current,
  open,
  back,
}: {
  current: string | undefined;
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
    if (error) return;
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
  }, [query, error]);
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
          placeholder="搜索提问和回答"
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
          </div>
        );
      })}
    </div>
  );
}
