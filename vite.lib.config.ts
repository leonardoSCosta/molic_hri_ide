import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist-lib',
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, 'src/molic/index.ts'),
      name: 'MolicMermaid',
      formats: ['es'],
      fileName: () => 'molic-mermaid.js',
    },
    rollupOptions: {
      external: ['mermaid', 'd3', '@dagrejs/dagre', 'katex'],
    },
  },
});

