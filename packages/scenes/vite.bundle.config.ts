import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  build: {
    outDir: 'dist-bundle',
    emptyOutDir: true,
    lib: {
      entry: 'src/hydrate.tsx',
      formats: ['es'],
      fileName: () => 'sf-scene.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
