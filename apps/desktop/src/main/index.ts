import { mkdirSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron';
import { rememberLayout } from './layout';
import { registerWorkspace } from './workspace';

if (process.platform === 'win32' && !app.commandLine.getSwitchValue('user-data-dir')) {
  try {
    const local = process.env.LOCALAPPDATA;
    if (!local || !isAbsolute(local)) throw new Error('Invalid LOCALAPPDATA');
    const profile = join(local, 'ALTER');
    mkdirSync(profile, { recursive: true });
    app.setPath('userData', profile);
    app.setPath('sessionData', profile);
  } catch {
    dialog.showErrorBox('无法打开 ALTER 用户数据', '请检查 LOCALAPPDATA 目录及其写入权限。');
    process.exit(1);
  }
}

if (process.platform === 'win32' && app.isPackaged) {
  // Match the Start menu shortcut created by the Windows installer.
  app.setAppUserModelId('app.alter.desktop');
}

function overlay() {
  return {
    height: 52,
    color: '#00000000',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#f1eee6' : '#292922',
  };
}

ipcMain.on('window:theme', (event, theme: unknown) => {
  if (event.senderFrame !== event.sender.mainFrame) return;
  if (theme === 'light' || theme === 'dark' || theme === 'system') nativeTheme.themeSource = theme;
});

async function openWindow() {
  const window = new BrowserWindow({
    width: 960,
    height: 680,
    minWidth: 400,
    minHeight: 360,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? true : overlay(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== 'darwin') {
    const syncColors = () => window.setTitleBarOverlay(overlay());
    nativeTheme.on('updated', syncColors);
    window.once('closed', () => nativeTheme.off('updated', syncColors));
  }
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      message: '有内容尚未确认保存',
      detail: '可以返回窗口查看保存结果。立即离开可能丢失最后的改动。',
      buttons: ['返回窗口', '立即离开'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });
  rememberLayout(window);

  const devServer = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && process.env.NODE_ENV === 'development' && devServer) {
    await window.loadURL(devServer);
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function reportStartupError(error: unknown) {
  console.error('Failed to open ALTER', error instanceof Error ? error.name : 'Unknown error');
  dialog.showErrorBox('无法启动 ALTER', '请检查本地数据目录的访问权限和应用版本。');
  app.exit(1);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const current = BrowserWindow.getAllWindows()[0];
    if (current?.isMinimized()) current.restore();
    current?.focus();
  });
  app
    .whenReady()
    .then(() => {
      registerWorkspace();
      return openWindow();
    })
    .catch(reportStartupError);
} else {
  app.quit();
}
app.on('activate', () => {
  if (app.isReady() && BrowserWindow.getAllWindows().length === 0) {
    openWindow().catch(reportStartupError);
  }
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
