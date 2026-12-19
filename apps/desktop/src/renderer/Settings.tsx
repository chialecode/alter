import {
  Check,
  ChevronDown,
  Download,
  HardDrive,
  KeyRound,
  Paintbrush,
  Upload,
} from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { type Model, models } from '../shared/workspace';

export interface Preferences {
  model: Model;
  choose: (model: Model) => void;
  configured: boolean | undefined;
  setConfigured: (value: boolean) => void;
}

export function ModelPicker({ model, choose }: Pick<Preferences, 'model' | 'choose'>) {
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        className="model-choice"
        type="button"
        aria-label="选择模型"
        popoverTarget="model-options"
      >
        <span>{models[model]}</span>
        <ChevronDown />
      </button>
      <div ref={menu} className="model-menu" id="model-options" popover="auto">
        {Object.entries(models).map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={model === id}
            onClick={() => {
              choose(id as Model);
              menu.current?.hidePopover();
              button.current?.focus();
            }}
          >
            <span>
              {label}
              <small>{id === 'deepseek-flash' ? '日常对话，支持联网搜索' : '复杂分析'}</small>
            </span>
            {model === id && <Check />}
          </button>
        ))}
      </div>
    </>
  );
}

function ChatBackup() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  async function run(action: 'exportChats' | 'restoreChats') {
    if (busy) return;
    setBusy(true);
    setResult('');
    try {
      setResult(await window.alter[action]());
    } catch {
      setResult(
        action === 'exportChats'
          ? '导出失败，请检查保存位置和可用空间。'
          : '恢复失败，请检查备份和本机存储。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="row">
        <span>对话备份</span>
        <button
          type="button"
          className="quiet push"
          disabled={busy}
          onClick={() => void run('exportChats')}
        >
          <Download />
          导出全部对话
        </button>
        <button
          type="button"
          className="quiet"
          disabled={busy}
          onClick={() => void run('restoreChats')}
        >
          <Upload />
          恢复对话
        </button>
      </div>
      <p>明文 JSONL 文件包含对话、标题、分支和引用。密钥和草稿仅留在本机。恢复时跳过已有对话。</p>
      {result && <p role="status">{result}</p>}
    </>
  );
}

export function Settings({
  preferences,
  appearance,
  reveal,
  back,
}: {
  preferences: Preferences;
  appearance: ReactNode;
  reveal: () => void;
  back: () => void;
}) {
  const { configured, setConfigured } = preferences;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  async function save(key: string | null) {
    if (busy) return;
    setError('');
    setSuccess('');
    if (key !== null && !key.trim()) {
      setError('请填写密钥。');
      return;
    }
    setBusy(true);
    try {
      await window.alter.setDeepSeekKey(key);
      if (input.current) input.current.value = '';
      setConfigured(key !== null);
      setSuccess(key === null ? '密钥已移除' : '密钥已保存');
    } catch {
      setError('操作失败，请检查密钥格式和系统安全存储。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="content">
      <section className="preferences document">
        <div className="row">
          <h2>设置</h2>
          <button className="quiet push" type="button" onClick={back}>
            完成
            <Check />
          </button>
        </div>
        <h3>
          <KeyRound />
          模型与服务
        </h3>
        <div className="row">
          对话模型
          <div className="push">
            <ModelPicker {...preferences} />
          </div>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save(input.current?.value ?? '');
          }}
        >
          <label htmlFor="provider-key">
            DeepSeek API Key{' '}
            <small>{configured ? '已配置' : configured === false ? '未配置' : '状态未知'}</small>
          </label>
          <div className="row">
            <input
              ref={input}
              id="provider-key"
              type="password"
              autoComplete="off"
              required
              maxLength={512}
              placeholder={configured ? '输入新密钥以替换' : '粘贴 DeepSeek API Key'}
              disabled={busy}
            />
            <button type="submit" className="primary" disabled={busy}>
              保存密钥
            </button>
          </div>
          <div className="row">
            <small role="status">{success || '密钥由系统加密，仅保存在本机。'}</small>
            {configured !== false && (
              <button
                type="button"
                className="quiet push"
                onClick={() => void save(null)}
                disabled={busy}
              >
                移除密钥
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
        <p>
          发送时，DeepSeek 会收到本次提问和当前对话中已完成的问答。Flash
          可按次允许联网搜索，由模型决定是否调用，可能产生额外费用。
        </p>
        <h3>
          <Paintbrush />
          外观
        </h3>
        {appearance}
        <h3>
          <HardDrive />
          本机数据
        </h3>
        <div className="row">
          <span>Markdown 笔记</span>
          <button type="button" onClick={reveal} className="quiet push">
            打开资料库
          </button>
        </div>
        <p>对话历史和草稿以明文保存在本机 SQLite 数据库中。</p>
        <ChatBackup />
        <small>ALTER　v{window.alter.version}</small>
      </section>
    </div>
  );
}
