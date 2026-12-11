// Packs the built web app (dist/) into dist-tool/sketchnote/ as a self-contained SketchTools module:
// the static site + a manifest listing every file with its sha256. SketchTools can serve the folder
// (or the zip made from it in CI) and embed `entry` in an iframe.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const out = join(root, 'dist-tool', 'sketchnote');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html not found — run `npm run build` first.');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'sketchtool.json'), 'utf8'));

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(dist, out, { recursive: true });
cpSync(join(root, 'assets', 'icon-ios-1024.png'), join(out, 'icon.png'));

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push({ path: relative(out, p).split('\\').join('/'), sha256: createHash('sha256').update(readFileSync(p)).digest('hex'), bytes: statSync(p).size });
  }
})(out);

writeFileSync(join(out, 'sketchtool.json'), JSON.stringify({ ...manifest, version: pkg.version, files }, null, 2) + '\n');
console.log(`Packed ${files.length} files → ${relative(root, out)} (v${pkg.version})`);
