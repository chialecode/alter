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
  version: string;
  setTheme(theme: string): void;
  loadDraft(): Promise<Draft>;
  updateDraft(draft: Draft): Promise<void>;
  save(draft: Draft): Promise<void>;
  scan(): Promise<Note[]>;
  reveal(id?: string): Promise<void>;
  onChange(refresh: () => void): () => void;
}
