import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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
      let content = requests.length > 4 ? `回答 ${requests.length}` : '**你好，春天。**';
      if (requests.length === 12) {
        content = [
          '示例',
          '~~~ts',
          'const label = "<tag>";',
          '~~~',
          '~~~unknown-lang',
          '<img src="test">',
          '~~~',
        ].join('\n');
      }
      const data = JSON.stringify({
        choices: [
          {
            delta: { ...citations, content: partial ? '未完的回答' : content },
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
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (text: string) => {
        Object.assign(window, { copiedAnswer: text });
      },
    });
  });
  const copy = page.getByRole('button', { name: '复制回答' });
  await copy.hover();
  expect(await copy.evaluate((button) => getComputedStyle(button, '::after').content)).toContain(
    '复制回答',
  );
  await copy.click();
  await page.getByText('已复制', { exact: true }).waitFor();
  expect(await page.evaluate(() => Reflect.get(window, 'copiedAnswer'))).toBe('**你好，春天。**');
  expect(await page.locator('.reply strong').innerText()).toBe('你好，春天。');
  expect(await page.getByLabel('联网搜索').getAttribute('aria-pressed')).toBe('false');
  await input.fill('继续');
  await input.press('Control+Enter');
  await page.getByText('未完的回答', { exact: true }).waitFor();
  await page.getByText('停止生成').click();
  await page.getByText('已停止生成').waitFor();
  const fork = page.getByRole('button', { name: '分支到新聊天' });
  expect(await fork.count()).toBe(1);
  expect(await copy.count()).toBe(2);
  await page.getByRole('button', { name: '重新发送' }).click();
  await page.getByText(/密钥无效/).waitFor();
  expect(await page.locator('body').innerText()).not.toContain('sensitive error body');
  await page.getByRole('button', { name: '编辑提问' }).last().click();
  await page.getByText('取消编辑').waitFor();
  expect(await page.getByText('已停止生成').isVisible()).toBe(true);
  await page.getByText('取消编辑').click();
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
  const submit = async (text: string, answer: string) => {
    await input.fill(text);
    await input.press('Control+Enter');
    await page.getByText(answer, { exact: true }).waitFor();
  };
  await submit('第二问', '回答 5');
  await submit('第三问', '回答 6');
  const foreignSource = await page.evaluate(async () => {
    const [current, other] = await window.alter.history('');
    if (!current || !other) throw new Error('Missing test conversations');
    const [turn] = (await window.alter.chatView(other.id)).turns;
    if (!turn) throw new Error('Missing test message');
    return { thread: current.id, source: turn.id, id: crypto.randomUUID(), text: '跨会话请求' };
  });
  await expect(
    page.evaluate(
      (question) => window.alter.ask(question, { model: 'deepseek-flash', web: false }),
      foreignSource,
    ),
  ).rejects.toThrow('Workspace operation failed');
  await expect(
    page.evaluate(
      ({ thread, source }) => window.alter.branchFromReply(thread, source),
      foreignSource,
    ),
  ).rejects.toThrow('Workspace operation failed');
  await input.fill('原对话的私有草稿');
  await page.getByText('草稿已保存').waitFor();
  const edit = page.getByRole('button', { name: '编辑提问' });
  await edit.nth(1).click();
  await expect.poll(() => input.inputValue()).toBe('第二问');
  await input.fill('暂时修改');
  await input.press('Escape');
  await expect.poll(() => input.inputValue()).toBe('原对话的私有草稿');
  expect(await requests()).toHaveLength(6);
  await edit.nth(1).click();
  await page.getByText('取消编辑').waitFor();
  await page.getByText('草稿已保存').waitFor();
  const db = new DatabaseSync(join(profile, 'conversations.sqlite'));
  try {
    db.exec(
      "CREATE TRIGGER reject_edit BEFORE INSERT ON edits BEGIN SELECT RAISE(FAIL, 'test'); END",
    );
    await input.fill('保存失败的编辑');
    await page.getByText(/草稿失败/).waitFor();
    await input.press('Control+Enter');
    expect(await page.getByRole('button', { name: '发送', exact: true }).isDisabled()).toBe(true);
    expect(await requests()).toHaveLength(6);
  } finally {
    db.exec('DROP TRIGGER IF EXISTS reject_edit');
    db.close();
  }
  await submit('改写后的第二问', '回答 7');
  expect(await page.locator('.prompt').allTextContents()).toEqual(['新问题', '改写后的第二问']);
  const prefix = [
    { role: 'user', content: '新问题' },
    { role: 'assistant', content: '**你好，春天。**' },
    { role: 'user', content: '改写后的第二问' },
  ];
  expect((await requests()).at(-1)).toMatchObject({ messages: prefix });
  const regenerate = page.getByRole('button', { name: '重新生成' });
  await regenerate.last().click();
  await page.getByText('回答 8', { exact: true }).waitFor();
  expect((await requests()).at(-1)).toMatchObject({ messages: prefix });
  await submit('分支追问', '回答 9');
  expect((await requests()).at(-1)).toMatchObject({
    messages: [
      ...prefix,
      { role: 'assistant', content: '回答 8' },
      { role: 'user', content: '分支追问' },
    ],
  });
  await regenerate.first().click();
  await page.getByText('回答 10', { exact: true }).waitFor();
  expect((await requests()).at(-1)).toMatchObject({ messages: [prefix[0]] });
  const original = page.getByRole('button', { name: '原对话', exact: true });
  for (const expected of ['回答 9', '回答 7', '回答 6']) {
    await original.click();
    await page.getByText(expected, { exact: true }).waitFor();
  }
  expect(await input.inputValue()).toBe('原对话的私有草稿');
  expect(await page.locator('.prompt').allTextContents()).toEqual(['新问题', '第二问', '第三问']);
  await fork.nth(1).click();
  await original.waitFor();
  await expect.poll(() => input.evaluate((field) => field === document.activeElement)).toBe(true);
  expect(await page.locator('.prompt').allTextContents()).toEqual(['新问题', '第二问']);
  expect(await input.inputValue()).toBe('');
  expect(await requests()).toHaveLength(10);
  await input.fill('待发送的分支问题');
  await page.getByText('草稿已保存').waitFor();
  await page.getByText('新对话', { exact: true }).click();
  await page.getByText('想聊点什么？').waitFor();
  await page.getByLabel('对话历史').click();
  await page.locator('.history-item').filter({ hasText: '等待追问' }).click();
  await expect.poll(() => input.inputValue()).toBe('待发送的分支问题');
  await submit('从第二个回答出发', '回答 11');
  expect((await requests()).at(-1)).toMatchObject({
    messages: [
      ...prefix.slice(0, 2),
      { role: 'user', content: '第二问' },
      { role: 'assistant', content: '回答 5' },
      { role: 'user', content: '从第二个回答出发' },
    ],
  });
  await original.click();
  await page.getByText('回答 6', { exact: true }).waitFor();
  expect(await input.inputValue()).toBe('原对话的私有草稿');
  await page.getByText('新对话', { exact: true }).click();
  await page.getByText('想聊点什么？').waitFor();
  await submit('代码示例', '示例');
  await page.locator('pre .hljs-keyword').waitFor();
  expect(await page.locator('pre .hljs-keyword').textContent()).toBe('const');
  expect(await page.locator('pre').last().innerText()).toContain('<img src="test">');
  expect(await page.locator('.reply img').count()).toBe(0);
  await page.getByLabel('复制代码').first().click();
  expect(await page.evaluate(() => Reflect.get(window, 'copiedAnswer'))).toBe(
    'const label = "<tag>";',
  );
  await page.getByLabel('对话历史').click();
  await page.locator('.history-item').filter({ hasText: '回答 6' }).click();
  await page.getByText('回答 6', { exact: true }).waitFor();
  await page.getByLabel('模型设置', { exact: true }).click();
  expect(await page.locator('#provider-key').inputValue()).toBe('');
  await page.getByText('移除密钥').click();
  await page.getByText('密钥已移除').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('配置密钥').waitFor();
  await input.fill('这个问题还没想好');
  await page.getByText(/草稿已保存/).waitFor();
  await edit.first().click();
  await page.getByText('取消编辑').waitFor();
  await input.fill('重启后继续编辑');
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
  expect(await requests()).toHaveLength(12);
}
