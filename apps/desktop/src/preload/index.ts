import { contextBridge, ipcRenderer } from 'electron';
import { version } from '../../package.json';
import type { Turn } from '../shared/workspace';

contextBridge.exposeInMainWorld('alter', {
  version,
  renameChat: (thread, title) => ipcRenderer.invoke('chat:rename', { thread, title }),
  exportChats: () => ipcRenderer.invoke('chat:export'),
  restoreChats: () => ipcRenderer.invoke('chat:restore'),
  chatView: (thread) => ipcRenderer.invoke('chat:view', thread),
  branchFromReply: (thread, source) => ipcRenderer.invoke('chat:branch', { thread, source }),
  updateQuestion: (question) => ipcRenderer.invoke('chat:draft', question),
  cancelEdit: (thread) => ipcRenderer.invoke('chat:cancel-edit', thread),
  setDeepSeekKey: (key) => ipcRenderer.invoke('chat:key', key),
  history: (query) => ipcRenderer.invoke('chat:history', query),
  hasDeepSeekKey: () => ipcRenderer.invoke('chat:configured'),
  ask: (question, options) => ipcRenderer.invoke('chat:ask', { question, options }),
  stop: (id) => ipcRenderer.invoke('chat:stop', id),
  onTurn(update) {
    const listener = (_event: Electron.IpcRendererEvent, turn: Turn) => update(turn);
    ipcRenderer.on('chat:turn', listener);
    return () => ipcRenderer.removeListener('chat:turn', listener);
  },
  setTheme: (theme) => ipcRenderer.send('window:theme', theme),
  loadDraft: () => ipcRenderer.invoke('draft:read'),
  updateDraft: (draft) => ipcRenderer.invoke('draft:write', draft),
  save: (draft) => ipcRenderer.invoke('notes:save', draft),
  scan: () => ipcRenderer.invoke('notes:scan'),
  reveal: (id) => ipcRenderer.invoke('notes:reveal', id),
  onChange(refresh) {
    const listener = () => refresh();
    ipcRenderer.on('notes:changed', listener);
    return () => {
      ipcRenderer.removeListener('notes:changed', listener);
    };
  },
} satisfies Window['alter']);
