import { test, expect } from './render-probe.ts';
import type { Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import type { PondScene } from '../../src/game.ts';
import type { PondSimulation, Food } from '../../src/simulation.ts';
type PondWindow = Window & { inspectedPond: PondScene };
async function arrive(page: Page): Promise<void> {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    (window as PondWindow).inspectedPond = (event as CustomEvent<PondScene>).detail;
  }));
  await page.goto('/?pond=painted'); await expect(page.locator('#loading')).toBeHidden();
  await page.evaluate(() => {
    const scene = (window as PondWindow).inspectedPond;
    scene.scene.pause();
    const Simulation = scene.world.constructor as new (seed: number) => PondSimulation;
    scene.world = new Simulation(801);
    // Keep the regular residents in the rendered scene, but isolate the feeding
    // event from competition so this exercises the complete visit deterministically.
    for (const animal of scene.world.animals) if (animal.profile.kind !== 'turtle') animal.chewLeft = 1000;
    scene.update(0, 0);
  });
}
async function advance(page: Page, seconds: number): Promise<void> {
  await page.evaluate(seconds => {
    const scene = (window as PondWindow).inspectedPond;
    for (let time = 0; time < seconds-1e-8; time += .05) scene.update(0, Math.min(.05,seconds-time)*1000);
  }, seconds);
}
async function feed(page: Page, species: string, id: number): Promise<void> {
  await page.evaluate(({ species, id }) => {
    const scene = (window as PondWindow).inspectedPond;
    const animal = scene.world.animals.find(a => a.profile.id === species)!;
    animal.idle = null; animal.nextIdleAt = Infinity;
    const point = { x: animal.x, y: animal.y };
    const food: Food = { ...point, origin: point, target: point, id, throwId: id, amount: species === 'swan' ? 1 : .2,
      age: 0, phase: 'water', flightTime: 1, flightDuration: 1, height: 0, launchHeight: 0,
      releaseAt: 0, arcScale: 1, lucky: false, bonusClaimed: false };
    scene.world.food = [food]; scene.update(0, 50);
  }, { species, id });
}

for (const reduced of [false, true]) test(`the turtle invites a repeatable two-bite swan visit${reduced ? ' with reduced motion' : ''}`, async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await arrive(page);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.animals.some(a => a.profile.id === 'swan'))).toBe(false);
  await feed(page, 'musk-turtle', 100);
  const delay = await page.evaluate(() => {
    const world = (window as PondWindow).inspectedPond.world;
    return world.swan.arrivesAt! - world.elapsed;
  });
  expect(delay).toBeGreaterThanOrEqual(10); expect(delay).toBeLessThanOrEqual(15);
  await advance(page, delay-.1);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.swan.phase)).toBe('waiting');
  await advance(page, .15);
  const flight = await page.evaluate(() => {
    const scene = (window as PondWindow).inspectedPond;
    const swan = scene.world.animals.find(a => a.profile.id === 'swan')!;
    swan.nextIdleAt = Infinity;
    const pose = scene.renderer2d.getPose(swan);
    return { id: swan.id, duration: swan.flight!.duration, airborne: pose.y < swan.y, scale: pose.scale };
  });
  expect(flight.airborne).toBe(true); expect(flight.scale).toBeGreaterThan(0);
  await advance(page, flight.duration*.55);
  if (!reduced) await page.screenshot({ path: testInfo.outputPath('swan-arriving.png'), fullPage: true });
  expect(await page.evaluate(() => {
    const scene = (window as PondWindow).inspectedPond;
    const swan = scene.world.animals.find(a => a.profile.id === 'swan')!;
    const pose = scene.renderer2d.getPose(swan);
    const before = [swan.x,swan.y,swan.altitude,scene.world.elapsed,pose.phase];
    scene.world.paused = true; scene.update(0,100); scene.world.paused = false;
    return JSON.stringify(before) === JSON.stringify([swan.x,swan.y,swan.altitude,scene.world.elapsed,scene.renderer2d.getPose(swan).phase]);
  })).toBe(true);
  await advance(page, flight.duration*.5);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.swan.phase)).toBe('visiting');
  if (!reduced) {
    await page.screenshot({ path: testInfo.outputPath('swan-swimming-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: testInfo.outputPath('swan-swimming-phone.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await feed(page, 'swan', 101);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.swan.meals)).toBe(1);
  await advance(page, 2.7);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.swan.phase)).toBe('visiting');
  await feed(page, 'swan', 102);
  const eating = await page.evaluate(id => {
    const scene = (window as PondWindow).inspectedPond;
    const swan = scene.world.animals.find(a => a.id === id)!;
    return { state: swan.state, count: scene.world.swan.meals, phase: scene.world.swan.phase };
  }, flight.id);
  expect(eating.state).toBe('chewing'); expect(eating.count).toBe(2); expect(eating.phase).toBe('visiting');
  if (!reduced) await page.screenshot({ path: testInfo.outputPath('swan-second-bite.png'), fullPage: true });
  await advance(page, 2.7);
  expect(await page.evaluate(() => (window as PondWindow).inspectedPond.world.swan.phase)).toBe('departing');
  await advance(page, 1.1);
  if (!reduced) await page.screenshot({ path: testInfo.outputPath('swan-departing.png'), fullPage: true });
  await advance(page, 7);
  expect(await page.evaluate(id => {
    const scene = (window as PondWindow).inspectedPond;
    return { phase: scene.world.swan.phase, actor: scene.world.animals.some(a => a.id === id) };
  }, flight.id)).toEqual({ phase: 'away', actor: false });
  await feed(page, 'musk-turtle', 103); await advance(page, 15.1);
  expect(await page.evaluate(id => {
    const scene = (window as PondWindow).inspectedPond;
    const swans = scene.world.animals.filter(a => a.profile.id === 'swan');
    const valid = swans.length === 1 && swans[0].id !== id && scene.world.swan.meals === 0;
    scene.restart(); scene.update(0, 0);
    return valid && scene.world.swan.phase === 'away' && !scene.world.animals.some(a => a.profile.id === 'swan');
  }, flight.id)).toBe(true);
  expect(errors).toEqual([]);
});

