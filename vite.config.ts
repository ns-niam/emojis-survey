import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        survey: resolve(import.meta.dirname, 'index.html'),
        researcher: resolve(import.meta.dirname, 'researcher/index.html'),
      },
    },
  },
});
