import {
  ArrowUp,
  Settings as Gear,
  HardDrive,
  History,
  LibraryBig,
  MessagesSquare,
  Monitor,
  Moon,
  PanelRight,
  Quote,
  RefreshCw,
  SquarePen,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Draft, Model, Note } from '../shared/workspace';
import { Chat } from './Chat';
import { Landscape } from './Landscape';
import { Detail, FileInfo, List, title, useReadingPosition } from './Notebook';
import { Settings } from './Settings';
import { Workspace } from './Workspace';
import './style.css';

const pages = { chat: '对话', write: '随手记', library: '资料库', changes: '最近变更' };
type Page = keyof typeof pages;
const themes = { system: '跟随系统', light: '浅色', dark: '深色' };
const accents = { clay: '陶土橙', pine: '松绿', iris: '鸢尾蓝' };
const api = window.alter;

function useAppearance() {
  const [theme, setTheme] = useState(localStorage.getItem('theme') ?? 'system');
  const [accent, setAccent] = useState(localStorage.getItem('accent') ?? 'clay');
  useEffect(() => {
    api.setTheme?.(theme);
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = accent;
    localStorage.setItem('theme', theme);
    localStorage.setItem('accent', accent);
  }, [theme, accent]);
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <div className="appearance">
      <label>
        <Icon />
        <select value={theme} aria-label="外观" onChange={(e) => setTheme(e.target.value)}>
          {Object.entries(themes).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="swatches">
        {Object.entries(accents).map(([id, name]) => (
          <button
            type="button"
            data-accent={id}
            key={id}
            title={name}
            aria-label={name}
            aria-pressed={accent === id}
            onClick={() => setAccent(id)}
          >
            <span />
          </button>
        ))}
      </div>
    </div>
  );
}

