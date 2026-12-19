import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';

// Use Git's spelling so a link with the wrong case also fails on Windows.
const files = new Set(
  execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean),
);

describe('portable checkout', () => {
  it('resolves local Markdown links to versioned files', () => {
    const broken: string[] = [];
    for (const file of files) {
      if (!file.endsWith('.md')) continue;
      const markdown = readFileSync(file, 'utf8');
      for (const [, href] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
        if (!href || /^(?:https?:|mailto:|#)/i.test(href)) continue;
        const [relativePath] = href.split(/[?#]/);
        if (!relativePath) continue;
        const target = posix.join(posix.dirname(file), decodeURIComponent(relativePath));
        if (posix.isAbsolute(relativePath) || !files.has(target)) broken.push(`${file} → ${href}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('keeps local settings and private storage out of version control', () => {
    const privateFiles = [...files].filter((file) => {
      const name = posix.basename(file);
      return (
        /^(vault|backups|exports)\//i.test(file) ||
        /\.sqlite3?(?:-.*)?$/i.test(name) ||
        (name !== '.env.example' && /^\.env(?:\.|$)/i.test(name))
      );
    });
    expect(privateFiles).toEqual([]);
  });
});
