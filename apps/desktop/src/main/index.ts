import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';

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
  window.once('ready-to-show', () => window.show());

  const devServer = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && process.env.NODE_ENV === 'development' && devServer) {
    await window.loadURL(devServer);
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function reportStartupError(error: unknown) {
  console.error('Failed to open ALTER', error);
  app.exit(1);
}

app.whenReady().then(openWindow).catch(reportStartupError);
app.on('activate', () => {
  if (app.isReady() && BrowserWindow.getAllWindows().length === 0) {
    openWindow().catch(reportStartupError);
  }
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
