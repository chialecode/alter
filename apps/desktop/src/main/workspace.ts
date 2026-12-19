import { watch } from 'node:fs';
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { z } from 'zod';
import { Vault } from './vault';

const draft = z.object({ id: z.uuid(), text: z.string() });

export function registerWorkspace() {
  const vault = new Vault(app.getPath('userData'));
  // Reads and publication share one queue so a late scan cannot undo a save.
  let tail = Promise.resolve();
  function handle<T>(name: string, run: (value: unknown) => T | Promise<T>) {
    ipcMain.handle(name, (event, value: unknown) => {
      if (
        !BrowserWindow.fromWebContents(event.sender) ||
        event.senderFrame !== event.sender.mainFrame
      ) {
        throw new Error('Invalid sender');
      }
      const task = tail.then(() => run(value));
      tail = task.then(
        () => {},
        () => {},
      );
      return task.catch(() => {
        throw new Error('Workspace operation failed');
      });
    });
  }
  handle('draft:read', () => vault.loadDraft());
  handle('draft:write', (value) => vault.updateDraft(draft.parse(value)));
  handle('notes:save', (value) => {
    const note = draft.parse(value);
    if (!note.text.trim()) throw new Error('Empty note');
    return vault.save(note);
  });
  handle('notes:scan', () => vault.scan());
  handle('notes:reveal', async (value) => {
    const path = vault.revealPath(z.uuid().optional().parse(value));
    if (value) shell.showItemInFolder(path);
    else if (await shell.openPath(path)) throw new Error('Cannot open notes');
  });

  function refresh() {
    for (const window of BrowserWindow.getAllWindows()) window.webContents.send('notes:changed');
  }
  let timer: NodeJS.Timeout;
  try {
    const watcher = watch(vault.directory, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 400);
    });
    watcher.on('error', () => {
      watcher.close();
      refresh();
    });
    app.once('will-quit', () => watcher.close());
  } catch {
    // The periodic scan also covers missing folders and unsupported watchers.
  }
  const periodic = setInterval(refresh, 60000);
  app.once('will-quit', () => {
    clearInterval(periodic);
    clearTimeout(timer);
    vault.close();
  });
}
