import { test, expect } from '@playwright/test';
import type { PondScene } from '../../src/game.ts';

type ReviewWindow = Window & { walkingReview: PondScene };

test('review shows the adult and child in both directions immediately, including on a phone', async ({ page }, testInfo) => {
  const loaded = new Set<string>();
  page.on('requestfinished', request => loaded.add(new URL(request.url()).pathname));
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    const scene = (event as CustomEvent<PondScene>).detail;
    (window as ReviewWindow).walkingReview = scene;
    scene.scene.pause();
  }));
  await page.goto('/?walkReview=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15_000 });
  const initial = await page.evaluate(() => {
    const scene = (window as ReviewWindow).walkingReview;
    return { elapsed: scene.world.elapsed, people: scene.world.crowd.people.map(person => {
      return { age: person.age, review: person.walkReview, x: person.x, direction: person.direction,
        speed: person.speed, scale: person.scale, yaw: scene.renderer2d.visitorYaw(person) };
    }) };
  });
  expect(initial.elapsed).toBe(0);
  expect(initial.people).toHaveLength(4);
  for (const age of ['adult', 'kid']) {
    const rightward = initial.people.find(person => person.age === age && person.direction === 1)!;
    const leftward = initial.people.find(person => person.age === age && person.direction === -1)!;
    expect(rightward.x).toBeLessThan(600);
    expect(leftward.x).toBeGreaterThan(600);
    expect(rightward.direction).toBe(1);
    expect(leftward.direction).toBe(-1);
    expect(rightward.scale).toBeCloseTo(leftward.scale, 6);
    expect(rightward.speed).toBe(leftward.speed);
    expect(Math.cos(rightward.yaw)).toBeCloseTo(1);
    expect(Math.cos(leftward.yaw)).toBeCloseTo(-1);
    expect(loaded.has(`/art/observer-${age}-0-walking.png`)).toBe(false);
  }
  expect(initial.people.every(person => person.review)).toBe(true);
  expect(loaded.has('/art/people-walking-leftward.json')).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('walking-review-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const scene = (window as ReviewWindow).walkingReview;
    return scene.game.canvas.getBoundingClientRect().width < 600;
  });
  const visibility = await page.evaluate(() => {
    const scene = (window as ReviewWindow).walkingReview;
    const canvas = scene.game.canvas.getBoundingClientRect();
    const viewport = document.querySelector('#pond')!.getBoundingClientRect();
    return scene.world.crowd.people.map(person => {
      const bounds = { left: person.x - 55, right: person.x + 55, bottom: person.y + 8 };
      return { left: canvas.left + bounds.left * canvas.width / 1200 - viewport.left,
        right: viewport.right - canvas.left - bounds.right * canvas.width / 1200,
        bottom: viewport.bottom - canvas.top - bounds.bottom * canvas.height / 800 };
    });
  });
  for (const bounds of visibility) {
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeGreaterThanOrEqual(0);
  }
  await page.screenshot({ path: testInfo.outputPath('walking-review-phone.png'), fullPage: true });
  const playback = await page.evaluate(() => {
    const scene = (window as ReviewWindow).walkingReview;
    const frames = new Map(scene.world.crowd.people.map(person => [person.id, [] as number[]]));
    for (let step = 0; step < 60 * 5; step++) {
      scene.update(step * 1000 / 60, 1000 / 60);
      for (const person of scene.world.crowd.people) {
        const index = Math.floor(person.stride * 8) % 32;
        const sequence = frames.get(person.id)!;
        if (sequence.at(-1) !== index) sequence.push(index);
      }
    }
    const moved = scene.world.crowd.people.map(person => ({ review: person.walkReview, state: person.state,
      poses: new Set(frames.get(person.id)!).size, sequence: frames.get(person.id)! }));
    scene.world.paused = true;
    const before = scene.world.crowd.people.map(person => [person.x, person.stride]);
    scene.update(6000, 100);
    const after = scene.world.crowd.people.map(person => [person.x, person.stride]);
    scene.restart();
    return { moved, before, after, restarted: scene.world.crowd.people.map(person => ({ review: person.walkReview, x: person.x })) };
  });
  for (const person of playback.moved) {
    expect(person.state).toBe('walking');
    expect(person.poses).toBe(32);
    for (let i = 1; i < person.sequence.length; i++) expect(person.sequence[i]).toBe((person.sequence[i - 1] + 1) % 32);
  }
  expect(playback.after).toEqual(playback.before);
  expect(playback.restarted).toEqual(initial.people.map(person => ({ review: person.review, x: person.x })));
  await page.goto('/?walkCompare=1');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await page.evaluate(() => (window as ReviewWindow).walkingReview.world.crowd.people.every(person => person.walkReview))).toBe(true);
});
