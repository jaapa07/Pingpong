import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Gera dist/precache.json com todos os arquivos do jogo: o service worker baixa tudo já na 1ª visita (offline completo). */
function precacheManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'precache-manifest',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const n of readdirSync(d)) {
          const p = join(d, n);
          if (statSync(p).isDirectory()) walk(p);
          else if (!/\.(md|map)$/.test(n) && n !== 'sw.js' && n !== 'precache.json') files.push('./' + relative(outDir, p).split('\\').join('/'));
        }
      };
      walk(outDir);
      writeFileSync(join(outDir, 'precache.json'), JSON.stringify({ version: Date.now(), files }));
    },
  };
}

export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // three.js num arquivo separado: muda pouco entre versões, então fica no cache do navegador
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
  plugins: [precacheManifest()],
  test: { environment: 'node' },
} as any);
