import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The oldest supported browsers, on phones that get no updates (see src/older-browsers.ts). With
  // the default target the build writes media queries that iPhones before iOS 16.4 ignore.
  build: { target: ['chrome91', 'safari15.4'] },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
});