test('the swan renders intermediate turns, wing beats and feeding gestures with a stable anchor', async ({ page }, testInfo) => {
  await arrive(page);
  await feed(page, 'musk-turtle', 101);
  const review = await page.evaluate(() => {
    const scene = (window as PondWindow).inspectedPond;
    for (let tick = 0; tick < 320 && scene.world.swan.phase === 'waiting'; tick++) scene.world.step(.05);
    const swan = scene.world.animals.find(a => a.profile.id === 'swan')!;
    const { paint, crop, delta, signature } = window.pondProbe;
    scene.world.paused = true;
    scene.world.animals = [];
    paint();
    // Leave room for the full wingspan, including the upstroke.
    const sample = () => crop(400, 90, 400, 390);
    const background = sample();
    const sheet = document.createElement('canvas');
    sheet.width = 8 * background.width; sheet.height = 3 * background.height;
    const ctx = sheet.getContext('2d')!;
    const results = [];
    for (const [row, state] of (['roaming','flying','chewing'] as const).entries()) {
      const poses = [];
      for (let index = 0; index < 24; index++) {
        const animal = { ...swan, x: 600, y: 389, state, heading: index * Math.PI / 12,
          altitude: state === 'flying' ? 45 : 0,
          flight: state === 'flying' ? { ...swan.flight!, elapsed: .6 + index / 48 } : null,
          meal: state === 'chewing' ? { duration: 2.6, amount: 1 } : null,
          chewLeft: state === 'chewing' ? 2.6 - index / 24 : 0 };
        scene.world.animals = [animal];
        paint();
        const image = sample();
        if (index % 3 === 0) ctx.putImageData(image, index / 3 * image.width, row * image.height);
        const pose = scene.renderer2d.getPose(animal);
        poses.push({ ...delta(background, image), signature: signature(image), x: pose.x, y: pose.y });
      }
      results.push({ state, poses });
    }
    return { results, png: sheet.toDataURL().split(',')[1] };
  });
  for (const row of review.results) {
    expect(new Set(row.poses.map(p => p.signature)).size).toBe(24);
    for (const pose of row.poses) {
      expect(pose.pixels).toBeGreaterThan(600);
      expect(pose.width).toBeGreaterThan(25);
      expect(pose.height).toBeGreaterThan(30);
      expect(pose.x).toBe(600);
      expect(pose.y).toBe(row.poses[0].y);
    }
  }
  await writeFile(testInfo.outputPath('swan-turns.png'), Buffer.from(review.png, 'base64'));
});
