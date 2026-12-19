import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: { externalizeDeps: false, license: { fileName: 'licenses.md' } },
  },
  preload: {},
  renderer: {
    build: { license: { fileName: 'licenses.md' } },
    plugins: [
      react(),
      {
        name: 'local-content-policy',
        apply: 'build',
        transformIndexHtml() {
          return [
            {
              tag: 'meta',
              attrs: {
                'http-equiv': 'Content-Security-Policy',
                content: "default-src 'self'; object-src 'none'; base-uri 'none'",
              },
              injectTo: 'head-prepend',
            },
          ];
        },
      },
    ],
    server: { host: '127.0.0.1' },
  },
});
