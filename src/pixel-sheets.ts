import { ANIMATED_ATLASES } from './animation-frames.ts';

// Single source for the Phaser loader and the subset of public/art that
// ships with the web and portable builds. Page names live in each atlas.
export const pixelAtlases: Record<string, string> = {
  swan: 'swan',
  'animal-idles': 'animal-idles',
  'observer-idles': 'observer-idles',
  'people-walking': 'people-walking',
  ...Object.fromEntries([...ANIMATED_ATLASES, 'animal-eating'].map(key => [key, key + '-animation'])),
};
export const pixelSingles = ['bird-flyers', 'pellet-stock', 'scene-machine-empty'];
export const pixelImages = ['pond', 'machine-empty', 'hand', 'hand-icons'];
