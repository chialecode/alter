import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, type BrowserWindow, screen } from 'electron';
import { z } from 'zod';

const layout = z.object({
  bounds: z.object({
    x: z.int32(),
    y: z.int32(),
    width: z.int32().positive(),
    height: z.int32().positive(),
  }),
  maximized: z.boolean(),
});

function layoutPath() {
  return join(app.getPath('userData'), 'window.json');
}

function loadLayout() {
  try {
    const { bounds, maximized } = layout.parse(JSON.parse(readFileSync(layoutPath(), 'utf8')));
    const area = screen.getDisplayMatching(bounds).workArea;
    const width = Math.min(Math.max(bounds.width, 400), area.width);
    const height = Math.min(Math.max(bounds.height, 360), area.height);
    const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
    const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
    return { bounds: { x, y, width, height }, maximized };
  } catch {
    return { bounds: undefined, maximized: false };
  }
}

export function rememberLayout(window: BrowserWindow) {
  const { bounds, maximized } = loadLayout();
  // On fractional DPI Windows rounds the frame outward. Keep the requested bounds
  // across launches until a user move or resize actually changes the frame.
  if (bounds) window.setBounds(bounds);
  const initial = window.getNormalBounds();
  window.once('ready-to-show', () => {
    if (maximized) window.maximize();
    window.show();
  });
  let wasMaximized = maximized;
  window.on('maximize', () => {
    wasMaximized = true;
  });
  window.on('unmaximize', () => {
    wasMaximized = false;
  });
  window.on('close', () => {
    const path = layoutPath();
    const current = window.getNormalBounds();
    const unchanged =
      current.x === initial.x &&
      current.y === initial.y &&
      current.width === initial.width &&
      current.height === initial.height;
    const state = {
      bounds: unchanged && bounds ? bounds : current,
      maximized: window.isMinimized() ? wasMaximized : window.isMaximized(),
    };
    try {
      writeFileSync(`${path}.tmp`, JSON.stringify(state));
      renameSync(`${path}.tmp`, path);
    } catch {
      console.warn('Unable to save window layout');
    }
  });
}
