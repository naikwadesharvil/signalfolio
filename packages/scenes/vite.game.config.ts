import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  build: {
    outDir: 'dist-bundle',
    emptyOutDir: false,
    lib: {
      entry: 'src/cinematic-game.ts',
      formats: ['es'],
      fileName: () => 'sf-game.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
