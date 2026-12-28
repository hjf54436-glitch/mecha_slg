import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = new URL('../dist/', import.meta.url);
const assetDir = new URL('../dist/assets/', import.meta.url);
const indexHtml = await readFile(new URL('index.html', distDir), 'utf8');
const cssFiles = (await readdir(assetDir)).filter((name) => name.endsWith('.css'));
const jsFiles = (await readdir(assetDir)).filter((name) => name.endsWith('.js'));
if (!indexHtml.includes('viewport')) throw new Error('Missing viewport meta tag');
if (cssFiles.length === 0 || jsFiles.length === 0) throw new Error('Missing production CSS or JS asset');

const css = (await Promise.all(cssFiles.map((name) => readFile(new URL(name, assetDir), 'utf8')))).join('\n');
if (!/@media\s*\(max-width:/i.test(css)) throw new Error('Responsive breakpoints are missing');
if (!css.includes('.reduce-motion')) throw new Error('Reduced motion CSS is missing');

const assetPath = fileURLToPath(assetDir);
const jsStats = await Promise.all(jsFiles.map(async (name) => ({ name, size: (await stat(join(assetPath, name))).size })));
const deferred3d = jsStats.filter(({ name }) => /^(three(?:\.module)?|OrbitControls)-/i.test(name));
const initialJs = jsStats.filter(({ name }) => !/^(three(?:\.module)?|OrbitControls)-/i.test(name));
const largestJs = initialJs.sort((a, b) => b.size - a.size)[0];
const maxBundleBytes = 650 * 1024;
if (largestJs.size > maxBundleBytes) {
  throw new Error(`Largest JS bundle ${largestJs.name} exceeds ${maxBundleBytes} bytes`);
}
const largestDeferred = deferred3d.sort((a, b) => b.size - a.size)[0];
if (largestDeferred && largestDeferred.size > 900 * 1024) {
  throw new Error(`Deferred 3D bundle ${largestDeferred.name} exceeds 900 kB`);
}
console.log(`Performance check passed. Initial JS is ${largestJs.name} ${(largestJs.size / 1024).toFixed(1)} kB${largestDeferred ? `, deferred 3D is ${largestDeferred.name} ${(largestDeferred.size / 1024).toFixed(1)} kB` : ''}.`);
