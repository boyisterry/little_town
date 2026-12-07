import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const output = 'songfeng-town.html';
let html = await readFile(join(dist, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b(?=[^>]*\btype="module")(?=[^>]*\bsrc="\/([^"?#]+)")[^>]*>\s*<\/script>/g)];
const styles = [...html.matchAll(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/([^"?#]+)")[^>]*>/g)];

if (scripts.length !== 1 || !styles.length) {
  throw new Error('Expected a single bundled entry script and bundled styles in dist/index.html.');
}

const references = new Set(['index.html', output, ...[...scripts, ...styles].map(match => match[1])]);
const files = await readdir(dist, { recursive: true, withFileTypes: true });
const additional = files.filter(file => file.isFile())
  .map(file => relative(dist, join(file.parentPath, file.name)).split(sep).join('/'))
  .filter(file => !references.has(file));

if (additional.length) {
  throw new Error(`The offline page would leave these build files behind: ${additional.join(', ')}`);
}

const assets = [
  ...scripts.map(([reference, file]) => ({ reference, file, tag: 'script', attributes: ' type="module"' })),
  ...styles.map(([reference, file]) => ({ reference, file, tag: 'style', attributes: '' })),
];

const contents = await Promise.all(assets.map(asset => readFile(join(dist, asset.file), 'utf8')));
for (const [index, { reference, tag, attributes }] of assets.entries()) {
  const source = contents[index].replace(new RegExp(`</${tag}`, 'gi'), match => `<\\/${match.slice(2)}`);
  html = html.replace(reference, () => `<${tag}${attributes}>\n${source}\n</${tag}>`);
}

await writeFile(join(dist, output), html);
console.log(`Offline preview written to dist/${output}`);
