import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const configDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    root: configDir,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(configDir, 'dist');
          const srcAssets = path.resolve(configDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Generate sw-precache-manifest.json listing approved static JS/CSS/icon shell assets
          // (strictly excluding sourcemaps or large demo media) so the PWA Service Worker
          // precaches all lazy-loaded navigation chunks for genuine offline startup & reload.
          if (fs.existsSync(distDir)) {
            const assetsDir = path.resolve(distDir, 'assets');
            const precacheList: string[] = [
              '/',
              '/index.html',
              '/offline-fallback.html',
              '/manifest.webmanifest',
              '/icons/icon-192.svg',
              '/icons/icon-512.svg',
            ];
            if (fs.existsSync(assetsDir)) {
              for (const file of fs.readdirSync(assetsDir)) {
                if (/\.(js|mjs|css)$/i.test(file) && !file.endsWith('.map')) {
                  precacheList.push(`/assets/${file}`);
                }
              }
            }
            fs.writeFileSync(
              path.resolve(distDir, 'sw-precache-manifest.json'),
              JSON.stringify(
                {
                  version: 'v11.4.0',
                  generatedAt: new Date().toISOString(),
                  assetsCount: precacheList.length,
                  assets: precacheList,
                },
                null,
                2
              )
            );
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'zustand',
        'react-router-dom',
        'three',
        'three/addons/controls/OrbitControls.js',
        'three/addons/environments/RoomEnvironment.js',
        '@turf/turf',
        'earcut',
        'motion/react',
        'recharts',
        'maplibre-gl',
        'jspdf',
        'jspdf-autotable',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(configDir, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('maplibre-gl')) return 'vendor-maplibre';
            if (id.includes('recharts') || id.includes('d3-')) return 'vendor-recharts';
            if (id.includes('three') || id.includes('@react-three')) return 'vendor-three';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-pdf';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('@turf')) return 'vendor-turf';
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      headers: {
        'Permissions-Policy': 'geolocation=(self)',
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        '/socket.io': {
          target: 'http://127.0.0.1:5000',
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
