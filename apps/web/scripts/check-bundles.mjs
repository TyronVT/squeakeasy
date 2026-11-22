#!/usr/bin/env node
// SPEC §11: Pixi, GSAP (and howler) load only through dynamic imports. After `next build`, check
// that no page's first-load JS (root layout + page chunks) contains them, and print the gzipped
// first-load size per route. Exit 1 on a violation.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = new URL('..', import.meta.url).pathname;
const next = join(root, '.next');
const manifestPath = join(next, 'app-build-manifest.json');
if (!existsSync(manifestPath)) {
  console.error('check-bundles: run `pnpm build` first (no .next/app-build-manifest.json)');
  process.exit(1);
}

/** Libraries that must stay lazy, with a string their minified code always contains. */
const LAZY = [
  ['pixi.js', 'PixiJS'],
  ['gsap', 'GreenSock'],
  ['howler', '_howls'],
  // M8: the chain client loads only in chain mode, and lazily even then.
  ['viem', 'viem.sh'],
  ['@zama-fhe/sdk', 'ZamaSDK'],
];

const pages = JSON.parse(readFileSync(manifestPath, 'utf8')).pages;
const layout = pages['/layout'] ?? [];
const routes = Object.keys(pages).filter((k) => k.endsWith('/page') && !k.startsWith('/dev/') && !k.startsWith('/_'));

let failed = false;
const rows = [];
for (const route of routes) {
  const chunks = [...new Set([...layout, ...pages[route]])].filter((c) => c.endsWith('.js'));
  let gz = 0;
  const found = new Set();
  for (const c of chunks) {
    const src = readFileSync(join(next, c));
    gz += gzipSync(src).length;
    const text = src.toString('utf8');
    for (const [lib, marker] of LAZY) if (text.includes(marker)) found.add(lib);
  }
  const name = route.replace(/\/page$/, '') || '/';
  rows.push([name, (gz / 1024).toFixed(1), found.size ? [...found].join(', ') : 'none']);
  if (found.size) failed = true;
}

console.log('First-load JS per route (gzip, root layout + page chunks):');
for (const [r, kb, libs] of rows) console.log(`  ${r.padEnd(12)} ${kb.padStart(6)} kB   eager pixi/gsap/howler/viem/sdk: ${libs}`);
if (failed) {
  console.error('check-bundles: a page loads Pixi, GSAP, howler, viem or the Zama SDK eagerly (SPEC §11). Import it through next/dynamic.');
  process.exit(1);
}
console.log('check-bundles: ok');
