import { contextBridge, ipcRenderer } from 'electron';
import { version } from '../../package.json';

contextBridge.exposeInMainWorld('alter', {
  version,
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
