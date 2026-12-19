import { ChevronLeft, PanelLeft, X } from 'lucide-react';
import type { ReactNode } from 'react';

interface WorkspaceProps {
  folded: boolean;
  toggleSidebar: () => void;
  sidebar: ReactNode;
  section: string;
  back: (() => void) | undefined;
  title: string;
  tools: ReactNode;
  notice: ReactNode;
  panel: { title: string; content: ReactNode; close: () => void } | null;
  children: ReactNode;
}

export function Workspace({
  folded,
  toggleSidebar,
  sidebar,
  section,
  back,
  title,
  tools,
  notice,
  panel,
  children,
}: WorkspaceProps) {
  const toggleLabel = folded ? '展开侧栏' : '收起侧栏';
  return (
    <div className={folded ? 'shell folded' : 'shell'}>
      <header className="titlebar">
        <h1>
          <span className="mark" />
          ALTER
        </h1>
        <div className="title-area">
          <button
            type="button"
            className="icon toggle-sidebar"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={toggleSidebar}
          >
            <PanelLeft />
          </button>
          {back && (
            <button type="button" className="crumb" aria-label={section} onClick={back}>
              <ChevronLeft />
              <span>{section}</span>
            </button>
          )}
          <span className="page-title" title={title}>
            {title}
          </span>
          <div className="window-tools">{tools}</div>
        </div>
      </header>
      <aside>{sidebar}</aside>
      <main>
        {notice}
        <div className="work-area">
          {children}
          {panel && (
            <section className="inspector" aria-label={panel.title}>
              <div className="row">
                <h3>{panel.title}</h3>
                <button
                  type="button"
                  className="icon"
                  aria-label={`关闭${panel.title}`}
                  onClick={panel.close}
                >
                  <X />
                </button>
              </div>
              {panel.content}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
