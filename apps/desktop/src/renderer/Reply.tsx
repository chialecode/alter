import { Check, Copy, Globe } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import type { Turn } from '../shared/workspace';

const elements = [
  'p',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'pre',
  'code',
  'span',
  'blockquote',
  'hr',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
];
const bodyHeading = ({ children }: { children?: React.ReactNode }) => <h4>{children}</h4>;

export function CopyButton({ label, text }: { label: string; text: () => string }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 1800);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setFeedback('已复制');
    } catch {
      setFeedback('复制失败，请手动选择文本');
    }
  }
  return (
    <button type="button" aria-label={label} onClick={copy}>
      {feedback === '已复制' ? <Check /> : <Copy />}
      {feedback && <span role="status">{feedback}</span>}
    </button>
  );
}

// Register the bundled grammars once for the whole transcript.
const highlight = rehypeHighlight();
const plugins = [() => highlight];
const components: Components = {
  pre: function CodeBlock({ node, children }) {
    const block = useRef<HTMLPreElement>(null);
    const code = node?.children[0];
    const classes = code?.type === 'element' && code.properties.className;
    const language =
      Array.isArray(classes) && classes.find((name) => String(name).startsWith('language-'));
    return (
      <div className="code-block">
        <div className="row turn-actions">
          <span>{language ? String(language).slice(9) : '代码'}</span>
          <CopyButton
            label="复制代码"
            text={() => block.current?.textContent.replace(/\n$/, '') ?? ''}
          />
        </div>
        <pre ref={block}>{children}</pre>
      </div>
    );
  },
  h1: bodyHeading,
  h2: bodyHeading,
  h3: bodyHeading,
  h4: bodyHeading,
  h5: bodyHeading,
  h6: bodyHeading,
};

function searchLabel({ search, status }: Turn) {
  switch (search?.status) {
    case 'completed':
      return '已联网搜索';
    case 'failed':
      return '联网搜索失败';
    case 'searching':
      return status === 'streaming' ? '正在联网搜索…' : '搜索未完成';
    case 'enabled':
      if (status === 'streaming') return '已允许联网搜索';
      return status === 'complete' ? '本次未调用搜索' : '搜索状态未知';
  }
}

export const Reply = memo(function Reply({ turn }: { turn: Turn }) {
  const { search, answer } = turn;
  const [copied, setCopied] = useState('');
  return (
    <>
      {search && (
        <small className="row web-status">
          <Globe />
          {searchLabel(turn)}
        </small>
      )}
      <div className="reply">
        <Markdown
          allowedElements={elements}
          unwrapDisallowed
          skipHtml
          components={components}
          rehypePlugins={turn.status === 'streaming' ? [] : plugins}
        >
          {answer}
        </Markdown>
      </div>
      {search && search.sources.length > 0 && (
        <details className="sources">
          <summary>查看来源 · {search.sources.length}</summary>
          {search.sources.map(({ url, title }) => (
            <div className="row" key={url}>
              <span>
                {title}
                <small>{url}</small>
              </span>
              <button
                type="button"
                className="quiet"
                aria-label="复制来源链接"
                title="复制来源链接"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopied(url);
                  } catch {
                    setCopied('failed');
                  }
                }}
              >
                {copied === url ? <Check /> : <Copy />}
              </button>
            </div>
          ))}
          {copied === 'failed' && <small>复制失败，请选中链接手动复制。</small>}
        </details>
      )}
    </>
  );
});
