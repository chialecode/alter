import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright-core';
import { expect, it } from 'vitest';
import { version } from '../package.json';

it('opens the local build in an isolated Electron profile', async ({ onTestFinished }) => {
  const profile = await mkdtemp(join(tmpdir(), 'alter-smoke-'));
  onTestFinished(() => rm(profile, { recursive: true, force: true, maxRetries: 3 }));

  // The Electron package exports its executable path when loaded from Node.js.
  const executablePath: string = createRequire(import.meta.url)('electron');
  const launch = () =>
    electron.launch({
      executablePath,
      args: [`--user-data-dir=${profile}`, '.'],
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

  const field = page.getByLabel('记录内容');
  await field.fill('冬天的湖面\n树影落在水面。');
  await page.getByText('草稿已保存').waitFor({ timeout: 3000 });
  await field.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true });
  await field.press('Enter');
  await page.getByText('草稿已保存').waitFor({ timeout: 3000 });
  const directory = join(profile, 'Vault', 'Notes');
  expect(await readdir(directory)).toEqual([]);
  await page.getByLabel('外观').selectOption('dark');
  await page.getByLabel('松绿').click();
  await page.keyboard.press('Control+b');
  expect(await page.locator('aside').isVisible()).toBe(false);
  await page.keyboard.press('Control+b');
  await application.close();

  application = await launch();
  const reopened = await application.firstWindow({ timeout: 5000 });
  reopened.setDefaultTimeout(4000);
  await reopened.getByText('草稿已保存').waitFor();
  expect(await reopened.getByLabel('记录内容').inputValue()).toBe('冬天的湖面\n树影落在水面。\n');
  expect(await reopened.getByLabel('外观').inputValue()).toBe('dark');
  expect(await reopened.getByLabel('松绿').getAttribute('aria-pressed')).toBe('true');
  await reopened.getByLabel('记录内容').press('Control+Enter');
  await reopened.locator('.entry').click();
  await reopened.getByRole('button', { name: '文件信息', exact: true }).click();
  await reopened.getByText('定位文件').waitFor();
  const [name] = await readdir(directory);
  if (!name) throw new Error('Missing published note');
  const path = join(directory, name);
  const text = await readFile(path, 'utf8');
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
  expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
}, 30000);
