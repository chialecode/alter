import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright-core';
import { expect } from 'vitest';

// Exercise the real key store and IPC with synthetic data. Intercept transport in the test process only.
export async function checkChat(application: ElectronApplication, page: Page, profile: string) {
  const key = 'synthetic-key-for-smoke';
  await application.evaluate((_, expected) => {
    const requests: unknown[] = [];
    Object.assign(globalThis, { requests });
    globalThis.fetch = async (url, options) => {
      if (
        String(url) !== 'https://api.deepseek.com/chat/completions' ||
        options?.redirect !== 'error' ||
        new Headers(options.headers).get('Authorization') !== `Bearer ${expected}`
      )
        throw new Error('Unexpected request');
      requests.push(JSON.parse(String(options.body)));
      if (requests.length === 3) return new Response('sensitive error body', { status: 401 });
      const partial = requests.length === 2;
      const citations =
        requests.length === 1
          ? {
              annotations: [
                'https://example.org/spring',
                'https://example.org/spring',
                'file:///private',
              ].map((url) => ({ type: 'url_citation', url_citation: { url, title: '春季观察' } })),
              server_tool_calls: [
                { calls: [{ type: 'deepseek_web_search', status: 'completed' }] },
              ],
            }
          : {};
      const data = JSON.stringify({
        choices: [
          {
            delta: { ...citations, content: partial ? '未完的回答' : '**你好，春天。**' },
            finish_reason: partial ? null : 'stop',
          },
        ],
      });
      const bytes = new TextEncoder().encode(`: ping\n\ndata: ${data}\r\n\r\ndata: [DONE]\n\n`);
      return new Response(
        new ReadableStream({
          start(controller) {
            if (partial) {
              controller.enqueue(bytes.slice(0, bytes.indexOf(13) + 4));
              options.signal?.addEventListener('abort', () => controller.close());
            } else {
              for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
              controller.close();
            }
          },
        }),
      );
    };
  }, key);
  const requests = () =>
    application.evaluate(() => Reflect.get(globalThis, 'requests') as unknown[]);
  await page.locator('nav').getByText('随手记').click();
  await page.getByLabel('记录内容').fill('私有草稿');
  await page.getByText('草稿已保存').waitFor();
  await page.locator('nav').getByText('对话').click();
  await page.getByText('配置密钥').click();
  await page.locator('#provider-key').fill(key);
  await page.getByText('保存密钥').click();
  await page.getByText('密钥已保存').waitFor();
  await page.getByText('完成', { exact: true }).click();
  await page.getByText('发送', { exact: true }).waitFor();
  await page.getByLabel('联网搜索').click();
  const file = join(profile, 'deepseek.key');
  expect((await readFile(file)).includes(key)).toBe(false);
  const input = page.getByLabel('对话消息');
  await input.fill('春天');
  await input.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true });
  expect(await requests()).toEqual([]);
  await input.press('Control+Enter');
  await page.getByText('你好，春天。', { exact: true }).waitFor();
  await page.getByText('已联网搜索', { exact: true }).waitFor();
  expect(await page.locator('.reply strong').innerText()).toBe('你好，春天。');
  expect(await page.getByLabel('联网搜索').getAttribute('aria-pressed')).toBe('false');
  await input.fill('继续');
  await input.press('Control+Enter');
  await page.getByText('未完的回答', { exact: true }).waitFor();
  await page.getByText('停止生成').click();
  await page.getByText('已停止生成').waitFor();
  await page.getByText('重新发送').click();
  await page.getByText(/密钥无效/).waitFor();
  expect(await page.locator('body').innerText()).not.toContain('sensitive error body');
  await page.getByText('新对话', { exact: true }).click();
  await page.getByText('想聊点什么？').waitFor();
  await page.getByLabel('选择模型').click();
  await page.getByText('DeepSeek V4 Pro').click();
  expect(await page.getByLabel('联网搜索').isDisabled()).toBe(true);
  await input.fill('新问题');
  await input.press('Control+Enter');
  await page.getByText('你好，春天。', { exact: true }).waitFor();
  const first = { role: 'user', content: '春天' };
  const next = [
    first,
    { role: 'assistant', content: '**你好，春天。**' },
    { role: 'user', content: '继续' },
  ];
  expect(await requests()).toEqual(
    [[first], next, next, [{ role: 'user', content: '新问题' }]].map((messages, index) => ({
      model: index === 3 ? 'deepseek-v4-pro' : 'deepseek-flash',
      ...(index === 0 ? { tools: [{ type: 'deepseek_web_search' }] } : {}),
      messages,
      stream: true,
      thinking: { type: 'disabled' },
    })),
  );
  await page.getByLabel('模型设置', { exact: true }).click();
  expect(await page.locator('#provider-key').inputValue()).toBe('');
  await page.getByText('移除密钥').click();
  await page.getByText('密钥已移除').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('配置密钥').waitFor();
  await input.fill('这个问题还没想好');
  await page.getByText(/草稿已保存/).waitFor();
  await page.getByText('新对话', { exact: true }).click();
  await page.getByText('想聊点什么？').waitFor();
  expect(await input.inputValue()).toBe('');
  await input.fill('留在新对话里');
  await page.getByText(/草稿已保存/).waitFor();
  await input.press('Control+Enter');
  await page.locator('.preferences').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.preferences').waitFor({ state: 'hidden' });
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await readFile(join(profile, 'conversations.sqlite'))).includes(key)).toBe(false);
  expect(await requests()).toHaveLength(4);
}
