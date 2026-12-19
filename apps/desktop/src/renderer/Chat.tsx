import {
  ArrowUp,
  Settings as Gear,
  Globe,
  History as HistoryIcon,
  Plus,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type ChatView, type Model, models, type Question, type Turn } from '../shared/workspace';
import { History } from './History';
import { Landscape } from './Landscape';
import { Reply } from './Reply';
import { ModelPicker, type Preferences } from './Settings';
import './chat.css';

const api = window.alter;
function updateTurn(view: ChatView, turn: Turn): ChatView {
  const turns = view.turns.at(-1)?.id === turn.id ? view.turns.slice(0, -1) : view.turns;
  return { ...view, turns: [...turns, turn] };
}

export function Chat({
  visible,
  preferences,
  settings,
}: {
  visible: boolean;
  preferences: Preferences;
  settings: () => void;
}) {
  const { model, configured } = preferences;
  const [web, setWeb] = useState(false);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    if (!visible || model !== 'deepseek-flash') setWeb(false);
  }, [visible, model]);
  useEffect(() => {
    if (!history || !visible) return;
    function closeHistory(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) setHistory(false);
    }
    window.addEventListener('keydown', closeHistory);
    return () => window.removeEventListener('keydown', closeHistory);
  }, [history, visible]);
  const [view, setView] = useState<ChatView>();
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const latest = useRef<Question | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const text = view?.draft.text ?? '';
  const turns = view?.turns ?? [];
  const last = turns.at(-1);
  const answering = last?.status === 'streaming';
  const busy = sending || answering || loading;

  const open = useCallback(async (id: string | null) => {
    setLoading(true);
    setError('');
    try {
      const next = await api.chatView(id);
      follow.current = true;
      latest.current = next.draft;
      setView(next);
      setWeb(false);
      setHistory(false);
    } catch {
      setError('无法打开对话，请检查本机存储。');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const unsubscribe = api.onTurn((turn) => {
      setView((current) =>
        current?.draft.thread === turn.thread ? updateTurn(current, turn) : current,
      );
    });
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (visible && !view) void open(null);
  }, [visible, view, open]);
  const editing = visible && !!view && !loading && !history;
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);
  useEffect(() => {
    const area = scroll.current;
    if (visible && last && area && follow.current) area.scrollTop = area.scrollHeight;
  }, [visible, last]);

  useEffect(() => {
    if (!dirty && !sending) return;
    function prevent(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, sending]);

  async function persist(draft: Question) {
    latest.current = draft;
    setView((current) => current && { ...current, draft });
    setDirty(true);
    setDraftError(false);
    try {
      await api.updateQuestion(draft);
      if (latest.current === draft) setDirty(false);
    } catch {
      if (latest.current === draft) setDraftError(true);
    }
  }

  async function send(question: Question) {
    if (!view || busy || !question.text.trim()) return;
    if (!configured) {
      settings();
      return;
    }
    setSending(true);
    setError('');
    follow.current = true;
    try {
      await api.ask(question, { model, web: model === 'deepseek-flash' && web });
      setWeb(false);
      if (latest.current === question) {
        const blank = { id: crypto.randomUUID(), thread: question.thread, text: '' };
        latest.current = blank;
        setView((current) => current && { ...current, draft: blank });
        setDirty(false);
        setDraftError(false);
      }
    } catch {
      setError('发送失败，请检查本机存储和密钥设置。');
    } finally {
      setSending(false);
    }
  }
  if (!visible) return null;
  return (
    <section className="chat" aria-label="AI 对话">
      {!history && (
        <div className="chat-tools row">
          <button
            type="button"
            className="history-open"
            aria-label="对话历史"
            disabled={busy || dirty}
            onClick={() => {
              setWeb(false);
              setHistory(true);
            }}
          >
            <HistoryIcon />
            对话历史
          </button>
          {turns[0] && <span className="chat-name">{turns[0].text}</span>}
          <button
            type="button"
            className="push"
            disabled={busy || dirty || !turns.length}
            onClick={() => void open(null)}
          >
            <Plus />
            新对话
          </button>
          <button type="button" aria-label="模型设置" title="模型设置" onClick={settings}>
            <Gear />
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="warning">
          {error}
          {!view && (
            <button type="button" onClick={() => void open(null)}>
              重试
            </button>
          )}
        </div>
      )}
      {history ? (
        <History
          current={view?.draft.thread}
          open={(id) => {
            if (!busy) void open(id);
          }}
          back={() => setHistory(false)}
        />
      ) : (
        view && (
          <div className={turns.length ? 'conversation' : 'write'}>
            {turns.length ? (
              <div
                ref={scroll}
                className="transcript"
                onScroll={(event) => {
                  const area = event.currentTarget;
                  follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 50;
                }}
              >
                {turns.map((turn) => (
                  <div key={turn.id} className="exchange">
                    <p className="prompt">{turn.text}</p>
                    <div className="speaker row">
                      <span className="mark" />
                      ALTER <small>{models[turn.model as Model] ?? turn.model}</small>
                    </div>
                    <Reply turn={turn} />
                    {turn.status === 'streaming' && (
                      <small role="status">{turn.answer ? '正在生成…' : '等待回答…'}</small>
                    )}
                    {(turn.status === 'failed' || turn.status === 'stopped') && (
                      <div className="row">
                        <small>{turn.error || '已停止生成'}</small>
                        {turn === last && (
                          <button
                            type="button"
                            className="quiet"
                            disabled={busy}
                            onClick={() =>
                              void send({
                                thread: turn.thread,
                                id: crypto.randomUUID(),
                                text: turn.text,
                              })
                            }
                          >
                            重新发送
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <Landscape />
                <h2>想聊点什么？</h2>
              </>
            )}
            <div className="compose">
              <textarea
                aria-label="对话消息"
                ref={input}
                rows={2}
                maxLength={100000}
                disabled={loading}
                placeholder="写下你的问题…"
                value={text}
                onChange={(event) =>
                  void persist({
                    thread: view.draft.thread,
                    id: crypto.randomUUID(),
                    text: event.target.value,
                  })
                }
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    (event.ctrlKey || event.metaKey) &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    void send(view.draft);
                  }
                }}
              />
              <div className="row actions chat-actions">
                <ModelPicker {...preferences} />
                <button
                  type="button"
                  className="web-toggle"
                  disabled={model !== 'deepseek-flash' || busy}
                  aria-pressed={web}
                  aria-label="联网搜索"
                  title={
                    model === 'deepseek-flash'
                      ? '仅本次允许模型联网搜索，可能额外计费'
                      : '联网搜索需要 DeepSeek Flash'
                  }
                  onClick={() => setWeb(!web)}
                >
                  <Globe />
                  <span>联网搜索</span>
                </button>
                {draftError ? (
                  <button type="button" className="retry" onClick={() => void persist(view.draft)}>
                    草稿失败 · 重试
                  </button>
                ) : (
                  <small className="draft-state">
                    {dirty ? '正在保存…' : text ? '草稿已保存' : ''}
                  </small>
                )}
                {answering ? (
                  <button
                    type="button"
                    className="primary push"
                    onClick={() =>
                      void api.stop(last.id).catch(() => setError('无法停止，请重试。'))
                    }
                  >
                    <Square />
                    停止生成
                  </button>
                ) : configured ? (
                  <button
                    type="button"
                    className="primary push"
                    disabled={!text.trim() || busy}
                    title="Ctrl / ⌘ + Enter"
                    onClick={() => void send(view.draft)}
                  >
                    发送
                    <ArrowUp />
                  </button>
                ) : (
                  <button type="button" className="primary push" onClick={settings}>
                    配置密钥
                    <Gear />
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      )}
    </section>
  );
}
