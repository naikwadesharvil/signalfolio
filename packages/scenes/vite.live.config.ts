import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  build: {
    outDir: 'dist-bundle',
    emptyOutDir: false,
    lib: {
      entry: 'src/live-visitor.ts',
      formats: ['es'],
      fileName: () => 'sf-live.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
