import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  esbuild: false,
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    target: ['es2022', 'safari15.4', 'chrome105'],
    modulePreload: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { party: 'src/client/party/main.tsx', daily: 'src/client/daily/main.tsx', site: 'src/client/site.ts', style: 'src/client/style.css' },
      // Fixed names, because the server writes the script tags. Assets are revalidated by ETag.
      output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name]-[hash].js', assetFileNames: 'assets/[name][extname]' },
    },
  },
});
