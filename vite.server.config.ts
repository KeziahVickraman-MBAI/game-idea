import { defineConfig } from 'vite';

/** Bundles the server into plain JavaScript. Packages stay outside; Vercel adds them to the function. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: true,
    outDir: 'dist/server',
    emptyOutDir: true,
    target: 'node24',
    rollupOptions: {
      input: { vercel: 'src/server/vercel.ts', local: 'src/server/local.ts' },
      output: { format: 'es', entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' },
    },
  },
});
