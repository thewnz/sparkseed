import { defineConfig } from 'vite';
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const copyIndexHtml = {
  name: 'sparkseed-mobile-index-html',
  closeBundle() {
    const outDir = resolve(import.meta.dirname, 'dist-mobile');
    const src = resolve(outDir, 'mobile.html');
    const dst = resolve(outDir, 'index.html');
    if (existsSync(src)) copyFileSync(src, dst);
  },
};

export default defineConfig({
  base: './',
  plugins: [copyIndexHtml],
  esbuild: { jsx: 'automatic' },
  build: {
    outDir: 'dist-mobile',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'mobile.html'),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist')) return 'vendor-pdfjs';
          if (id.includes('mathlive')) return 'vendor-mathlive';
          if (id.includes('katex')) return 'vendor-katex';
          if (id.includes('@tanstack/react-table')) return 'vendor-table';
          if (id.includes('@dnd-kit')) return 'vendor-dnd';
          if (id.includes('react-day-picker') || id.includes('date-fns')) return 'vendor-calendar';
          if (id.includes('embla-carousel')) return 'vendor-carousel';
          if (id.includes('@number-flow') || id.includes('number-flow')) return 'vendor-numberflow';
          if (id.includes('cmdk') || id.includes('sonner') || id.includes('@floating-ui') || id.includes('input-otp') || id.includes('react-dropzone')) {
            return 'vendor-ui';
          }
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: true,
    port: 5178,
    open: '/mobile.html',
  },
  preview: {
    host: true,
    port: 4178,
  },
});
