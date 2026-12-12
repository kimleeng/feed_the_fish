import type Phaser from 'phaser';
import { pixelAtlases, pixelSingles } from './pixel-sheets.ts';

function embedded(file: string) {
  return document.getElementById('pixel-' + file)?.textContent;
}

function image(file: string) {
  return embedded(file) ?? '/art/' + file;
}

// Keep the original atlas frame metadata, including the hand, feet and
// waterline pins. In the portable HTML, there is no server for Phaser's
// multi-atlas loader to request a second page from.
export function loadPixels(scene: Phaser.Scene) {
  const sheets: { key: string; pages: { image: string }[] }[] = [];
  for (const [key, name] of Object.entries(pixelAtlases)) {
    const file = name + '.json';
    const json = embedded(file);
    if (!json) {
      scene.load.multiatlas(key, '/art/' + file, '/art');
      continue;
    }
    const pages = JSON.parse(json).textures;
    for (const page of pages) scene.load.image(page.image, image(page.image));
    sheets.push({ key, pages });
  }
  scene.load.once('complete', () => {
    for (const { key, pages } of sheets) {
      const images = pages.map(page => scene.textures.get(page.image).getSourceImage() as HTMLImageElement);
      scene.textures.addAtlasJSONArray(key, images, pages);
      for (const page of pages) scene.textures.removeKey(page.image);
    }
  });
  for (const key of pixelSingles) {
    const json = embedded(key + '.json');
    scene.load.atlas(key, image(key + '.png'), json ? JSON.parse(json) : '/art/' + key + '.json');
  }
  scene.load.image('pond-art', image('pond.png'));
}

export function pixelControls() {
  document.body.classList.add('pixel');
  const template = document.getElementById('pixel-machine') as HTMLTemplateElement;
  document.getElementById('vending-stage')!.replaceChildren(template.content);
  for (const img of document.querySelectorAll<HTMLImageElement>('[data-pixel]')) img.src = image(img.dataset.pixel!);
  document.getElementById('hand-icon')!.style.backgroundImage = `url("${image('hand-icons.png')}")`;
}

export function pixelFill(scene: Phaser.Scene, canvas: HTMLCanvasElement, level: number) {
  const frame = scene.textures.getFrame('pellet-stock', 'stock-' + (level || 1))!;
  canvas.width = frame.realWidth;
  canvas.height = frame.realHeight;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = false;
  if (level) context.drawImage(frame.source.image as HTMLImageElement, frame.cutX, frame.cutY,
    frame.cutWidth, frame.cutHeight, frame.x, frame.y, frame.cutWidth, frame.cutHeight);
}
