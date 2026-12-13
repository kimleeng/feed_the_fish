import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { pixelAtlases, pixelImages, pixelSingles } from './src/pixel-sheets.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, character => entities[character]);
}

export default defineConfig({
  build: { copyPublicDir: false },
  plugins: [{
    name: 'pixel-pond',
    generateBundle() {
      const read = (file: string) => readFileSync(new URL('./public/art/' + file, import.meta.url));
      const files = new Set([...pixelImages, ...pixelSingles].map(name => name + '.png'));
      for (const name of [...Object.values(pixelAtlases), ...pixelSingles]) {
        const file = name + '.json';
        const atlas = JSON.parse(read(file).toString());
        // The classic game walks using people-walking. Keep its separate
        // watch and refill frames, including the employee's sizing reference.
        if (name === 'garden-observers-animation' || name === 'garden-employee-animation') {
          atlas.textures = atlas.textures.filter((page: { frames: { filename: string }[] }) =>
            page.frames.some(({ filename }) => !filename.includes('walk-') || filename === 'walk-0'));
        }
        this.emitFile({ type: 'asset', fileName: 'art/' + file, source: JSON.stringify(atlas) });
        for (const page of atlas.textures ?? []) files.add(page.image);
      }
      for (const file of files) this.emitFile({ type: 'asset', fileName: 'art/' + file, source: read(file) });
    },
  }, {
    name: 'build-identity',
    transformIndexHtml(html) {
      // Dev requests read the current checkout on every reload. Production HTML
      // keeps the identity of the source it was built from, even after git pull.
      const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
      const commit = git('rev-parse', '--verify', 'HEAD');
      const count = git('rev-list', '--count', 'HEAD');
      const status = commit ? git('status', '--porcelain', '--untracked-files=normal') : null;
      const values: Record<string, string> = {
        __APP_VERSION__: `v${version}${count ? '+' + count : ''}`,
        __APP_COMMIT__: commit ?? 'Unavailable',
        __APP_SOURCE_STATE__: status === null ? 'Git information unavailable' : status ? 'Local changes' : 'Committed source',
      };
      return html.replace(/__APP_(?:VERSION|COMMIT|SOURCE_STATE)__/g, token => escapeHtml(values[token]));
    },
  }],
});
