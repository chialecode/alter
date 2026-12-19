import { mkdtemp, rm } from 'node:fs/promises';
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
  const application = await electron.launch({
    executablePath,
    args: [`--user-data-dir=${profile}`, '.'],
    timeout: 15000,
  });
  onTestFinished(() => application.close());

  const page = await application.firstWindow({ timeout: 5000 });
  await page.getByRole('heading', { name: 'ALTER' }).waitFor({ timeout: 5000 });
  expect(new URL(page.url()).protocol).toBe('file:');
  expect(await page.getByText(`v${version}`, { exact: true }).isVisible()).toBe(true);
  expect(await page.evaluate(() => 'require' in window)).toBe(false);
  expect(await application.evaluate(({ app }) => app.getPath('userData'))).toBe(profile);
}, 30000);
