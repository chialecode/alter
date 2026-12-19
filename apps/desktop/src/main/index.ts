import { join } from 'node:path';
import { app, BrowserWindow, dialog } from 'electron';
import { registerWorkspace } from './workspace';

if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), 'ALTER Development'));
}

async function openWindow() {
  const window = new BrowserWindow({
    width: 960,
    height: 680,
    minWidth: 400,
    minHeight: 360,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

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
  window.once('ready-to-show', () => window.show());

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
