import type Phaser from 'phaser';
import { pixelAtlases, pixelSingles } from './pixel-sheets.ts';

function embedded(file: string) {
  return document.getElementById('pixel-' + file)?.textContent;
}

function image(file: string) {
  return embedded(file) ?? '/art/' + file;
}

// Online, let Phaser request the original atlas files as usual.
export function loadPixels(scene: Phaser.Scene) {
  for (const [key, name] of Object.entries(pixelAtlases)) scene.load.multiatlas(key, '/art/' + name + '.json', '/art');
  for (const key of pixelSingles) scene.load.atlas(key, image(key + '.png'), '/art/' + key + '.json');
  scene.load.image('pond-art', image('pond.png'));
}

export type InstallPixels = (textures: Phaser.Textures.TextureManager) => void;

// In a standalone file the original atlas pages can exceed the browser's
// URL limit. Decode from short-lived Blob URLs and register the entire set
// together so the scene cannot start with a missing pond or pellet frame.
async function decode(file: string) {
  const block = document.getElementById('pixel-' + file)!;
  const data = block.textContent!;
  const binary = atob(data.slice(data.indexOf(',')+1));
  const bytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes],{type:data.slice(5,data.indexOf(';'))}));
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img;
  } catch (cause) {
    throw new Error('Could not decode ' + file, { cause });
  } finally {
    URL.revokeObjectURL(url);
    block.remove();
  }
}

export async function portablePixels(): Promise<InstallPixels> {
  const atlas = (name: string) => JSON.parse(embedded(name + '.json')!);
  const multis = Object.entries(pixelAtlases).map(([key,name]) => ({
    key, pages: atlas(name).textures as { image: string }[],
  }));
  const files = ['pond.png', ...pixelSingles.map(name => name + '.png'),
    ...multis.flatMap(sheet => sheet.pages.map(page => page.image))];
  const images = new Map<string,HTMLImageElement>();
  // Bound simultaneous image decodes on phones.
  for (let i=0;i<files.length;i+=6) {
    await Promise.all(files.slice(i,i+6).map(async file => images.set(file,await decode(file))));
  }
  return textures => {
    textures.addImage('pond-art', images.get('pond.png')!);
    for (const key of pixelSingles) textures.addAtlas(key, images.get(key+'.png')!, atlas(key));
    for (const {key,pages} of multis) {
      textures.addAtlasJSONArray(key,pages.map(page=>images.get(page.image)!),pages);
    }
    images.clear();
  };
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