function App() {
  const appearance = useAppearance();
  const [settings, setSettings] = useState(false);
  const [configured, setConfigured] = useState<boolean>();
  const [model, setModel] = useState<Model>(
    localStorage.getItem('model') === 'deepseek-v4-pro' ? 'deepseek-v4-pro' : 'deepseek-flash',
  );
  const preferences = {
    model,
    configured,
    setConfigured,
    choose: (value: Model) => {
      setModel(value);
      localStorage.setItem('model', value);
    },
  };
  useEffect(() => {
    void api
      .hasDeepSeekKey()
      .then(setConfigured)
      .catch(() => setConfigured(undefined));
  }, []);
  function showSettings() {
    setSettings(true);
  }
  function closeSettings() {
    setSettings(false);
  }

  const [dock, changeDock] = useState<'info' | 'note' | null>(null);
  const reading = useReadingPosition();
  function setDock(next: typeof dock) {
    if (next === dock) return;
    reading.remember();
    changeDock(next);
  }
  const [saved, setSaved] = useState(false);
  const [page, setPage] = useState<Page>(
    localStorage.getItem('entry') === 'chat' ? 'chat' : 'write',
  );
  const [fold, setFold] = useState(localStorage.getItem('fold') === 'yes');
  const [notes, setNotes] = useState<Note[]>([]);
  const [selection, select] = useState<Pick<Note, 'id' | 'path'> | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [draftError, setDraftError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = useRef<Draft | null>(null);
  const committing = useRef(false);
  const selected =
    notes.find((n) => n.id === selection?.id && n.path === selection.path) ??
    notes.find((n) => n.id === selection?.id);
  const changes = notes.some((n) => n.changed !== null || n.status !== 'available');

  const refresh = useCallback(async () => {
    try {
      setNotes(await api.scan());
      setProblem('');
    } catch {
      setProblem('无法读取资料库，请检查笔记目录和文件编码。');
    }
  }, []);
  const load = useCallback(async () => {
    try {
      const restored = await api.loadDraft();
      latest.current = restored;
      setDraft(restored);
      requestAnimationFrame(() => input.current?.focus());
      setDraftError('');
    } catch {
      setDraftError('无法读取草稿');
    }
  }, []);
  useEffect(() => {
    void refresh().then(load);
    const unsubscribe = api.onChange(refresh);
    window.addEventListener('focus', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
    };
  }, [load, refresh]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, saving]);

  function navigate(next: Page) {
    closeSettings();
    if (next === 'chat' || next === 'write') localStorage.setItem('entry', next);
    setDock(null);
    setPage(next);
    select(null);
    if (next === 'write') requestAnimationFrame(() => input.current?.focus());
    else if (next !== 'chat') void refresh();
  }
  function toggle() {
    reading.remember();
    setFold(!fold);
    localStorage.setItem('fold', fold ? 'no' : 'yes');
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.isComposing || document.querySelector(':popover-open')) return;
      if (settings) {
        if (event.key === 'Escape') closeSettings();
        return;
      }
      if (event.key === 'Escape') setDock(null);
      if (!(event.ctrlKey || event.metaKey)) return;
      if (selected && event.code === 'Backslash') {
        event.preventDefault();
        setDock(dock === 'info' ? null : 'info');
      }
      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggle();
      }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        navigate('write');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  async function persist(next: Draft) {
    setSaved(false);
    latest.current = next;
    setDraft(next);
    setDirty(true);
    setDraftError('');
    try {
      await api.updateDraft(next);
      if (latest.current === next) setDirty(false);
    } catch {
      if (latest.current === next) setDraftError('草稿保存失败');
    }
  }
  async function save() {
    if (committing.current || !draft?.text.trim()) return;
    committing.current = true;
    setSaving(true);
    setDraftError('');
    try {
      await api.save(draft);
      if (latest.current === draft) {
        const blank = { id: crypto.randomUUID(), text: '' };
        latest.current = blank;
        setDraft(blank);
        setDirty(false);
        if (selected) setSaved(true);
        else setPage('library');
      }
      await refresh();
    } catch {
      if (latest.current === draft) setDraftError('记录保存失败');
      else setProblem('上一条记录保存失败，当前草稿已保留。');
    } finally {
      committing.current = false;
      setSaving(false);
    }
  }
  async function reveal(id?: string) {
    try {
      await api.reveal(id);
    } catch {
      setProblem('无法定位文件，请刷新资料库。');
    }
  }
  const composer = (
    <div className="compose">
      <textarea
        ref={input}
        rows={3}
        disabled={!draft}
        value={draft?.text ?? ''}
        aria-label="记录内容"
        placeholder="写下一句话，或一段还没想完的事…"
        onChange={(event) => void persist({ id: crypto.randomUUID(), text: event.target.value })}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            (event.ctrlKey || event.metaKey) &&
            !event.nativeEvent.isComposing &&
            event.keyCode !== 229
          ) {
            event.preventDefault();
            void save();
          }
        }}
      />
      <div className="row actions">
        {draftError ? (
          <button
            type="button"
            className="retry"
            onClick={() => (draft ? (dirty ? persist(draft) : save()) : load())}
          >
            {draftError} · 重试
          </button>
        ) : (
          <small aria-live="polite">
            {dirty ? '正在保存…' : draft?.text ? '草稿已保存' : saved ? '记录已保存' : '仅存本机'}
          </small>
        )}
        <button
          type="button"
          className="primary push"
          title="Ctrl / ⌘ + Enter"
          disabled={!draft?.text.trim() || saving}
          onClick={save}
        >
          {saving ? '保存中…' : '保存为记录'}
          <ArrowUp />
        </button>
      </div>
    </div>
  );
  const panel =
    selected && dock
      ? {
          title: dock === 'info' ? '文件信息' : '随手记',
          close: () => setDock(null),
          content:
            dock === 'info' ? (
              <FileInfo note={selected} reveal={() => reveal(selected.id)} />
            ) : (
              <>
                <Excerpt
                  note={selected}
                  append={(excerpt) => {
                    if (!latest.current) return;
                    const text = latest.current.text;
                    void persist({
                      id: crypto.randomUUID(),
                      text: text ? `${text}\n\n${excerpt}` : excerpt,
                    });
                    input.current?.focus();
                  }}
                />
                {composer}
              </>
            ),
        }
      : null;
  const tools = selected ? (
    <>
      <button
        type="button"
        aria-label="边读边记"
        title="边读边记"
        onMouseDown={(event) => event.preventDefault()}
        aria-pressed={dock === 'note'}
        onClick={() => {
          setDock(dock === 'note' ? null : 'note');
          setSaved(false);
        }}
      >
        <SquarePen />
        <span>边读边记</span>
      </button>
      <button
        type="button"
        aria-label="文件信息"
        title="文件信息"
        aria-pressed={dock === 'info'}
        onClick={() => setDock(dock === 'info' ? null : 'info')}
      >
        <PanelRight />
      </button>
    </>
  ) : page === 'chat' ? null : page !== 'write' ? (
    <>
      <button type="button" title="刷新资料库" aria-label="刷新资料库" onClick={refresh}>
        <RefreshCw />
      </button>
      <button type="button" title="随手记" aria-label="随手记" onClick={() => navigate('write')}>
        <SquarePen />
        <span>随手记</span>
      </button>
    </>
  ) : fold ? (
    <button type="button" className="library-shortcut" onClick={() => navigate('library')}>
      <LibraryBig />
      资料库
    </button>
  ) : null;

  return (
    <Workspace
      folded={fold}
      toggleSidebar={toggle}
      section={settings && selected ? title(selected) : pages[page]}
      title={settings ? '设置' : selected ? title(selected) : pages[page]}
      back={
        settings
          ? closeSettings
          : selected
            ? () => {
                select(null);
                setDock(null);
              }
            : undefined
      }
      sidebar={
        <>
          <nav aria-label="主导航">
            <button
              type="button"
              aria-pressed={!settings && page === 'chat'}
              onClick={() => navigate('chat')}
            >
              <MessagesSquare />
              对话
            </button>
            <button
              type="button"
              aria-pressed={!settings && page === 'write'}
              onClick={() => navigate('write')}
            >
              <SquarePen />
              随手记
            </button>
            <button
              type="button"
              aria-pressed={!settings && page === 'library'}
              onClick={() => navigate('library')}
            >
              <LibraryBig />
              资料库
            </button>
            <button
              type="button"
              aria-pressed={!settings && page === 'changes'}
              onClick={() => navigate('changes')}
            >
              <History />
              最近变更{changes && <span className="pip" />}
            </button>
          </nav>
          <div className="recent">
            {notes.length > 0 && <h3>近期记录</h3>}
            {notes.slice(0, 6).map((note) => (
              <button
                key={note.id + note.path}
                type="button"
                aria-current={selected === note}
                title={note.path}
                onClick={() => {
                  closeSettings();
                  setPage('library');
                  setDock(null);
                  select(note);
                }}
              >
                {title(note)}
              </button>
            ))}
          </div>
          <div className="foot">
            <button
              type="button"
              className="open-settings"
              aria-label="设置"
              aria-pressed={settings}
              onClick={showSettings}
            >
              <Gear />
              <span>设置</span>
            </button>
            <button type="button" onClick={() => reveal()}>
              <HardDrive />
              本地资料库<small>v{api.version}</small>
            </button>
          </div>
        </>
      }
      tools={settings ? null : tools}
      notice={
        problem && (
          <div className="warning" role="alert">
            {problem}
            <button type="button" onClick={refresh}>
              刷新
            </button>
          </div>
        )
      }
      panel={settings ? null : panel}
    >
      <Chat
        visible={!settings && page === 'chat'}
        preferences={preferences}
        settings={showSettings}
      />
      {settings && (
        <Settings
          appearance={appearance}
          preferences={preferences}
          reveal={() => reveal()}
          back={closeSettings}
        />
      )}
      {page !== 'chat' && (
        <div
          className={settings ? 'content behind-settings' : 'content'}
          ref={reading.viewport}
          key={selected?.path ?? page}
        >
          {page === 'write' ? (
            <section className="write">
              <Landscape />
              <h2>今天在想些什么？</h2>
              {composer}
            </section>
          ) : selected ? (
            <Detail note={selected} changes={page === 'changes'} />
          ) : (
            <List
              changes={page === 'changes'}
              notes={notes}
              open={select}
              write={() => navigate('write')}
            />
          )}
        </div>
      )}
    </Workspace>
  );
}

function Excerpt({ note, append }: { note: Note; append: (text: string) => void }) {
  const [excerpt, setExcerpt] = useState('');
  useEffect(() => {
    function read() {
      const selection = window.getSelection();
      const article = document.querySelector('article');
      if (
        selection &&
        article?.contains(selection.anchorNode) &&
        article.contains(selection.focusNode)
      ) {
        setExcerpt(selection.toString().trim());
      } else setExcerpt('');
    }
    read();
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, []);
  return (
    <button
      type="button"
      className="quiet excerpt"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const quote = excerpt
          ? `${excerpt
              .split('\n')
              .map((line) => `> ${line}`)
              .join('\n')}\n`
          : '';
        append(`${quote}来源：${note.path}\n\n`);
      }}
    >
      <Quote />
      {excerpt ? '引用选中文字' : '插入来源文件名'}
    </button>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(<App />);
