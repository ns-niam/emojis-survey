import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Two separate pages: the participant survey (/) and the researcher dashboard (/researcher/).
// The survey bundle contains no dashboard code.
export default defineConfig({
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
