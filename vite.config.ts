/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LIB_EXTERNALS: (string | RegExp)[] = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'lucide-react',
  'dompurify',
  'prism-react-renderer',
  '@floating-ui/dom',
  'parse5',
  /^@excalidraw\/excalidraw(\/.*)?$/,
  /^katex(\/.*)?$/,
  /^mermaid(\/.*)?$/,
  /^yjs(\/.*)?$/,
];

const ENTRY_POINTS = {
  index: path.resolve(__dirname, 'src/index.ts'),
  core: path.resolve(__dirname, 'src/core/index.ts'),
  react: path.resolve(__dirname, 'src/react/index.ts'),
  renderer: path.resolve(__dirname, 'src/renderer/index.ts'),
  toc: path.resolve(__dirname, 'src/toc/index.ts'),
  markdown: path.resolve(__dirname, 'src/markdown/index.ts'),
  pdf: path.resolve(__dirname, 'src/pdf/index.ts'),
  media: path.resolve(__dirname, 'src/media/index.ts'),
  excalidraw: path.resolve(__dirname, 'src/excalidraw/index.ts'),
  collab: path.resolve(__dirname, 'src/collab/index.ts'),
  server: path.resolve(__dirname, 'src/server/index.ts'),
};

export default defineConfig(({ mode }) => {
  if (mode === 'lib') {
    return {
      plugins: [
        react(),
        dts({
          insertTypesEntry: true,
          exclude: ['src/test/**', 'test/**', 'e2e/**', 'vite.config.ts'],
        }),
      ],
      build: {
        lib: {
          entry: ENTRY_POINTS,
          formats: ['es', 'cjs'],
          fileName: (format, entryName) => `${entryName}.${format === 'es' ? 'js' : 'cjs'}`,
        },
        rollupOptions: {
          external: LIB_EXTERNALS,
        },
        sourcemap: false,
        minify: 'esbuild',
        target: 'es2022',
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, 'src'),
        },
      },
    };
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: 3001,
      open: false,
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
      testTimeout: 15000,
    },
  };
});
