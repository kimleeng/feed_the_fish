import { test as base, expect } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';

declare global {
  interface Window {
    inspectedPond: PondScene;
    walkingReview: PondScene;
    pondProbe: {
      paint(): void;
      crop(x: number, y: number, w: number, h: number): ImageData;
      delta(a: ImageData, b: ImageData): { pixels: number; height: number; width: number; strength: number };
      signature(image: ImageData): number;
    };
  }
}

// Probe the final composited canvas in logical pond coordinates. Use on paused
// scenes for frame-accurate comparisons independent of rAF or device scale.
export const test = base.extend<{ renderProbe: void }>({
  renderProbe: [async ({ page }, use) => {
    await page.addInitScript(() => document.addEventListener('pond:ready', event => {
      const scene = (event as CustomEvent<PondScene>).detail;
      const canvas = scene.game.canvas;
      window.pondProbe = {
        paint() {
          scene.update(0, 0);
          scene.game.step(performance.now(), 0);
        },
        crop(x, y, w, h) {
          const scale = canvas.width / 1200;
          return canvas.getContext('2d')!.getImageData(Math.round(x * scale), Math.round(y * scale),
            Math.round(w * scale), Math.round(h * scale));
        },
        delta(a, b) {
          let pixels = 0, strength = 0, top = a.height, bottom = -1, left = a.width, right = -1;
          for (let i = 0; i < a.data.length; i += 4) {
            const diff = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1])
              + Math.abs(a.data[i + 2] - b.data[i + 2]);
            if (diff <= 18) continue;
            const x = i / 4 % a.width, y = Math.floor(i / 4 / a.width);
            top = Math.min(top, y); bottom = Math.max(bottom, y);
            left = Math.min(left, x); right = Math.max(right, x);
            strength += diff; pixels++;
          }
          return { pixels, strength, height: Math.max(0, bottom - top + 1), width: Math.max(0, right - left + 1) };
        },
        signature(image) {
          let value = 0;
          for (const byte of image.data) value = Math.imul(value, 31) + byte | 0;
          return value;
        },
      };
    }));
    await use();
  }, { auto: true }],
});
export { expect };
