/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import path from 'path';
import { fileURLToPath } from 'url';
import { copyFileSync, existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LIB_EXTERNALS: (string | RegExp)[] = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'lucide-react',
  'dompurify',
  'prism-react-renderer',
  /^@excalidraw\/excalidraw(\/.*)?$/,
];

export default defineConfig(({ mode }) => {
  if (mode === 'lib') {
    return {
      plugins: [
        react(),
        dts({
          insertTypesEntry: true,
          rollupTypes: true,
          exclude: ['src/test/**', 'test/**', 'vite.config.ts'],
        }),
        {
          name: 'copy-renderer-css',
          closeBundle() {
            const src = path.resolve(__dirname, 'src/styles/renderer.css');
            const dest = path.resolve(__dirname, 'dist/renderer.css');
            if (existsSync(src)) {
              copyFileSync(src, dest);
            }
          },
        },
      ],
      build: {
        lib: {
          entry: path.resolve(__dirname, 'src/index.ts'),
          name: 'Authorly',
          formats: ['es', 'cjs'],
          fileName: (format) => `index.${format === 'es' ? 'esm' : format}.js`,
        },
        rollupOptions: {
          external: LIB_EXTERNALS,
          output: {
            inlineDynamicImports: true,
            globals: {
              react: 'React',
              'react-dom': 'ReactDOM',
            },
            assetFileNames: (assetInfo) => {
              if (assetInfo.name?.endsWith('.css')) return 'authorly.css';
              return assetInfo.name || '';
            },
          },
        },
        cssCodeSplit: false,
        sourcemap: false,
        minify: 'esbuild',
        target: 'es2020',
        cssMinify: true,
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, 'src'),
        },
      },
    };
  }

  if (mode === 'cdn') {
    return {
      define: {
        'process.env.NODE_ENV': JSON.stringify('production'),
      },
      plugins: [react()],
      build: {
        lib: {
          entry: path.resolve(__dirname, 'src/index.ts'),
          name: 'Authorly',
          formats: ['umd'],
          fileName: () => 'authorly.umd.js',
        },
        rollupOptions: {
          external: ['react', 'react-dom', 'lucide-react', /^@excalidraw\/excalidraw(\/.*)?$/],
          output: {
            inlineDynamicImports: true,
            globals: {
              react: 'React',
              'react-dom': 'ReactDOM',
              'lucide-react': 'LucideReact',
            } as Record<string, string>,
            assetFileNames: 'authorly.[ext]',
          },
        },
        cssCodeSplit: false,
        sourcemap: false,
        minify: 'esbuild',
        target: 'es2020',
        cssMinify: true,
        outDir: 'dist/cdn',
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, 'src'),
        },
      },
    };
  }

  // Development & Vitest mode
  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: 3001,
      open: true,
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
