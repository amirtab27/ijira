import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // A second dev server can keep its own dependency cache with VITE_CACHE_DIR.
  cacheDir: process.env.VITE_CACHE_DIR || undefined,
  plugins: [react()],
  // The rich text editor loads lazily. Without this, the dev server finds its packages mid-session, re-bundles,
  // and the editor ends up with a second copy of React ("Invalid hook call") the first time it opens.
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: {
    include: [
      '@tiptap/core', '@tiptap/react', '@tiptap/starter-kit', '@tiptap/suggestion', '@tiptap/extension-image', '@tiptap/extension-link', '@tiptap/extension-mention',
      '@tiptap/extension-placeholder', '@tiptap/extension-table', '@tiptap/extension-table-cell', '@tiptap/extension-table-header', '@tiptap/extension-table-row',
    ],
  },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:4000' },
  },
});
