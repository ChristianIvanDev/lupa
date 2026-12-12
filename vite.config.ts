/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Política de seguridad del contenido. GitHub Pages no deja poner cabeceras, así que va como
 * <meta>. Solo en la versión publicada: en desarrollo, Vite y React inyectan scripts en línea.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const politica = (): Plugin => ({
  name: 'politica-de-contenido',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
});

export default defineConfig({
  // Publicado en GitHub Pages bajo /lupa/
  base: process.env.GITHUB_PAGES ? '/lupa/' : '/',
  plugins: [politica(), react()],
  build: {
    rolldownOptions: {
      // El editor es lo más pesado y cambia poco: va en su propio archivo para la caché del navegador.
      output: { codeSplitting: { groups: [{ name: 'editor', test: /node_modules[\\/](codemirror|@codemirror|@lezer)[\\/]/ }] } },
    },
  },
  test: { environment: 'node' },
});
