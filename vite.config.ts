import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'three'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'three',
        'three/examples/jsm/utils/BufferGeometryUtils.js',
        'three/examples/jsm/misc/GPUComputationRenderer.js',
        'three/examples/jsm/postprocessing/UnrealBloomPass.js',
        'three/addons/environments/RoomEnvironment.js',
      ],
    },
    server: {
      // AI Studio may disable browser HMR to avoid disruptive reloads while
      // agents edit files. Keep Vite's filesystem watcher enabled so newly
      // created or replaced modules invalidate its module graph correctly.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
