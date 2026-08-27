#!/usr/bin/env node
/**
 * Pre-generate gzip and brotli siblings for the static assets in build/ so a
 * server can serve compressed responses without paying for compression at
 * request time (and at a higher quality than any runtime compressor would).
 */
import { promises as fs } from 'node:fs';
import { cpus } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

const BUILD_DIR = new URL('../build', import.meta.url).pathname;

// Only compressible payloads the browser actually fetches. Source maps are
// deliberately skipped: they are large, rarely downloaded, and would dominate
// build time.
const COMPRESSIBLE = new Set([
  '.js',
  '.mjs',
  '.css',
  '.html',
  '.svg',
  '.json',
  '.txt',
  '.webmanifest',
  '.wasm',
  '.sql',
  '.sqlite',
  '.bin',
]);

const MIN_SIZE = 1024;
// Keep a sibling only when it meaningfully undercuts the original.
const MAX_RATIO = 0.95;

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

async function compressFile(path) {
  const source = await fs.readFile(path);
  if (source.length < MIN_SIZE) return { path, saved: 0 };

  const [gz, br] = await Promise.all([
    gzipAsync(source, { level: constants.Z_BEST_COMPRESSION }),
    brotliAsync(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    }),
  ]);

  let saved = 0;
  if (gz.length < source.length * MAX_RATIO) {
    await fs.writeFile(`${path}.gz`, gz);
    saved = source.length - gz.length;
  }
  if (br.length < source.length * MAX_RATIO) {
    await fs.writeFile(`${path}.br`, br);
    saved = Math.max(saved, source.length - br.length);
  }
  return { path, saved };
}

const files = [];
for await (const path of walk(BUILD_DIR)) {
  const ext = extname(path);
  if (COMPRESSIBLE.has(ext)) files.push(path);
}

const concurrency = Math.max(1, cpus().length - 1);
let totalSaved = 0;
let index = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (index < files.length) {
      const file = files[index++];
      const { saved } = await compressFile(file);
      totalSaved += saved;
    }
  }),
);

console.log(
  `compress-build: wrote gzip+brotli siblings for ${files.length} assets ` +
    `(best-codec savings ${(totalSaved / 1024 / 1024).toFixed(1)} MB)`,
);
