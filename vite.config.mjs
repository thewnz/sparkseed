import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  esbuild: { jsx: 'automatic' },
  build: {
    rollupOptions: {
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
});
