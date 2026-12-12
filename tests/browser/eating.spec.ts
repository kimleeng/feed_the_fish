import { test, expect } from './render-probe.ts';
import type { Page } from '@playwright/test';
import type Phaser from 'phaser';
import type { PondScene } from '../../src/game.ts';

type PondWindow = Window & { inspectedPond: PondScene };
async function arrive(page: Page) {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    (window as PondWindow).inspectedPond = (event as CustomEvent<PondScene>).detail;
  }));
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
}

test('real meals animate in every direction without changing anchors or feeding twice', async ({ page }, testInfo) => {
  await arrive(page);
  const results = await page.evaluate(() => {
    const scene = (window as PondWindow).inspectedPond;
    scene.scene.pause();
    const world = scene.world;
    const { paint, crop, signature } = window.pondProbe;
    const models = ['koi', 'carp', 'minnow', 'duck', 'gull', 'coot', 'musk-turtle']
      .map(id => world.animals.find(a => a.profile.id === id)!);
    const results: { species: string; heading: number; poses: number; unchanged: boolean }[] = [];
    for (let heading = 0; heading < 8; heading++) {
      world.animals = models.map((a, i) => ({ ...a, idle: null, nextIdleAt: Infinity,
        x: 365 + i % 4 * 150, y: 315 + Math.floor(i / 4) * 145, heading: heading * Math.PI / 4 }));
      world.food = world.animals.map((a, id) => ({ id, throwId: id, x: a.x, y: a.y, origin: { x: a.x, y: a.y },
        target: { x: a.x, y: a.y }, amount: a.profile.bite, age: 0, phase: 'water', launchHeight: 0,
        flightTime: 1, flightDuration: 1, height: 0, releaseAt: 0, arcScale: 1, lucky: false, bonusClaimed: false }));
      world.paused = false;
      world.step(.01);
      world.paused = true;
      world.bites = [];
      const eaten = world.eatenFood;
      const hashes = models.map(() => new Set<number>());
      for (const progress of [0, .1, .25, .4, .55, .7, .85, .96, 1]) {
        for (const a of world.animals) {
          a.chewLeft = a.meal!.duration * (1 - progress);
          a.surfaceLeft = a.surfaceDuration - Math.max(.5, a.meal!.duration * progress);
        }
        paint();
        world.animals.forEach((a, i) => {
          const pose = scene.renderer2d.getPose(a);
          if (pose.x !== a.x || pose.y !== a.y) throw new Error('Moved while eating');
          hashes[i].add(signature(crop(a.x - 55, a.y - 60, 110, 108)));
        });
      }
      world.animals.forEach((a, i) => results.push({ species: a.profile.id, heading, poses: hashes[i].size,
        unchanged: eaten === world.eatenFood }));
    }
    return results;
  });
  expect(results).toHaveLength(56);
  for (const result of results) {
    expect(result.unchanged).toBe(true);
    expect(result.poses, result.species).toBeGreaterThan(2);
  }
  await page.screenshot({ path: testInfo.outputPath('finished-feeding.png'), fullPage: true });
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`feeding is visible at ${viewport.width}px, freezes with the pond, and survives reduced motion`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await arrive(page);
    const prepare = async () => page.evaluate(() => {
      const scene = (window as PondWindow).inspectedPond;
      if (!scene.scene.isPaused()) scene.scene.pause();
      scene.world.paused = false;
      const selected = ['koi', 'carp', 'minnow', 'duck', 'gull', 'coot', 'musk-turtle']
        .map(id => scene.world.animals.find(animal => animal.profile.id === id)!);
      scene.world.animals = selected;
      selected.forEach((animal, index) => Object.assign(animal, { x: 510 + index % 3 * 90, y: 320 + Math.floor(index / 3) * 80,
        heading: Math.PI / 2, chewLeft: 0, meal: null, state: 'roaming' }));
      scene.world.food = selected.map((animal, id) => ({ id: 500 + id, throwId: 500 + id, x: animal.x, y: animal.y,
        origin: { x: animal.x, y: animal.y }, target: { x: animal.x, y: animal.y }, amount: animal.profile.bite,
        age: 0, phase: 'water', launchHeight: 0, flightTime: 1, flightDuration: 1, height: 0, releaseAt: 0, arcScale: 1,
        lucky: false, bonusClaimed: false }));
      scene.update(0, 10);
      scene.world.paused = true;
      selected.forEach(animal => { animal.surfaceLeft = animal.surfaceDuration - .5; animal.chewLeft *= .67; });
      scene.update(1000, 0);
      return selected.map(animal => ({ id: animal.id, meal: animal.meal, left: animal.chewLeft }));
    });
    const initial = await prepare();
    expect(initial.every(animal => animal.meal && animal.left > 0)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`feeding-${viewport.width}.png`), fullPage: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const after = await page.evaluate(() => {
      const scene = (window as PondWindow).inspectedPond;
      for (let i = 0; i < 120; i++) scene.update(i * 50, 50);
      return scene.world.animals.map(animal => ({ id: animal.id, meal: animal.meal, left: animal.chewLeft }));
    });
    expect(after).toEqual(initial);
    await prepare();
    const finished = await page.evaluate(() => {
      const scene = (window as PondWindow).inspectedPond;
      scene.world.paused = false;
      for (let i = 0; i < 140; i++) scene.update(i * 50, 50);
      return scene.world.animals.every(animal => !animal.meal && animal.chewLeft === 0);
    });
    expect(finished).toBe(true);
  });
}

