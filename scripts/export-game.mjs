import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The Vite build emits a single module, its stylesheet and painted sheets.
// Keep the normal web build cacheable and embed the same assets for local play.
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const read = path => readFileSync(join(dist, path), 'utf8');
// Keep the full resolution and alpha of every colour plate. Use the same
// pinned image encoder on every platform, independent of the movie tools.
const assets = new Map();
for (const name of readdirSync(join(dist,'assets'))) {
  const path = '/assets/' + name;
  if (name.endsWith('.wav')) {
    assets.set(path,'data:audio/wav;base64,' + readFileSync(join(dist,path)).toString('base64'));
    continue;
  }
  if (!name.endsWith('.png')) continue;
  // Preserve the registered visitor cels losslessly, including the fine lace.
  if (name.startsWith('sunflower-') || name.startsWith('walk-') || name.startsWith('dock-')) {
    assets.set(path,'data:image/png;base64,' + readFileSync(join(dist,path)).toString('base64'));
    continue;
  }
  const data = await sharp(join(dist,path)).webp({quality:94,alphaQuality:100,smartSubsample:true}).toBuffer();
  assets.set(path,'data:image/webp;base64,' + data.toString('base64'));
}

// Inert data blocks keep the large original sprite sheets out of the JS
// parser. Embed the actual PNG bytes from the web game. In particular,
// re-encoding the stock atlas with system WebP codecs isn't portable.
const sheets = readdirSync(join(dist, 'art')).map(name => {
  const file = 'art/' + name;
  const data = name.endsWith('.json') ? read(file)
    : 'data:image/png;base64,' + readFileSync(join(dist,file)).toString('base64');
  return `<script type="application/octet-stream" id="pixel-${name}">${data}</script>`;
});
const html = read('index.html')
  .replace('</body>', () => sheets.join('\n') + '</body>')
  .replace(/<link rel="stylesheet"[^>]+href="(\/assets\/[^"]+\.css)"[^>]*>/g,
    (_, path) => '<style>' + read(path) + '</style>')
  .replace(/<script type="module"[^>]+src="(\/assets\/[^"]+\.js)"[^>]*><\/script>/g, (_, path) => {
    const script = read(path)
      .replace(/\/assets\/[\w.-]+\.(?:png|wav)/g, url => assets.get(url) ?? url)
      .replace(/<\/script/gi, '<\\/script');
    return '<script type="module">' + script + '</script>';
  });

if (html.includes('/assets/') || !html.includes('data:image/') || !html.includes('data:audio/wav') || !html.includes('<style>')) {
  throw new Error('Check asset paths in dist/index.html before exporting.');
}
const output = join(dist, 'Feed-the-Fish.html');
writeFileSync(output, html);
console.log('Offline game written to', output);
const volume = join(dist, 'Feed-the-Fish-3D.html');
const marker = '<body data-assist="off">';
if (!html.includes(marker)) throw new Error('Missing game entry point.');
writeFileSync(volume,html.replace(marker,'<body data-pond="3d" data-assist="off">'));
console.log('3D game written to',volume);
