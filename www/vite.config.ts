import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { createHash } from 'crypto';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

function shell(): Plugin {
  return {
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      const worker = bundle['sw.js'];

      if (index?.type !== 'asset' || worker?.type !== 'chunk') {
        this.error('missing index or service worker');
      }

      const assets = Object.keys(bundle)
        .filter((name) => name.startsWith('assets/'))
        .toSorted()
        .map((name) => `/${name}`);

      const urls = ['/', '/icon.svg', ...assets];

      const version = createHash('sha256')
        .update(JSON.stringify(urls))
        .update(index.source)
        .digest('hex')
        .slice(0, 16);

      worker.code = worker.code.replace('SHELL_MANIFEST', () =>
        JSON.stringify({ urls, version })
      );
    },
    name: 'shell',
  };
}

export default defineConfig({
  build: {
    rolldownOptions: {
      input: { index: 'index.html', sw: 'src/sw.ts' },
      output: {
        entryFileNames: ({ name }) =>
          name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js',
      },
    },
  },
  optimizeDeps: {
    exclude: ['loro-adaptors', 'loro-crdt', 'loro-websocket'],
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    shell(),
  ],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, './src') },
      { find: /^loro-crdt$/, replacement: 'loro-crdt/web' },
    ],
  },
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080', ws: true },
      '/health': 'http://127.0.0.1:8080',
      '/images': 'http://127.0.0.1:8080',
    },
  },
});