test('feeding carp pitch up with only their lips above reflections in every direction and submerge after eating', async ({ page }, testInfo) => {
  await arrive(page);
  const results = await page.evaluate(async () => {
    const scene = (window as PondWindow).inspectedPond;
    scene.scene.pause(); scene.world.paused = true;
    const water = scene.children.getByName('water-surface') as Phaser.GameObjects.Graphics;
    const layer = scene.children.getByName('fish-layer') as Phaser.GameObjects.Graphics;
    const mouths = scene.children.getByName('fish-mouths') as Phaser.GameObjects.Graphics;
    if (!(layer.depth < water.depth && mouths.depth > water.depth)) throw new Error('Invalid water order');
    const fish = ['koi', 'carp', 'minnow'].map(id => scene.world.animals.find(a => a.profile.id === id)!);
    const sheet = document.createElement('canvas'); sheet.id = 'surface-feeding-review'; sheet.width = 1280; sheet.height = 270;
    const ctx = sheet.getContext('2d')!;
    const { paint, crop, delta } = window.pondProbe;
    const results: ReturnType<typeof delta>[] = [];
    for (let col = 0; col < 8; col++) {
      scene.world.animals = fish.map((a, i) => ({ ...a, x: 420 + i * 180, y: 389, heading: col * Math.PI / 4,
        state: 'chewing', meal: { amount: a.profile.bite, duration: a.profile.chew }, chewLeft: a.profile.chew * .56 }));
      const sample = () => {
        paint();
        return scene.world.animals.map(a => crop(a.x - 40, a.y - 40, 80, 80));
      };
      mouths.setVisible(true);
      const above = sample();
      mouths.setVisible(false);
      const below = sample();
      above.forEach((image, i) => {
        ctx.putImageData(image, col * 160, i * 90);
        ctx.putImageData(below[i], col * 160 + 80, i * 90);
        results.push(delta(image, below[i]));
      });
      for (const a of scene.world.animals) { a.chewLeft = 0; a.meal = null; a.state = 'roaming'; }
      const finished = sample();
      mouths.setVisible(true);
      sample().forEach((image, i) => {
        if (delta(image, finished[i]).pixels) throw new Error('Carp lips still exposed');
      });
    }
    document.body.append(sheet);
    return results;
  });
  expect(results).toHaveLength(24);
  for (const diff of results) {
    expect(diff.pixels).toBeGreaterThan(2);
    expect(diff.height).toBeLessThan(30);
  }
  await page.locator('#surface-feeding-review').screenshot({ path: testInfo.outputPath('surfaced-carp-directions.png') });
});
