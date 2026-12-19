import {
  ArrowUp,
  Settings as Gear,
  GitBranch,
  Globe,
  History as HistoryIcon,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type ChatView, type Model, models, type Question, type Turn } from '../shared/workspace';
import { History, RenameChat } from './History';
import { Landscape } from './Landscape';
import { CopyButton, Reply } from './Reply';
import { ModelPicker, type Preferences } from './Settings';
import './chat.css';

const api = window.alter;
function updateTurn(view: ChatView, turn: Turn): ChatView {
  const turns = view.turns.at(-1)?.id === turn.id ? view.turns.slice(0, -1) : view.turns;
  return { ...view, turns: [...turns, turn] };
}

function branchQuestion(thread: string, turn: Turn): Question {
  return { thread, source: turn.id, id: crypto.randomUUID(), text: turn.text };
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
  const [renaming, setRenaming] = useState<{ id: string; title: string }>();
  useEffect(() => {
    if (!visible || model !== 'deepseek-flash') setWeb(false);
  }, [visible, model]);
  useEffect(() => {
    if (!history || !visible || renaming) return;
    function closeHistory(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) setHistory(false);
    }
    window.addEventListener('keydown', closeHistory);
    return () => window.removeEventListener('keydown', closeHistory);
  }, [history, visible, renaming]);
  const [view, setView] = useState<ChatView>();
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const latest = useRef<Question | null>(null);
  const pendingSave = useRef<Promise<void> | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const returnTo = useRef<string | null>(null);
  const text = view?.draft.text ?? '';
  const source = view?.draft.source;
  const turns = view?.turns ?? [];
  const editIndex = turns.findIndex((turn) => turn.id === source);
  const last = turns.at(-1);
  const title =
    view?.title ??
    (turns.find((turn) => turn.thread === view?.draft.thread)?.text ?? last?.text)
      ?.trim()
      .slice(0, 80);
  const answering = last?.status === 'streaming';
  const busy = sending || answering || loading;

  const open = useCallback(
    async (id: string | null, options?: { target?: string; fromReply?: string }) => {
      setLoading(true);
      setError('');
      try {
        const next =
          id && options?.fromReply
            ? await api.branchFromReply(id, options.fromReply)
            : await api.chatView(id);
        returnTo.current = options?.target ?? null;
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
    },
    [],
  );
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
  const editingThread = visible && !loading && !history ? view?.draft.thread : undefined;
  useEffect(() => {
    const field = input.current;
    if (!editingThread || !field) return;
    field.focus();
    if (source) field.setSelectionRange(field.value.length, field.value.length);
  }, [editingThread, source]);
  useEffect(() => {
    const area = scroll.current;
    const target = returnTo.current ?? source;
    if (visible && area && target) {
      document.getElementById(target)?.scrollIntoView({ block: 'start' });
      returnTo.current = null;
      return;
    }
    if (visible && last && area && follow.current) area.scrollTop = area.scrollHeight;
  }, [visible, last, source]);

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
      pendingSave.current = api.updateQuestion(draft);
      await pendingSave.current;
      if (latest.current === draft) setDirty(false);
    } catch {
      if (latest.current === draft) setDraftError(true);
    }
  }

  async function cancelEdit() {
    if (!view || busy) return;
    setLoading(true);
    setError('');
    try {
      const draft = await api.cancelEdit(view.draft.thread);
      latest.current = draft;
      returnTo.current = view.draft.source ?? null;
      setView({ ...view, draft });
      setWeb(false);
      setDirty(false);
      setDraftError(false);
    } catch {
      setError('无法取消编辑，请检查本机存储。');
    } finally {
      setLoading(false);
    }
  }

  async function send(question: Question) {
    if (!view || busy || draftError || !question.text.trim()) return;
    if (!configured) {
      settings();
      return;
    }
    setSending(true);
    setError('');
    follow.current = true;
    try {
      if (dirty) await pendingSave.current;
      const thread = await api.ask(question, { model, web: model === 'deepseek-flash' && web });
      setWeb(false);
      if (question.source) {
        setDirty(false);
        setDraftError(false);
        await open(thread);
        return;
      }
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
          {view?.origin && (
            <button
              type="button"
              className="origin"
              disabled={busy || dirty}
              onClick={() =>
                view.origin && void open(view.origin.parent, { target: view.origin.source })
              }
            >
              <GitBranch />
              原对话
            </button>
          )}
          {view && title && (
            <button
              type="button"
              className="chat-name"
              aria-label="编辑对话标题"
              disabled={loading}
              onClick={() => setRenaming({ id: view.draft.thread, title })}
            >
              <span>{title}</span>
              <Pencil />
            </button>
          )}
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
      {renaming && (
        <RenameChat
          chat={renaming}
          close={() => setRenaming(undefined)}
          saved={(title) => {
            setView((current) =>
              current?.draft.thread === renaming.id ? { ...current, title } : current,
            );
            setRenaming(undefined);
          }}
        />
      )}
      {history ? (
        <History
          renaming={!!renaming}
          rename={setRenaming}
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
                  <div key={turn.id} id={turn.id} className="exchange">
                    <p className="prompt" aria-current={turn.id === source}>
                      {turn.text}
                    </p>
                    {turn.status !== 'streaming' && !source && (
                      <div className="row turn-actions prompt-actions">
                        <button
                          type="button"
                          aria-label="编辑提问"
                          disabled={busy || dirty}
                          onClick={() => {
                            follow.current = true;
                            setWeb(false);
                            setError('');
                            void persist(branchQuestion(view.draft.thread, turn));
                          }}
                        >
                          <Pencil />
                        </button>
                        <button
                          type="button"
                          disabled={busy || dirty}
                          aria-label="重新生成"
                          onClick={() => void send(branchQuestion(view.draft.thread, turn))}
                        >
                          <RotateCcw />
                        </button>
                        {turn === last && turn.status !== 'complete' && (
                          <button
                            type="button"
                            aria-label="重新发送"
                            disabled={busy || dirty}
                            onClick={() =>
                              void send({
                                thread: view.draft.thread,
                                id: crypto.randomUUID(),
                                text: turn.text,
                              })
                            }
                          >
                            <Send />
                          </button>
                        )}
                      </div>
                    )}
                    <div className="speaker row">
                      <span className="mark" />
                      ALTER{' '}
                      <small>
                        {Object.hasOwn(models, turn.model)
                          ? models[turn.model as Model]
                          : turn.model}
                      </small>
                    </div>
                    <Reply turn={turn} />
                    {turn.status === 'streaming' && (
                      <small role="status">{turn.answer ? '正在生成…' : '等待回答…'}</small>
                    )}
                    {turn.status !== 'complete' && turn.status !== 'streaming' && (
                      <small>{turn.error || '已停止生成'}</small>
                    )}
                    {turn.answer && turn.status !== 'streaming' && (
                      <div className="row turn-actions">
                        <CopyButton label="复制回答" text={() => turn.answer} />
                        {turn.status === 'complete' && !source && (
                          <button
                            type="button"
                            aria-label="分支到新聊天"
                            disabled={busy || dirty}
                            onClick={() => void open(view.draft.thread, { fromReply: turn.id })}
                          >
                            <GitBranch />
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
              {source && (
                <div className="row edit-heading">
                  <GitBranch />
                  从第 {editIndex + 1} 轮分支，仅沿用此前对话
                  <button
                    type="button"
                    className="quiet push"
                    disabled={busy}
                    onClick={() => void cancelEdit()}
                  >
                    取消编辑
                  </button>
                </div>
              )}
              <textarea
                aria-label="对话消息"
                ref={input}
                rows={2}
                maxLength={100000}
                disabled={loading}
                readOnly={sending}
                placeholder="写下你的问题…"
                value={text}
                onChange={(event) =>
                  void persist({
                    ...view.draft,
                    id: crypto.randomUUID(),
                    text: event.target.value,
                  })
                }
                onKeyDown={(event) => {
                  if (
                    event.key === 'Escape' &&
                    source &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    void cancelEdit();
                  }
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
                  <button
                    type="button"
                    className="retry"
                    disabled={busy}
                    onClick={() => void persist(view.draft)}
                  >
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
                    disabled={!text.trim() || busy || draftError}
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
