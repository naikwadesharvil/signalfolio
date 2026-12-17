import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  base: './',
  build: {
    outDir: 'dist-bundle/worlds',
    emptyOutDir: true,
    lib: {
      entry: 'src/worlds/hydrate-worlds.tsx',
      formats: ['es'],
      fileName: () => 'sf-worlds.js',
    },
    rollupOptions: {
      output: {
        chunkFileNames: '[name]-[hash].js',
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules/@react-three')) {
            return 'world-three-kit';
          }
          if (id.includes('node_modules')) {
            return 'world-vendor';
          }
        },
      },
    },
  },
});
