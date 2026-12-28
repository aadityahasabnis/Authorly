import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcStyles = resolve(root, 'src/styles');
const distStyles = resolve(root, 'dist/styles');
mkdirSync(distStyles, { recursive: true });

function inlineImports(filePath, seen = new Set()) {
  const full = resolve(filePath);
  if (seen.has(full)) return '';
  seen.add(full);
  const content = readFileSync(full, 'utf8');
  return content.replace(/@import\s+['"]\.\/([^'"]+)['"]\s*;/g, (_, rel) => {
    return inlineImports(resolve(dirname(full), rel), seen);
  });
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

const targets = [
  'tokens.css',
  'prose.css',
  'editor.css',
  'renderer.css',
  'toc.css',
  'print.css',
  'authorly.css',
];

for (const name of targets) {
  const raw = inlineImports(resolve(srcStyles, name));
  writeFileSync(resolve(distStyles, name), minifyCss(raw), 'utf8');
}
console.log(`Built ${targets.length} minified stylesheets in dist/styles/`);
