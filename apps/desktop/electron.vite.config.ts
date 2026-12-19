import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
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
