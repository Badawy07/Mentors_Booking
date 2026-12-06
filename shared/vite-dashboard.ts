import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  publicDir: fileURLToPath(new URL('../frontend/customer/public', import.meta.url)),
  server: {
    proxy: {
      '/api': process.env.API_ORIGIN ?? 'http://127.0.0.1:4000',
      '/socket.io': {target: process.env.API_ORIGIN ?? 'http://127.0.0.1:4000', ws: true},
    },
    fs: {allow: [fileURLToPath(new URL('..', import.meta.url))]},
  },
});
