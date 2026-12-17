import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  build: {
    outDir: 'dist-bundle',
    emptyOutDir: false,
    lib: {
      entry: 'src/cinematic-runtime.ts',
      formats: ['es'],
      fileName: () => 'sf-cinematic.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
