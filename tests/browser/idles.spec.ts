import { test, expect } from './render-probe.ts';
import type { Page } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';
import { IDLE_HABITS, BIRD_IDLE_STRIPS } from '../../src/idles.ts';
import { OBSERVER_DESIGNS } from '../../src/observer-looks.ts';
import { OBSERVER_SIGNATURES } from '../../src/observer-idles.ts';
import { SPECIES } from '../../src/simulation.ts';

type InspectedWindow = Window & { inspectedPond: PondScene };
async function arrive(page: Page): Promise<void> {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    (window as InspectedWindow).inspectedPond = (event as CustomEvent<PondScene>).detail;
  }));
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#machine-dialog')).toBeHidden();
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause(); scene.world.paused = true;
  });
}

test('all animal idles preserve registration and return to the swimming pose', async ({ page }, testInfo) => {
  await arrive(page);
  const result = await page.evaluate(habits => {
    const scene = (window as InspectedWindow).inspectedPond;
    const { paint, crop, signature } = window.pondProbe;
    const samples = [];
    const originals = scene.world.animals;
    for (const [species, actions] of Object.entries(habits)) {
      const animal: typeof originals[number] = { ...originals.find(a => a.profile.id === species)!, x: 600, y: 389, heading: Math.PI, idle: null };
      scene.world.animals = [animal];
      const snapshot = () => { paint(); return signature(crop(535, 310, 130, 130)); };
      const rest = snapshot();
      for (const habit of actions) {
        const poses = [];
        for (const elapsed of [.5, 1, 1.5, 2.6]) {
          animal.idle = { habit, duration: 3, elapsed, heading: Math.PI };
          poses.push(snapshot());
          if (scene.renderer2d.getPose(animal).x !== 600) throw new Error('Lost registration');
        }
        animal.idle = null;
        samples.push({ habit, restored: rest === snapshot(), poses: new Set(poses).size });
      }
    }
    scene.world.animals = originals;
    paint();
    return samples;
  }, Object.fromEntries(SPECIES.map(s => [s.id, IDLE_HABITS[s.id]])));
  expect(new Set(result.map(s => s.habit)).size).toBe(18);
  for (const sample of result) {
    expect(sample.restored).toBe(true);
    if (BIRD_IDLE_STRIPS.some(h => h === sample.habit)) expect(sample.poses, sample.habit).toBeGreaterThan(1);
  }
  await page.screenshot({ path: testInfo.outputPath('idles-return-to-swimming.png'), fullPage: true });
});

test('each visitor gesture moves the upper body and returns to the original pose', async ({ page }, testInfo) => {
  await arrive(page);
  const results = await page.evaluate(({ designs, signatures }) => {
    const scene = (window as InspectedWindow).inspectedPond;
    const { paint, crop, signature, delta } = window.pondProbe;
    const model = scene.world.crowd.people[0];
    const results: { name: string; movement: number; restored: boolean }[] = [];
    for (const age of ['adult', 'kid'] as const) {
      const people: (typeof model & { name: string })[] = scene.world.crowd.people = designs.filter(d => d.age === age).map((design, i) => ({
        ...model, ...design, id: 100 + i, velocity: 0, x: 100 + i * 195, y: 770, scale: 1,
        state: 'watching' as const, watchRemaining: 30, idle: null,
      }));
      paint();
      const rest = people.map(p => crop(p.x - 70, 555, 140, 230));
      for (const person of people) person.idle = { habit: signatures[person.age][person.look], elapsed: 1.5, duration: 3 };
      paint();
      const active = people.map(p => crop(p.x - 70, 555, 140, 230));
      for (const person of people) person.idle = null;
      paint();
      people.forEach((p, i) => results.push({ name: p.name, movement: delta(rest[i], active[i]).pixels,
        restored: signature(rest[i]) === signature(crop(p.x - 70, 555, 140, 230)) }));
    }
    return results;
  }, { designs: OBSERVER_DESIGNS, signatures: OBSERVER_SIGNATURES });
  expect(results).toHaveLength(12);
  for (const result of results) {
    expect(result.restored).toBe(true);
    expect(result.movement, result.name).toBeGreaterThan(20);
  }
  for (const [size, viewport] of [['desktop', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: testInfo.outputPath(`visitor-idles-${size}.png`), fullPage: true });
  }
});

test('reduced motion keeps original poses while short idle commitments finish normally', async ({ page }) => {
  await arrive(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const result = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const bird = scene.world.animals.find(a => a.profile.id === 'duck')!;
    bird.idle = { habit: 'preen', elapsed: 1, duration: 3, heading: bird.heading }; bird.state = 'idle';
    const person = scene.world.crowd.people[0]; person.state = 'watching'; person.watchRemaining = 10;
    person.idle = { habit: 'adjust-clothes', elapsed: 1, duration: 3 };
    scene.update(0, 100);
    const { paint, crop, signature } = window.pondProbe;
    paint();
    const before = signature(crop(0, 0, 1200, 800));
    bird.idle.elapsed = person.idle.elapsed = 1.5;
    paint();
    const quiet = before === signature(crop(0, 0, 1200, 800));
    bird.idle.elapsed = person.idle.elapsed = 1;
    const frozen = bird.idle.elapsed === 1 && person.idle.elapsed === 1;
    bird.nextIdleAt = person.nextIdleAt = Infinity; scene.world.paused = false;
    for (let i = 0; i < 21; i++) scene.update(i*100, 100);
    return { quiet, frozen, finished: bird.idle === null && person.idle === null };
  });
  expect(result).toEqual({ quiet: true, frozen: true, finished: true });
});
