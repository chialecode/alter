export const models = {
  'deepseek-flash': 'DeepSeek Flash',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
} as const;
export type Model = keyof typeof models;
export interface SendOptions {
  model: Model;
  web: boolean;
}
export interface SearchResult {
  status: 'enabled' | 'searching' | 'completed' | 'failed';
  sources: { url: string; title: string }[];
}
export interface Thread {
  id: string;
  parent: string | null;
  title: string;
  preview: string;
  updated: number;
  count: number;
}

export interface Question extends Draft {
  thread: string;
  source?: string | undefined;
}

export interface Turn extends Question {
  model: string;
  search: SearchResult | null;
  answer: string;
  status: 'streaming' | 'complete' | 'stopped' | 'failed';
  error: string;
  created: number;
}

export interface ChatView {
  title: string | null;
  draft: Question;
  turns: Turn[];
  origin: { parent: string; source: string } | null;
}

export interface Draft {
  id: string;
  text: string;
}

export interface Note extends Draft {
  embedded: 0 | 1;
  path: string;
  updated: number;
  previous: string | null;
  changed: number | null;
  status: 'available' | 'missing' | 'conflict';
}

export interface Workspace {
  renameChat(thread: string, title: string): Promise<string>;
  exportChats(): Promise<string>;
  restoreChats(): Promise<string>;
  history(query: string): Promise<Thread[]>;
  hasDeepSeekKey(): Promise<boolean>;
  chatView(thread: string | null): Promise<ChatView>;
  branchFromReply(thread: string, source: string): Promise<ChatView>;
  updateQuestion(question: Question): Promise<void>;
  cancelEdit(thread: string): Promise<Question>;
  setDeepSeekKey(key: string | null): Promise<void>;
  ask(question: Question, options: SendOptions): Promise<string>;
  stop(id: string): Promise<void>;
  onTurn(update: (turn: Turn) => void): () => void;
  version: string;
  setTheme(theme: string): void;
  loadDraft(): Promise<Draft>;
  updateDraft(draft: Draft): Promise<void>;
  save(draft: Draft): Promise<void>;
  scan(): Promise<Note[]>;
  reveal(id?: string): Promise<void>;
  onChange(refresh: () => void): () => void;
}
