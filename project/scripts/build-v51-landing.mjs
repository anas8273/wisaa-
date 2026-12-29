// Deterministic Vite 8 production build for the Wisaa v5.1 /wisaa Landing Island.
// Emits fixed-name static assets into cloudflare/published81/wisaa/visual-assets/
// with 0 B impact on dist/public-draft/worker.js and 0 random chunk hashes.
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const root = path.resolve(import.meta.dirname, '..');
const srcDir = path.join(root, 'src/v51-landing');
const visualAssetsDir = path.join(root, 'cloudflare/published81/wisaa/visual-assets');

export async function buildV51Landing() {
  await fs.mkdir(visualAssetsDir, { recursive: true });

  // 1) Build main interactive island (React 19 + Motion LazyMotion + Tailwind v4 scoped CSS)
  //    Zero OGL inside this bundle — OGL is loaded strictly on demand via wisaa-v51-stage-3d.js!
  const islandRes = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [react(), tailwindcss()],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      target: ['chrome111', 'safari16.4', 'firefox128'],
      cssCodeSplit: false,
      minify: true,
      cssMinify: true,
      rollupOptions: {
        input: path.join(srcDir, 'entry.tsx'),
        output: {
          format: 'es',
          codeSplitting: false,
          entryFileNames: 'wisaa-v51-island.js',
          assetFileNames: (assetInfo) =>
            assetInfo.names?.some((n) => n.endsWith('.css'))
              ? 'wisaa-v51-island.css'
              : 'wisaa-v51-[name][extname]',
        },
      },
    },
  });

  const islandOutputs = (Array.isArray(islandRes) ? islandRes : [islandRes]).flatMap(
    (item) => item.output || []
  );
  const islandJs = islandOutputs.find(
    (o) => o.type === 'chunk' && o.fileName === 'wisaa-v51-island.js'
  );
  const islandCss = islandOutputs.find(
    (o) => o.type === 'asset' && o.fileName === 'wisaa-v51-island.css'
  );
  if (!islandJs || !islandCss) {
    throw new Error(
      'Unexpected v5.1 island build outputs: ' +
        islandOutputs.map((o) => `${o.type}:${o.fileName}`).join(', ')
    );
  }

  // 2) Build standalone React-free OGL WebGL2 stage chunk (0 B React overhead!)
  const stageRes = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      target: ['chrome111', 'safari16.4', 'firefox128'],
      minify: true,
      rollupOptions: {
        input: path.join(srcDir, 'stage-3d-entry.ts'),
        preserveEntrySignatures: 'strict',
        output: {
          format: 'es',
          codeSplitting: false,
          entryFileNames: 'wisaa-v51-stage-3d.js',
        },
      },
    },
  });

  const stageOutputs = (Array.isArray(stageRes) ? stageRes : [stageRes]).flatMap(
    (item) => item.output || []
  );
  const stageJs = stageOutputs.find(
    (o) => o.type === 'chunk' && o.fileName === 'wisaa-v51-stage-3d.js'
  );
  if (!stageJs) {
    throw new Error(
      'Unexpected v5.1 stage-3d build outputs: ' +
        stageOutputs.map((o) => `${o.type}:${o.fileName}`).join(', ')
    );
  }

  const reactLicense = await fs.readFile(path.join(root, 'node_modules/react/LICENSE'), 'utf8');
  const islandCode = `/*! Wisaa v5.1 Landing Island (React/Motion/Lucide — MIT)\n${reactLicense.split('\n').slice(0, 4).join('\n')}\n*/\n${islandJs.code}`;
  const cssCode = typeof islandCss.source === 'string' ? islandCss.source : Buffer.from(islandCss.source).toString('utf8');
  const stageCode = `/*! Wisaa v5.1 OGL WebGL2 Stage (MIT) */\n${stageJs.code}`;

  await fs.writeFile(path.join(visualAssetsDir, 'wisaa-v51-island.js'), islandCode, 'utf8');
  await fs.writeFile(path.join(visualAssetsDir, 'wisaa-v51-island.css'), cssCode, 'utf8');
  await fs.writeFile(path.join(visualAssetsDir, 'wisaa-v51-stage-3d.js'), stageCode, 'utf8');

  const stats = [
    ['wisaa-v51-island.js', islandCode],
    ['wisaa-v51-island.css', cssCode],
    ['wisaa-v51-stage-3d.js', stageCode],
  ].map(([name, text]) => {
    const rawBytes = Buffer.byteLength(text, 'utf8');
    const gzipBytes = gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).length;
    return { name, rawBytes, gzipBytes, gzipKB: Number((gzipBytes / 1024).toFixed(2)) };
  });

  console.log(JSON.stringify({ built: true, outDir: visualAssetsDir, files: stats }, null, 2));
  return stats;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildV51Landing();
}
