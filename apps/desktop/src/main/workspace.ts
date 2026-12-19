import { watch } from 'node:fs';
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { z } from 'zod';
import { models } from '../shared/workspace';
import { Chat } from './chat';
import { chatTitle } from './chat-archive';
import { configured, readKey, saveKey } from './credentials';
import { Vault } from './vault';

const draft = z.object({ id: z.uuid(), text: z.string() });
const question = draft.extend({
  thread: z.uuid(),
  text: z.string().max(100000),
  source: z.uuid().optional(),
});

export function registerWorkspace() {
  const vault = new Vault(app.getPath('userData'));
  let chat: Chat | undefined;
  let closed = false;
  function conversations() {
    chat ??= new Chat(app.getPath('userData'), (turn) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.webContents.isDestroyed()) window.webContents.send('chat:turn', turn);
      }
    });
    return chat;
  }
  // Reads and publication share one queue so a late scan cannot undo a save.
  let tail = Promise.resolve();
  function handle<T>(name: string, run: (value: unknown, window: BrowserWindow) => T | Promise<T>) {
    ipcMain.handle(name, (event, value: unknown) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || event.senderFrame !== event.sender.mainFrame) {
        throw new Error('Invalid sender');
      }
      const task = tail.then(() => run(value, window));
      tail = task.then(
        () => {},
        () => {},
      );
      return task.catch(() => {
        throw new Error('Workspace operation failed');
      });
    });
  }
  handle('chat:view', (value) => conversations().view(z.uuid().nullable().parse(value)));
  handle('chat:rename', (value) => {
    const { thread, title } = z.object({ thread: z.uuid(), title: chatTitle }).parse(value);
    return conversations().rename(thread, title);
  });
  handle('chat:export', (_, window) => conversations().exportChats(window));
  handle('chat:restore', (_, window) => conversations().restoreChats(window));
  handle('chat:branch', (value) => {
    const { thread, source } = z.object({ thread: z.uuid(), source: z.uuid() }).parse(value);
    return conversations().branchFromReply(thread, source);
  });
  handle('chat:history', (value) => conversations().history(z.string().max(200).parse(value)));
  handle('chat:configured', configured);
  handle('chat:draft', (value) => conversations().updateDraft(question.parse(value)));
  handle('chat:cancel-edit', (value) => conversations().cancelEdit(z.uuid().parse(value)));
  handle('chat:key', async (value) => {
    const key = z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[!-~]+$/)
      .nullable()
      .parse(value);
    chat?.stop();
    await saveKey(key);
  });
  handle('chat:ask', async (value) => {
    const { question: prompt, options } = z
      .object({
        question,
        options: z.object({
          model: z.enum(Object.keys(models) as (keyof typeof models)[]),
          web: z.boolean(),
        }),
      })
      .parse(value);
    if (options.web && options.model !== 'deepseek-flash') throw new Error('Unsupported tool');
    if (!prompt.text.trim()) throw new Error('Empty question');
    const key = await readKey();
    if (closed) throw new Error('Workspace closed');
    return conversations().start(prompt, key, options);
  });
  handle('chat:stop', (value) => chat?.stop(z.uuid().parse(value)));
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
    closed = true;
    clearInterval(periodic);
    chat?.close();
    clearTimeout(timer);
    vault.close();
  });
}
