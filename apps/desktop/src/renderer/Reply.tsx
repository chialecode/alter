import { Check, Copy, Globe } from 'lucide-react';
import { memo, useState } from 'react';
import Markdown from 'react-markdown';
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
const headings = {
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
        <Markdown allowedElements={elements} unwrapDisallowed skipHtml components={headings}>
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
