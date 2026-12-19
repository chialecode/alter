/// <reference types="vite/client" />

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright-core';
import { expect, it } from 'vitest';
import { productName, version } from '../package.json';
import { exportHistory, restoreHistory } from './archive';
import { checkChat } from './chat';

const packaged = import.meta.env.MODE === 'packaged';
const target = packaged ? 'Windows package' : 'local build';

it(`opens the ${target} in an isolated Electron profile`, async ({ onTestFinished }) => {
  const profile = await mkdtemp(join(tmpdir(), 'alter-smoke-'));
  onTestFinished(() => rm(profile, { recursive: true, force: true, maxRetries: 3 }));
  await writeFile(join(profile, 'window.json'), '{');

  const executablePath: string = packaged
    ? join(import.meta.dirname, '..', 'dist', 'win-unpacked', `${productName}.exe`)
    : createRequire(import.meta.url)('electron');
  const args = [`--user-data-dir=${profile}`];
  if (!packaged) args.push('.');
  const launch = () =>
    electron.launch({
      executablePath,
      args,
      timeout: 15000,
    });
  let application = await launch();
  onTestFinished(() => application.close());

  const page = await application.firstWindow({ timeout: 5000 });
  await page.getByRole('heading', { name: 'ALTER' }).waitFor({ timeout: 5000 });
  expect(new URL(page.url()).protocol).toBe('file:');
  expect(await page.getByText(`v${version}`, { exact: true }).isVisible()).toBe(true);
  expect(await page.evaluate(() => 'require' in window)).toBe(false);
  expect(await application.evaluate(({ app }) => app.getPath('userData'))).toBe(profile);
  expect(await application.evaluate(({ app }) => app.getPath('sessionData'))).toBe(profile);
  expect(await application.evaluate(({ app }) => app.isPackaged)).toBe(packaged);
  if (packaged) {
    expect(await application.evaluate(({ app }) => app.getName())).toBe(productName);
    expect(await application.evaluate(({ app }) => app.getVersion())).toBe(version);
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.minimize());
    await promisify(execFile)(executablePath, args, { timeout: 5000 });
    await expect
      .poll(() =>
        application.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().map((window) => window.isMinimized()),
        ),
      )
      .toEqual([false]);
  }
  expect(
    await page
      .locator('header')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('app-region')),
  ).toBe('drag');
  expect(
    await page
      .getByLabel('收起侧栏')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('app-region')),
  ).toBe('no-drag');

  const field = page.getByLabel('记录内容');
  const paragraph = '风从湖的另一边吹来，芦苇顺着水流的方向，一丛一丛地弯下了腰。\n';
  const original = `冬天的湖面\n树影落在水面。\n${paragraph.repeat(40)}湖岸逐渐安静下来。\n${paragraph.repeat(40)}`;
  await field.fill(original);
  await page.getByText('草稿已保存').waitFor({ timeout: 3000 });
  await field.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true });
  await field.press('Enter');
  await page.getByText('草稿已保存').waitFor({ timeout: 3000 });
  const directory = join(profile, 'Vault', 'Notes');
  expect(await readdir(directory)).toEqual([]);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  expect(await field.isVisible()).toBe(false);
  await page.getByLabel('外观').selectOption('dark');
  await page.getByLabel('松绿').click();
  await page.getByText('完成', { exact: true }).click();
  await page.keyboard.press('Control+b');
  expect(await page.locator('aside').isVisible()).toBe(false);
  await page.keyboard.press('Control+b');
  const normalBounds = await application.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error('Missing window');
    window.setSize(900, 624);
    return window.getBounds();
  });
  await application.close();

  // Only test the default after checking the build version with an explicit profile.
  if (process.platform === 'win32') {
    const local = await mkdtemp(join(profile, 'local-'));
    application = await electron.launch({
      executablePath,
      args: args.slice(1),
      env: { ...process.env, LOCALAPPDATA: local },
      timeout: 15000,
    });
    const fresh = await application.firstWindow({ timeout: 5000 });
    const root = join(local, 'ALTER');
    expect(await application.evaluate(({ app }) => app.getPath('userData'))).toBe(root);
    expect(await application.evaluate(({ app }) => app.getPath('sessionData'))).toBe(root);
    expect(await fresh.getByLabel('记录内容').inputValue()).toBe('');
    expect(await readdir(join(root, 'Vault', 'Notes'))).toEqual([]);
    await application.close();
  }

  application = await launch();
  const reopened = await application.firstWindow({ timeout: 5000 });
  await reopened.context().setOffline(true);
  reopened.setDefaultTimeout(4000);
  await reopened.getByText('草稿已保存').waitFor();
  const bounds = await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.getBounds(),
  );
  for (const key of ['width', 'height', 'x', 'y'] as const) {
    expect(Math.abs((bounds?.[key] ?? 0) - normalBounds[key])).toBeLessThanOrEqual(1);
  }
  expect(await reopened.getByLabel('记录内容').inputValue()).toBe(`${original}\n`);
  await reopened.getByRole('button', { name: '设置', exact: true }).click();
  expect(await reopened.getByLabel('外观').inputValue()).toBe('dark');
  expect(await application.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark');
  expect(await reopened.getByLabel('松绿').getAttribute('aria-pressed')).toBe('true');
  await reopened.keyboard.press('Escape');
  await reopened.getByLabel('记录内容').press('Control+Enter');
  await reopened.locator('.entry').click();
  await reopened.getByRole('button', { name: '文件信息', exact: true }).click();
  await reopened.getByText('定位文件').waitFor();
  const [name] = await readdir(directory);
  if (!name) throw new Error('Missing published note');
  const path = join(directory, name);
  const text = await readFile(path, 'utf8');
  await reopened.keyboard.press('Escape');
  const article = reopened.locator('article');
  const sentence = '湖岸逐渐安静下来。';
  await article.evaluate((el, sentence) => {
    if (!el.firstChild) throw new Error('Missing note text');
    const start = el.textContent.indexOf(sentence);
    const range = document.createRange();
    range.setStart(el.firstChild, start);
    range.setEnd(el.firstChild, start + sentence.length);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    el.closest('.content')?.scrollBy(0, range.getBoundingClientRect().top - 240);
  }, sentence);
  await reopened.getByLabel('边读边记').click();
  await reopened.getByText('引用选中文字').waitFor();
  const top = await reopened.evaluate(
    () => window.getSelection()?.getRangeAt(0).getBoundingClientRect().top,
  );
  expect(top).toBeGreaterThan(238);
  expect(top).toBeLessThan(242);
  await reopened.getByText('引用选中文字').click();
  const draft = reopened.getByLabel('记录内容');
  const quote = `> ${sentence}\n来源：${name}\n\n`;
  expect(await draft.inputValue()).toBe(quote);
  await reopened.keyboard.press('Control+\\');
  await reopened.getByText('定位文件').waitFor();
  await reopened.getByLabel('边读边记').click();
  expect(await draft.inputValue()).toBe(quote);
  await draft.fill(`${quote}风停了。`);
  await draft.press('Control+Enter');
  await reopened.getByText('记录已保存').waitFor();
  expect(await article.textContent()).toContain(sentence);
  expect(await readFile(path, 'utf8')).toBe(text);
  const published = (await readdir(directory)).filter((file) => file !== name);
  expect(published).toHaveLength(1);
  if (!published[0]) throw new Error('Missing excerpt');
  expect(await readFile(join(directory, published[0]), 'utf8')).toContain(`${quote}风停了。`);
  await reopened.keyboard.press('Escape');
  await writeFile(path, text.replace('水面', '湖面'));
  await reopened.getByText('查看修改').click();
  expect(await reopened.locator('.removed').innerText()).toContain('水面');
  expect(await reopened.locator('.added').innerText()).toContain('湖面');
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.setContentSize(400, 360),
  );
  await reopened.locator('nav').getByText('最近变更').click();
  await reopened.locator('.entry').click();
  await reopened.locator('.added').waitFor();
  if (process.platform === 'win32') {
    const clear = await reopened.locator('.window-tools').evaluate((el) => {
      const overlay = (
        navigator as Navigator & { windowControlsOverlay: { getTitlebarAreaRect(): DOMRect } }
      ).windowControlsOverlay;
      return el.getBoundingClientRect().right <= overlay.getTitlebarAreaRect().right;
    });
    expect(clear).toBe(true);
  }
  expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );

  if (process.platform === 'win32') {
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.maximize());
    await expect
      .poll(() =>
        application.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.isMaximized(),
        ),
      )
      .toBe(true);
  }
  await application.close();
  application = await launch();
  const restored = await application.firstWindow({ timeout: 5000 });
  restored.setDefaultTimeout(4000);
  await restored.getByLabel('记录内容').waitFor();
  await expect.poll(() => restored.getByLabel('记录内容').isEnabled()).toBe(true);
  expect(await restored.getByLabel('记录内容').inputValue()).toBe('');
  await restored.locator('nav').getByText('资料库').click();
  const entries = restored.locator('.entry');
  expect(await entries.count()).toBe(2);
  await entries.locator('strong').filter({ hasText: sentence }).click();
  expect(await restored.locator('article').textContent()).toBe(`${quote}风停了。`);
  await restored.locator('nav').getByText('最近变更').click();
  await restored.locator('.entry').click();
  expect(await restored.locator('.added').innerText()).toContain('树影落在湖面。');
  if (process.platform === 'win32') {
    expect(
      await application.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]?.isMaximized(),
      ),
    ).toBe(true);
    await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      window?.unmaximize();
      window?.setSize(960, 680);
    });
    await checkChat(application, restored, profile);
    await application.close();
    application = await launch();
    const history = await application.firstWindow({ timeout: 5000 });
    history.setDefaultTimeout(4000);
    await history.getByText(/草稿已保存/).waitFor();
    expect(await history.getByLabel('对话消息').inputValue()).toBe('留在新对话里');
    await history.getByLabel('对话历史').click();
    await history.getByLabel('搜索对话').fill('不存在的对话内容');
    await history.getByText('没有找到匹配的对话').waitFor();
    await history.getByLabel('清空搜索').click();
    await history.locator('.history-item').filter({ hasText: '从第二个回答出发' }).click();
    await history.getByText('回答 11', { exact: true }).waitFor();
    expect(await history.locator('.reply').allTextContents()).toEqual([
      '你好，春天。',
      '回答 5',
      '回答 11',
    ]);
    await history.getByLabel('对话历史').click();
    await history.getByLabel('搜索对话').fill('分支追问');
    await history.locator('.history-item').filter({ hasText: '分支追问' }).click();
    await history.getByText('回答 9', { exact: true }).waitFor();
    expect(await history.locator('.reply').allTextContents()).toEqual([
      '你好，春天。',
      '回答 8',
      '回答 9',
    ]);
    await history.getByText('原对话', { exact: true }).click();
    await history.getByText('回答 7', { exact: true }).waitFor();
    await history.getByText('原对话', { exact: true }).click();
    await history.locator('.prompt').filter({ hasText: '新问题' }).waitFor();
    await expect.poll(() => history.getByLabel('对话消息').inputValue()).toBe('重启后继续编辑');
    expect(await history.getByText('回答 6', { exact: true }).isVisible()).toBe(true);
    await history.getByText('取消编辑').click();
    await expect.poll(() => history.getByLabel('对话消息').inputValue()).toBe('这个问题还没想好');
    await history.getByLabel('对话历史').click();
    await history.getByLabel('搜索对话').fill('未完的回答');
    await history.locator('.history-item').filter({ hasText: '未完的回答' }).click();
    await history.getByText('查看来源 · 1').click();
    await history.getByText('春季观察', { exact: false }).first().waitFor();
    await history.getByText('已停止生成').waitFor();
    expect(await history.locator('.reply').allTextContents()).toEqual([
      '你好，春天。',
      '未完的回答',
      '',
    ]);
    const file = join(profile, 'chats.jsonl');
    await exportHistory(application, history, file);
    await history.locator('nav').getByText('随手记').click();
    await history.getByText('草稿已保存').waitFor();
    expect(await history.getByLabel('记录内容').inputValue()).toBe('私有草稿');
    await application.close();
    const empty = await mkdtemp(join(profile, 'alter-restore-'));
    application = await electron.launch({
      executablePath,
      args: [`--user-data-dir=${empty}`, ...args.slice(1)],
      timeout: 15000,
    });
    await restoreHistory(application, empty, file);
  }
}, 30000);
