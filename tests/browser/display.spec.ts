import { test, expect } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';

type PondWindow = Window & { pondScene: PondScene };

test.use({ deviceScaleFactor: 2, hasTouch: true });

test('high density pond keeps its aim and machine aligned through resizing', async ({ page }, info) => {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    (window as PondWindow).pondScene = (event as CustomEvent<PondScene>).detail;
  }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  const canvas = page.locator('#pond canvas');
  for (const [width, height, expectedWidth] of [[1440, 1000, 2400], [390, 844, 1200], [844, 390, 1200], [1440, 1000, 2400]]) {
    await page.setViewportSize({ width, height });
    await expect(canvas).toHaveAttribute('width', String(expectedWidth));
    await expect(canvas).toHaveAttribute('height', String(expectedWidth * 2 / 3));
    const box = (await canvas.boundingBox())!;
    const parent = (await page.locator('#pond').boundingBox())!;
    expect(box.height).toBeCloseTo(parent.height, 0);
    expect(box.width).toBeCloseTo(parent.width, 0);
    const tap = (x: number, y: number) => page.touchscreen.tap(box.x + (width < height ? 1 - y / 800 : x / 1200) * box.width,
      box.y + (width < height ? x / 1200 : y / 800) * box.height);
    await tap(365, 640);
    await expect(page.locator('#machine-dialog')).toBeVisible();
    await page.locator('#machine-watch').click();
    await page.evaluate(() => { (window as PondWindow).pondScene.world.handfuls = 1; });
    await tap(805, 340);
    const targets = await page.evaluate(() => {
      const world = (window as PondWindow).pondScene.world;
      return world.food.filter(f => f.throwId === world.lastThrow?.id).map(f => f.target);
    });
    expect(targets).toHaveLength(4);
    for (const point of targets) expect(Math.hypot(point.x - 805, point.y - 340)).toBeLessThan(56);
  }
  await page.screenshot({ path: info.outputPath('retina.png') });
});
