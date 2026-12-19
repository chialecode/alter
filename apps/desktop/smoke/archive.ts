import { createHash, randomUUID } from 'node:crypto';
import { readFile, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ElectronApplication, Page } from 'playwright-core';
import { expect } from 'vitest';

export async function exportHistory(app: ElectronApplication, page: Page, file: string) {
  const edit = page.getByRole('button', { name: '编辑对话标题' });
  const input = page.getByRole('textbox', { name: '编辑对话标题' });
  await edit.click();
  await input.fill('  ');
  expect(await page.getByText('保存标题').isDisabled()).toBe(true);
  await input.fill('春天的记录');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  expect(await input.isVisible()).toBe(true);
  await input.press('Enter');
  await page.locator('.chat-name').getByText('春天的记录').waitFor();
  await page.getByLabel('对话历史').click();
  await page.getByLabel('搜索对话').fill('春天的记录');
  await page.locator('.history-item').filter({ hasText: '春天的记录' }).waitFor();
  await edit.click();
  await input.fill('取消修改');
  await input.press('Escape');
  await page.getByLabel('搜索对话').waitFor();
  await edit.click();
  await input.fill('春天的记录 · 观察');
  await page.getByText('保存标题').click();
  await page.locator('.history-item').filter({ hasText: '春天的记录 · 观察' }).waitFor();
  await page.getByText('返回对话').click();
  await page.locator('.chat-name').getByText('春天的记录 · 观察').waitFor();
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, file);
  await page.getByLabel('模型设置', { exact: true }).click();
  await page.getByText('导出全部对话', { exact: true }).click();
  await page.getByText(/已导出/).waitFor();
  const data = await readFile(file, 'utf8');
  expect(data).toContain('春天的记录 · 观察');
  expect(data).not.toMatch(/synthetic-key|私有草稿|这个问题还没想好|留在新对话里|重启后继续编辑/);
  await page.getByText('导出全部对话', { exact: true }).click();
  await page.getByText(/文件名已占用/).waitFor();
  expect(await readFile(file, 'utf8')).toBe(data);
  await page.keyboard.press('Escape');
}

export async function restoreHistory(app: ElectronApplication, profile: string, file: string) {
  const page = await app.firstWindow({ timeout: 5000 });
  page.setDefaultTimeout(4000);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
    globalThis.fetch = async (_, options) => {
      Object.assign(globalThis, { sent: JSON.parse(String(options?.body)) });
      return new Response(
        'data: {"choices":[{"delta":{"content":"恢复后回答"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      );
    };
  }, file);
  const backup = await readFile(file, 'utf8');
  const history = () => page.evaluate(() => window.alter.history(''));
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const restore = page.getByRole('button', { name: '恢复对话' });
  await truncate(file, 64 * 1024 * 1024 + 1);
  await restore.click();
  await page.getByText(/最大支持/).waitFor();
  const lines = backup.trimEnd().split('\n');
  const header = JSON.parse(lines.shift() ?? '');
  const branch = lines.findIndex((line) => JSON.parse(line).origin);
  const item = JSON.parse(lines[branch] ?? '');
  item.origin.parent = item.id;
  lines[branch] = JSON.stringify(item);
  const body = `${lines.join('\n')}\n`;
  header.sha256 = createHash('sha256').update(body).digest('hex');
  await writeFile(file, `${JSON.stringify(header)}\n${body}`);
  expect(await page.evaluate(() => window.alter.restoreChats())).toContain('备份无效');
  await writeFile(file, backup.slice(0, -10));
  await restore.click();
  await page.getByText(/备份无效/).waitFor();
  expect(await history()).toHaveLength(0);
  await writeFile(file, backup);
  expect(await page.evaluate(() => window.alter.restoreChats())).toBe('');
  expect(await history()).toHaveLength(0);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
  });
  const db = new DatabaseSync(join(profile, 'conversations.sqlite'));
  try {
    const first = lines.flatMap((line) => JSON.parse(line).turns)[0];
    db.prepare('INSERT INTO drafts VALUES (?,?,?)').run(randomUUID(), first.id, '私有草稿');
    expect(await page.evaluate(() => window.alter.restoreChats())).toContain('草稿冲突');
    expect(await history()).toHaveLength(0);
    db.prepare('DELETE FROM drafts WHERE id=?').run(first.id);
    db.exec(
      "CREATE TRIGGER interrupt BEFORE INSERT ON turns WHEN (SELECT count(*) FROM turns) = 2 BEGIN SELECT RAISE(FAIL,'test'); END",
    );
    await restore.click();
    await page.getByText(/恢复失败/).waitFor();
    expect(await history()).toHaveLength(0);
  } finally {
    db.exec('DROP TRIGGER IF EXISTS interrupt');
    db.close();
  }
  await restore.click();
  await page.getByText(/已恢复/).waitFor();
  const chats = await history();
  expect(chats).toHaveLength(backup.trim().split('\n').length - 1);
  await restore.click();
  await page.getByText(/已全部存在/).waitFor();
  expect(await history()).toEqual(chats);
  expect(await app.evaluate(() => Reflect.get(globalThis, 'sent'))).toBeUndefined();
  await page.locator('#provider-key').fill('synthetic-key-restored');
  await page.getByText('保存密钥').click();
  await page.getByText('密钥已保存').waitFor();
  await page.getByText('完成', { exact: true }).click();
  await page.locator('nav').getByText('对话').click();
  await page.getByLabel('对话历史').click();
  await page.locator('.history-item').filter({ hasText: '春天的记录 · 观察' }).click();
  await page.getByText('已停止生成').waitFor();
  await page.getByText('查看来源 · 1').click();
  await page.getByText('春季观察').first().waitFor();
  await page.getByLabel('对话历史').click();
  await page.locator('.history-item').filter({ hasText: '从第二个回答出发' }).click();
  await page.getByText('回答 11', { exact: true }).waitFor();
  const input = page.getByLabel('对话消息');
  expect(await input.inputValue()).toBe('');
  await input.fill('继续之前的话题');
  await input.press('Control+Enter');
  await page.getByText('恢复后回答', { exact: true }).waitFor();
  expect(
    await app.evaluate(() =>
      Reflect.get(globalThis, 'sent').messages.map((item: { content: string }) => item.content),
    ),
  ).toEqual([
    '新问题',
    '**你好，春天。**',
    '第二问',
    '回答 5',
    '从第二个回答出发',
    '回答 11',
    '继续之前的话题',
  ]);
  expect(await page.evaluate(() => window.alter.restoreChats())).toContain('已全部存在');
}
