import http from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Proxies *.localhost subdomain requests (e.g. http://demo.localhost:5173)
 * to the Hono static portfolio server so published HTML never mixes with the SPA.
 */
function subdomainStaticProxyPlugin(): Plugin {
  return {
    name: 'signalfolio-subdomain-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const host = req.headers.host ?? '';
        const hostname = host.split(':')[0]?.toLowerCase() ?? '';
        const isSubdomain =
          hostname.endsWith('.localhost') && hostname.length > '.localhost'.length;
        const reqUrl = req.url ?? '/';

        if (!isSubdomain || reqUrl.startsWith('/api/')) {
          next();
          return;
        }

        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: 3001,
            path: reqUrl,
            method: req.method,
            headers: req.headers,
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
            proxyRes.pipe(res, { end: true });
          },
        );
        proxyReq.on('error', () => {
          res.statusCode = 502;
          res.end('API server unreachable');
        });
        req.pipe(proxyReq, { end: true });
      });
    },
  };
}

export default defineConfig({
  plugins: [subdomainStaticProxyPlugin(), react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    proxy: {
      '/api/': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/s/': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/p/': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/sf-scene/': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/sf-fonts/': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/three') ||
            id.includes('node_modules/@react-three') ||
            id.includes('packages/scenes/src')
          ) {
            return 'scenes-kit';
          }
        },
      },
    },
  },
});
