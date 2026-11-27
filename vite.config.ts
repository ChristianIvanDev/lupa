/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Publicado en GitHub Pages bajo /lupa/
  base: process.env.GITHUB_PAGES ? '/lupa/' : '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      // El editor es lo más pesado y cambia poco: va en su propio archivo para la caché del navegador.
      output: { manualChunks: { editor: ['codemirror', '@codemirror/legacy-modes/mode/lua', '@codemirror/lint'] } },
    },
  },
  test: { environment: 'node' },
});
