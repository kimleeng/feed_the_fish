import { test, expect } from './render-probe.ts';
import type { Page } from '@playwright/test';
import type Phaser from 'phaser';
import type { PondScene, PondState } from '../../src/game.ts';
import { POND, type PondSimulation } from '../../src/simulation.ts';
import { MACHINE_POSITION, EMPLOYEE_WORK_POSITION } from '../../src/restocking.ts';
import { THROW_MOTIONS } from '../../src/throws.ts';

type InspectedWindow = Window & { inspectedPond: PondScene };

async function arrive(page: Page, openMachine = true): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('pond:ready', event => {
      (window as InspectedWindow).inspectedPond = (event as CustomEvent<PondScene>).detail;
    });
  });
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#machine-dialog')).toBeHidden();
  if (openMachine) await page.getByRole('button', { name: 'Pellet machine' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('#machine-dialog img')].every(image => image.complete && image.naturalWidth > 0));
}
async function openGuide(page: Page): Promise<void> {
  const assist = page.getByRole('button', { name: 'Assist mode', exact: true });
  if (await assist.getAttribute('aria-pressed') === 'false') await assist.click();
  await page.getByRole('button', { name: 'Field guide', exact: true }).click();
}
async function buy(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Insert 5 kr coin' }).click();
  await expect(page.locator('#machine-dialog')).toBeHidden({ timeout: 10_000 });
}

async function inspectShimmer(page: Page): Promise<{ pixels: number; outsideWater: number; contrastCoverage: number }> {
  return page.evaluate(async bounds => {
    const scene = (window as InspectedWindow).inspectedPond;
    const paused = scene.world.paused;
    scene.world.paused = true;
    const shimmer = scene.children.getByName('water-shimmer') as Phaser.GameObjects.Graphics;
    const canvas = scene.game.canvas;
    const display = canvas.getBoundingClientRect();
    const viewport = canvas.parentElement!.getBoundingClientRect();
    const scaled = document.createElement('canvas');
    scaled.width = Math.round(viewport.width); scaled.height = Math.round(viewport.height);
    const scaledContext = scaled.getContext('2d')!;
    scaledContext.imageSmoothingEnabled = false;
    const snapshot = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      scaledContext.clearRect(0, 0, scaled.width, scaled.height);
      scaledContext.drawImage(canvas, display.left - viewport.left, display.top - viewport.top, display.width, display.height);
      return {
        full: canvas.getContext('2d')!.getImageData(0, 0, 1200, 800).data,
        displayed: scaledContext.getImageData(0, 0, scaled.width, scaled.height).data,
      };
    };
    shimmer.setVisible(true);
    const visible = await snapshot();
    shimmer.setVisible(false);
    const hidden = await snapshot();
    shimmer.setVisible(true);
    scene.world.paused = paused;
    let pixels = 0; let outsideWater = 0;
    for (let index = 0; index < visible.full.length; index += 4) {
      if (Math.abs(visible.full[index] - hidden.full[index]) + Math.abs(visible.full[index + 1] - hidden.full[index + 1]) + Math.abs(visible.full[index + 2] - hidden.full[index + 2]) <= 6) continue;
      pixels++;
      const x = index / 4 % 1200; const y = Math.floor(index / 4 / 1200);
      if (((x - bounds.x) / bounds.rx) ** 2 + ((y - bounds.y) / bounds.ry) ** 2 > 1.01) outsideWater++;
    }
    // Require visible contrast after the actual viewport's scaling and clipping,
    // so a technically present effect cannot disappear into the painted water.
    let contrasting = 0;
    for (let index = 0; index < visible.displayed.length; index += 4) {
      const difference = Math.abs(visible.displayed[index] - hidden.displayed[index])
        + Math.abs(visible.displayed[index + 1] - hidden.displayed[index + 1])
        + Math.abs(visible.displayed[index + 2] - hidden.displayed[index + 2]);
      if (difference > 60) contrasting++;
    }
    return { pixels, outsideWater, contrastCoverage: contrasting / (scaled.width * scaled.height) };
  }, POND);
}

async function gardenMachinePoint(page: Page): Promise<{ x: number; y: number }> {
  const point = { x: MACHINE_POSITION.x, y: MACHINE_POSITION.y - 106 };
  const bounds = (await page.locator('#pond canvas').boundingBox())!;
  if (bounds.height > bounds.width) return { x: bounds.x + (1 - point.y / 800) * bounds.width, y: bounds.y + point.x / 1200 * bounds.height };
  return { x: bounds.x + point.x / 1200 * bounds.width, y: bounds.y + point.y / 800 * bounds.height };
}

test('the pond opens with a compact interface and opt-in Assist mode preserves play and remembers its setting', async ({ page }, testInfo) => {
  await arrive(page, false);
  const assist = page.getByRole('button', { name: 'Assist mode', exact: true });
  await expect(assist).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#pause-button, #resume-button, #paused-overlay, #clock')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(/no hurry|breather/i);
  await page.locator('#pond').press('p');
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.paused)).toBe(false);
  expect(await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const time = scene.world.elapsed;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    scene.update(1000, 100);
    const suspended = scene.world.paused && scene.world.elapsed === time;
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    scene.update(1100, 100);
    return suspended && !scene.world.paused && scene.world.elapsed > time;
  })).toBe(true);
  await page.locator('#pond').press('Space');
  await expect(page.locator('#machine-dialog')).toBeVisible();
  await expect(page.locator('.machine-description')).toBeHidden();
  await expect(page.locator('.machine-offer')).toContainText('5 kr');
  await buy(page);
  await page.getByRole('button', { name: 'Throw pellets' }).click();
  const seed = await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.wind.seed);

  for (const [size, viewport] of [['desktop', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    for (const selector of ['.introduction', '.tips', '.pond-instruction', '#visit-note', '#guide-button', '.share-block', 'footer']) {
      await expect(page.locator(selector)).toBeHidden();
    }
    expect((await page.locator('.hud-food').boundingBox())!.height).toBeLessThan(70);
    expect((await page.locator('.hud-score').boundingBox())!.height).toBeLessThan(70);
    await expect(page.locator('#food-count')).toHaveText('9');
    await expect(page.locator('#machine-dialog')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath(`quiet-pond-${size}.png`), fullPage: true });
    await assist.click();
    await expect(assist).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.tips')).toBeVisible();
    await expect(page.locator('#guide-button')).toBeVisible();
    await expect(page.locator('.pond-instruction')).toBeVisible();
    expect(await page.evaluate(() => {
      const scene = (window as InspectedWindow).inspectedPond;
      return Math.abs(scene.scale.canvasBounds.top - scene.game.canvas.getBoundingClientRect().top - window.scrollY);
    })).toBeLessThan(1);
    await expect(page.locator('#food-count')).toHaveText('9');
    expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.wind.seed)).toBe(seed);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`assist-pond-${size}.png`), fullPage: true });
    await assist.click();
  }
  await assist.focus();
  await page.keyboard.press('Space');
  await expect(assist).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(assist).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#machine-dialog')).toBeHidden();
  await openGuide(page);
  await expect(page.locator('.species-card')).toHaveCount(6);
  expect(await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    return (window as InspectedWindow).inspectedPond.world.paused;
  })).toBe(true);
  await page.getByRole('button', { name: 'Close field guide' }).click();
  await assist.click();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(assist).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#guide-button')).toBeHidden();
});

test('rendered airborne pellets drift with the shared wind and land at the shifted water position', async ({ page }, testInfo) => {
  await arrive(page, false);
  const airborne = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause();
    const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
    scene.world = new Simulation(17, () => 0.75);
    for (const animal of scene.world.animals) animal.chewLeft = 60;
    scene.world.handfuls = 1;
    scene.scatter({ x: 600, y: 389 });
    const initial = structuredClone(scene.world.food);
    const halfway = initial[0].releaseAt + initial[0].flightDuration * 0.6;
    while (halfway - scene.world.elapsed > 1e-10) scene.update(2000, Math.min(100, (halfway - scene.world.elapsed) * 1000));
    return scene.world.food.map((food, index) => {
      const pellet = scene.children.getByName('pellet-' + food.id) as Phaser.GameObjects.Container;
      const t = food.flightTime / food.flightDuration;
      const calmX = food.origin.x + (initial[index].target.x - food.origin.x) * t;
      return { shift: food.x - calmX, landingShift: food.target.x - initial[index].target.x,
        x: food.x, y: food.y, renderedX: pellet.x, renderedY: pellet.y, visible: pellet.visible, depth: pellet.depth, height: food.height };
    });
  });
  expect(airborne).toHaveLength(4);
  for (const pellet of airborne) {
    expect(pellet.shift).toBeGreaterThan(8);
    expect(pellet.landingShift).toBeGreaterThan(14);
    expect(pellet.renderedX).toBe(pellet.x); expect(pellet.renderedY).toBe(pellet.y);
    expect(pellet.visible).toBe(true); expect(pellet.depth).toBe(45); expect(pellet.height).toBeGreaterThan(20);
  }
  await page.screenshot({ path: testInfo.outputPath('wind-blown-food.png'), fullPage: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const landed = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const targets = scene.world.food.map(food => ({ ...food.target }));
    for (let frame = 0; frame < 20; frame++) scene.update(3000 + frame * 100, 100);
    return scene.world.food.map((food, index) => {
      const pellet = scene.children.getByName('pellet-' + food.id) as Phaser.GameObjects.Container;
      return { phase: food.phase, height: food.height, x: food.x, y: food.y,
        continuedDrift: food.target.x - targets[index].x, renderedX: pellet.x, renderedY: pellet.y, depth: pellet.depth };
    });
  });
  for (const food of landed) {
    expect(food.phase).toBe('water'); expect(food.height).toBe(0);
    expect(food.continuedDrift).toBeGreaterThan(5);
    expect(food.renderedX).toBe(food.x); expect(food.renderedY).toBe(food.y); expect(food.depth).toBe(21);
    expect(((food.x - POND.x) / POND.rx) ** 2 + ((food.y - POND.y) / POND.ry) ** 2).toBeLessThan(1);
  }
});

test('wind shimmer stays visible on desktop and phone and respects pause, recording, and live motion preferences', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  const shared = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (let frame = 0; frame < 40; frame++) scene.update(2000 + frame * 100, 100);
    let shared = false;
    document.addEventListener('pond:state', event => {
      shared = (event as CustomEvent<PondState>).detail.wind === scene.world.wind.current;
    }, { once: true });
    scene.togglePause();
    return { shared, wind: scene.world.wind.current, history: [...scene.world.wind.history], elapsed: scene.world.elapsed };
  });
  expect(shared.shared).toBe(true);
  expect(shared.wind.time).toBe(shared.elapsed);
  expect(shared.history.length).toBeGreaterThanOrEqual(5);
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const shimmer = await inspectShimmer(page);
    expect(shimmer.pixels).toBeGreaterThan(2000);
    expect(shimmer.pixels).toBeLessThan(20000);
    expect(shimmer.contrastCoverage).toBeGreaterThan(0.0006);
    expect(shimmer.outsideWater).toBe(0);
  }
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => {
    const wind = (window as InspectedWindow).inspectedPond.world.wind;
    return { current: wind.current, history: [...wind.history] };
  })).toEqual({ current: shared.wind, history: shared.history });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await inspectShimmer(page)).pixels).toBe(0);
  await page.evaluate(() => (window as InspectedWindow).inspectedPond.togglePause());
  await expect.poll(() => page.evaluate(() => (window as InspectedWindow).inspectedPond.world.wind.current.time)).toBeGreaterThan(shared.elapsed + 0.2);
  expect((await inspectShimmer(page)).pixels).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect((await inspectShimmer(page)).contrastCoverage).toBeGreaterThan(0.0006);
  await page.screenshot({ path: testInfo.outputPath('wind-shimmer.png'), fullPage: true });

  await page.getByRole('button', { name: 'Begin a new visit' }).click();
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.wind.history[0].time)).toBe(0);
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.wind.history.length)).toBeLessThan(3);
});

test('kids and adults visibly walk, face the pond while watching, and freeze and reset with the visit', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  const initial = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    // Pause automatic updates while leaving the renderer running for pixel checks.
    scene.scene.pause();
    const Simulation = scene.world.constructor as new (seed: number) => PondSimulation;
    scene.world = new Simulation(11);
    scene.update(0, 0);
    const { paint, crop, delta } = window.pondProbe;
    const people = scene.world.crowd.people;
    paint();
    const before = crop(0, 520, 1200, 280);
    scene.world.crowd.people = [];
    paint();
    const empty = crop(0, 520, 1200, 280);
    scene.world.crowd.people = people;
    paint();
    return { pixels: delta(before, empty).pixels, people: people.map(p => ({ id: p.id, age: p.age,
      state: p.state, x: p.x, y: p.y, remaining: p.watchRemaining, stride: p.stride })) };
  });
  expect(initial.pixels).toBeGreaterThan(800);
  expect(initial.people).toHaveLength(4);
  expect(new Set(initial.people.map(person => person.age))).toEqual(new Set(['adult', 'kid']));
  expect(initial.people.some(person => person.state === 'watching')).toBe(true);
  expect(initial.people.some(person => person.state !== 'watching')).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('garden-visitors.png'), fullPage: true });

  const moved = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (let i = 0; i < 10; i++) scene.update(i * 100, 100);
    return scene.world.crowd.people;
  });
  for (const person of initial.people) {
    const after = moved.find(other => other.id === person.id)!;
    if (person.state === 'watching') {
      expect(after.x).toBe(person.x); expect(after.y).toBe(person.y);
      expect(after.watchRemaining).toBeLessThan(person.remaining);
    } else {
      expect(Math.abs(after.x - person.x)).toBeGreaterThan(10);
      expect(after.stride).not.toBe(person.stride);
    }
  }
  await openGuide(page);
  const frozen = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const before = JSON.stringify(scene.world.crowd);
    for (let i = 0; i < 20; i++) scene.update(i * 100, 100);
    return JSON.stringify(scene.world.crowd) === before;
  });
  expect(frozen).toBe(true);
  await page.getByRole('button', { name: 'Close field guide' }).click();
  await expect.poll(() => page.evaluate(() => (window as InspectedWindow).inspectedPond.world.paused)).toBe(false);
  const afterDepartures = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (let i = 0; i < 2000; i++) scene.world.step(0.1);
    scene.update(0, 0);
    return scene.world.crowd.people.map(person => person.id);
  });
  expect(afterDepartures.every(id => !initial.people.some(person => person.id === id))).toBe(true);
  await page.getByRole('button', { name: 'Begin a new visit' }).click();
  const restarted = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.resume();
    return scene.world.crowd.people.length;
  });
  expect(restarted).toBeGreaterThanOrEqual(2);
  expect(restarted).toBeLessThanOrEqual(4);
  await expect(page.locator('#machine-dialog')).toBeHidden();
});

test('the hand HUD cycles ten random regular handfuls and two lucky ones without flickering on updates', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  const regular = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause();
    const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
    scene.world = new Simulation(12, () => 0.5);
    let time = 100_000;
    const advance = (ticks: number) => { for (let tick = 0; tick < ticks; tick++) scene.update(time += 50, 50); };
    const icon = document.getElementById('hand-icon')!;
    scene.buyPellets(); advance(70);
    const first = icon.dataset.frame;
    // Refilling adds throws without replacing the handful already shown.
    scene.buyPellets(); advance(70);
    const afterRefill = icon.dataset.frame;
    const frames: number[] = [], stable: boolean[] = [];
    for (let i = 0; i < 20; i++) {
      frames.push(Number(icon.dataset.frame));
      advance(6);
      scene.scatter({ x: 0, y: 0 });
      stable.push(Number(icon.dataset.frame) === frames.at(-1));
      scene.scatter({ x: 600, y: 389 });
    }
    return { first, afterRefill, frames, stable, empty: icon.dataset.frame, count: scene.world.handfuls };
  });
  expect(regular.afterRefill).toBe(regular.first);
  for (const start of [0, 10]) expect([...regular.frames.slice(start, start + 10)].sort((a, b) => a - b))
    .toEqual(Array.from({ length: 10 }, (_, i) => i));
  expect(regular.frames[10]).not.toBe(regular.frames[9]);
  expect(regular.stable.every(Boolean)).toBe(true);
  expect(regular.empty).toBe('12'); expect(regular.count).toBe(0);
  const lucky = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
    scene.world = new Simulation(12, () => 0.01);
    scene.buyPellets();
    for (let tick = 0; tick < 70; tick++) scene.update(200_000 + tick * 50, 50);
    const icon = document.getElementById('hand-icon')!;
    const frames = [Number(icon.dataset.frame)];
    scene.scatter({ x: 600, y: 389 }); frames.push(Number(icon.dataset.frame));
    scene.scatter({ x: 600, y: 389 }); frames.push(Number(icon.dataset.frame));
    return { frames, className: icon.className };
  });
  expect(new Set(lucky.frames)).toEqual(new Set([10, 11]));
  expect(lucky.frames[0]).toBe(lucky.frames[2]);
  expect(lucky.className).toContain('is-lucky');
  await expect(page.locator('#hand-icon')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('lucky-hand-hud.png'), fullPage: true });
});

test('the machine on the garden path opens its coin ritual without throwing food', async ({ page }, testInfo) => {
  await arrive(page);
  await buy(page);
  const point = await gardenMachinePoint(page);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#machine-dialog')).toBeVisible();
  await expect(page.locator('#food-count')).toHaveText('10');
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.pendingThrows)).toBe(0);
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeFocused();
  await buy(page);
  await expect(page.locator('#food-count')).toHaveText('20');
  await expect(page.locator('#money-used')).toHaveText('10 kr');
  await page.screenshot({ path: testInfo.outputPath('tivoli-garden-machine.png'), fullPage: true });
});

test('purchases lower the visible pellet level and an employee walks in to refill below five', async ({ page }, testInfo) => {
  await arrive(page);
  await expect(page.locator('.machine-stock')).toHaveCount(0);
  await expect(page.locator('#machine-fill')).toHaveAttribute('data-level', '25');
  await buy(page);
  await expect(page.locator('#food-count')).toHaveText('10');
  await expect(page.locator('#machine-fill')).toHaveAttribute('data-level', '24');

  const low = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause();
    let time = 100_000;
    for (let purchase = 0; purchase < 19; purchase++) {
      if (!scene.buyPellets()) throw new Error('An available serving was refused');
      // Fast-forward between purchases, then publish the updated machine state.
      for (let tick = 0; tick < 30; tick++) scene.world.step(0.1);
      scene.update(time += 3000, 0);
    }
    const before = { stock: scene.world.machine.stock, employee: scene.world.employee.phase };
    scene.buyPellets();
    for (let tick = 0; tick < 60; tick++) scene.update(time += 50, 50);
    return { before, stock: scene.world.machine.stock, employee: scene.world.employee.phase,
      visible: scene.world.employee.visible, walking: scene.world.employee.walking,
      money: scene.world.machine.moneyUsed, throws: scene.world.handfuls };
  });
  expect(low.before).toEqual({ stock: 5, employee: 'away' });
  expect(low.stock).toBe(4);
  expect(low.employee).toBe('arriving');
  expect(low.visible).toBe(true);
  expect(low.walking).toBe(true);
  expect(low.money).toBe(105); expect(low.throws).toBe(210);

  const pouring = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    let time = 200_000;
    for (let tick = 0; tick < 400 && scene.world.employee.phase !== 'pouring'; tick++) scene.update(time += 50, 50);
    for (let tick = 0; tick < 24; tick++) scene.update(time += 50, 50);
    const visitor = scene.world.employee;
    const { paint, crop, delta } = window.pondProbe;
    paint();
    const before = crop(visitor.x - 45, 555, 90, 200);
    const phase = visitor.phase;
    visitor.phase = 'away';
    paint();
    const pixels = delta(before, crop(visitor.x - 45, 555, 90, 200)).pixels;
    visitor.phase = phase;
    paint();
    return { phase, pixels, stock: scene.world.machine.stock,
      fill: scene.world.machine.fillFraction, restocking: scene.world.machine.restocking,
      x: visitor.x, y: visitor.y, lidOpen: visitor.lidOpen, canBuy: scene.buyPellets() };
  });
  expect(pouring.phase).toBe('pouring');
  expect(pouring.pixels).toBeGreaterThan(500);
  expect(pouring.stock).toBe(4);
  expect(pouring.fill).toBeGreaterThan(0.4); expect(pouring.fill).toBeLessThan(0.8);
  expect(pouring.restocking).toBe(true); expect(pouring.canBuy).toBe(false);
  expect(pouring.x).toBeCloseTo(EMPLOYEE_WORK_POSITION.x);
  expect(pouring.y).toBeCloseTo(EMPLOYEE_WORK_POSITION.y);
  expect(pouring.lidOpen).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('employee-refilling.png'), fullPage: true });
  await page.getByRole('button', { name: 'Pellet machine' }).click();
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeDisabled();
  await expect(page.locator('#close-machine')).toBeEnabled();
  await expect(page.locator('#machine-status')).toHaveText('Refilling…');
  await page.screenshot({ path: testInfo.outputPath('machine-half-refilled.png'), fullPage: true });
  const frozen = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.world.paused = true;
    const before = JSON.stringify([scene.world.employee, scene.world.machine]);
    for (let tick = 0; tick < 100; tick++) scene.update(300_000 + tick * 50, 50);
    return before === JSON.stringify([scene.world.employee, scene.world.machine]);
  });
  expect(frozen).toBe(true);
  const finished = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.world.paused = false;
    for (let tick = 0; tick < 150; tick++) scene.world.step(0.1);
    scene.update(415_000, 0);
    const visitor = scene.world.employee;
    return { stock: scene.world.machine.stock, fill: scene.world.machine.fillFraction,
      restocks: scene.world.machine.restocks, employee: scene.world.employee.phase, visible: visitor.visible,
      money: scene.world.machine.moneyUsed, throws: scene.world.handfuls };
  });
  expect(finished).toEqual({ stock: 25, fill: 1, restocks: 1, employee: 'away', visible: false, money: 105, throws: 210 });
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeEnabled();
  await expect(page.locator('#machine-fill')).toHaveAttribute('data-level', '25');
});

test('an empty globe blocks payment until the employee returns stock, and a new visit resets it', async ({ page }, testInfo) => {
  await arrive(page);
  const levels = await page.evaluate(machineX => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause(); scene.world.paused = true;
    const canvas = document.querySelector<HTMLCanvasElement>('#machine-fill')!;
    const { paint, crop, signature } = window.pondProbe;
    const snapshot = () => {
      paint();
      return { level: Number(canvas.dataset.level), visible: !canvas.hidden,
        pixels: signature(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)),
        globe: signature(crop(machineX - 35, 570, 70, 95)) };
    };
    const levels = [snapshot()];
    let time = 100_000;
    for (let purchase = 0; purchase < 25; purchase++) {
      if (!scene.buyPellets()) throw new Error('The machine ran out before 25 purchases');
      for (let tick = 0; tick < 60; tick++) scene.update(time += 50, 50);
      levels.push(snapshot());
    }
    return levels;
  }, MACHINE_POSITION.x);
  expect(new Set(levels.map(level => level.pixels)).size).toBe(26);
  for (const [index, level] of levels.entries()) {
    expect(level.level).toBe(25 - index);
    expect(level.visible).toBe(index < 25);
  }
  expect(new Set(levels.map(level => level.globe)).size).toBeGreaterThan(15);
  await page.getByRole('button', { name: 'Pellet machine' }).click();
  await expect(page.locator('#machine-fill')).toHaveAttribute('data-level', '0');
  await expect(page.locator('#machine-fill')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeDisabled();
  await expect(page.locator('#machine-status')).toHaveText('Sold out. More pellets are on the way.');
  await expect(page.locator('#money-used')).toHaveText('125 kr');
  await page.screenshot({ path: testInfo.outputPath('machine-empty.png'), fullPage: true });
  const recovered = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const rejected = !scene.buyPellets();
    scene.world.paused = false;
    for (let tick = 0; tick < 300; tick++) scene.world.step(0.1);
    scene.update(330_000, 0);
    return { rejected, stock: scene.world.machine.stock, coins: scene.world.machine.coinsUsed,
      throws: scene.world.handfuls, restocks: scene.world.machine.restocks };
  });
  expect(recovered).toEqual({ rejected: true, stock: 25, coins: 25, throws: 250, restocks: 1 });
  const restarted = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.restart();
    const visitor = scene.world.employee;
    return { stock: scene.world.machine.stock, coins: scene.world.machine.coinsUsed,
      restocks: scene.world.machine.restocks, visible: visitor.visible };
  });
  expect(restarted).toEqual({ stock: 25, coins: 0, restocks: 0, visible: false });
  await expect(page.locator('#machine-fill')).toHaveAttribute('data-level', '25');
});

test('the secret turtle stays hidden except for its feeding peek, including after a new visit', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  const before = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause();
    const turtle = scene.world.animals.find(a => a.profile.kind === 'turtle')!;
    const count = scene.world.animals.filter(a => a.profile.kind === 'turtle').length;
    scene.world.animals = [turtle];
    Object.assign(turtle, { x: 600, y: 389, heading: 0, chewLeft: 0, surfaceLeft: 0 });
    const body = scene.children.getByName('fish-layer') as Phaser.GameObjects.Graphics;
    const water = scene.children.getByName('water-surface') as Phaser.GameObjects.Graphics;
    return { count, masked: !!body.mask, submerged: body.depth < water.depth };
  });
  expect(before).toEqual({ count: 1, masked: true, submerged: true });
  const visibility = () => page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const { paint, crop, delta } = window.pondProbe;
    const animals = scene.world.animals;
    const turtle = animals.find(a => a.profile.kind === 'turtle')!;
    const sample = () => { paint(); return crop(turtle.x - 40, turtle.y - 40, 80, 80); };
    const withTurtle = sample();
    scene.world.animals = animals.filter(a => a !== turtle);
    const difference = delta(withTurtle, sample());
    scene.world.animals = animals;
    paint();
    return { ...difference, remaining: turtle.surfaceLeft };
  });
  expect((await visibility()).pixels).toBe(0);
  const eaten = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const turtle = scene.world.animals[0];
    scene.world.handfuls = 1;
    scene.world.scatter({ x: turtle.x, y: turtle.y });
    for (let tick = 0; tick < 160 && scene.world.turtleFood === 0; tick++) scene.update(2000 + tick * 50, 50);
    scene.world.food = [];
    for (let tick = 0; tick < 10; tick++) scene.update(12_000 + tick * 50, 50);
    scene.world.paused = true;
    return scene.world.turtleFood;
  });
  expect(eaten).toBeGreaterThan(0);
  const after = await visibility();
  expect(after.pixels).toBeGreaterThan(100);
  await page.screenshot({ path: testInfo.outputPath('turtle-peeking.png'), fullPage: true });
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (let tick = 0; tick < 120; tick++) scene.update(14_000 + tick * 50, 50);
  });
  expect(await visibility()).toEqual(after);
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.world.paused = false;
    while (scene.world.animals[0].surfaceLeft > .35) scene.update(21_000, 50);
  });
  const sinking = await visibility();
  expect(sinking.strength).toBeGreaterThan(0);
  expect(sinking.strength).toBeLessThan(after.strength);
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (let tick = 0; tick < 40; tick++) scene.update(25_000 + tick * 50, 50);
  });
  expect((await visibility()).pixels).toBe(0);
  expect(await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.restart();
    return [scene.world.animals.filter(a => a.profile.kind === 'turtle').length, scene.world.turtleFood, scene.world.score];
  })).toEqual([1, 0, 0]);
  expect((await visibility()).pixels).toBe(0);
});

test('visible fish sit beneath the water surface and the guide shows every resident', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('swimming-pond.png'), fullPage: true });

  const pixels = await page.evaluate(async () => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.world.paused = true;
    const fish = scene.children.getByName('fish-layer') as Phaser.GameObjects.Container;
    const water = scene.children.getByName('water-surface') as Phaser.GameObjects.Container;
    const snapshot = async () => {
      // Let Phaser paint the requested visibility before reading the actual canvas.
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const canvas = scene.game.canvas;
      return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const submerged = await snapshot();
    fish.setVisible(false);
    const withoutFish = await snapshot();
    fish.setVisible(true); water.setVisible(false);
    const uncovered = await snapshot();
    water.setVisible(true);
    const changedPixels = (first: Uint8ClampedArray, second: Uint8ClampedArray) => {
      let count = 0;
      for (let i = 0; i < first.length; i += 4) {
        if (Math.abs(first[i] - second[i]) + Math.abs(first[i + 1] - second[i + 1]) + Math.abs(first[i + 2] - second[i + 2]) > 30) count++;
      }
      return count;
    };
    return { visibleFish: changedPixels(submerged, withoutFish), waterObscuresFish: changedPixels(submerged, uncovered) };
  });
  expect(pixels.visibleFish).toBeGreaterThan(500);
  expect(pixels.waterObscuresFish).toBeGreaterThan(500);

  await openGuide(page);
  await expect(page.getByRole('heading', { name: 'Little coot' })).toBeVisible();
  await expect(page.locator('.species-art')).toHaveCount(6);
  expect(await page.locator('canvas.species-art').evaluateAll((cards: HTMLCanvasElement[]) =>
    cards.every(canvas => canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height)
      .data.some((value, i) => i % 4 === 3 && value > 0)))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('swimming-field-guide.png'), fullPage: true });
});

test('swimmers rotate continuously between compass points and stay anchored at every heading', async ({ page }) => {
  await arrive(page, false);
  const results = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause(); scene.world.paused = true;
    const { paint, crop, signature, delta } = window.pondProbe;
    const models = ['koi', 'carp', 'minnow', 'duck', 'gull', 'coot', 'musk-turtle']
      .map(id => scene.world.animals.find(a => a.profile.id === id)!);
    scene.world.animals = [];
    paint();
    const sample = (x: number, y: number) => crop(x - 58, y - 60, 116, 105);
    const anchors = models.map((a, i) => ({ ...a, idle: null, surfaceLeft: 2, x: 365 + i % 4 * 150, y: 315 + Math.floor(i / 4) * 145 }));
    const backgrounds = anchors.map(a => sample(a.x, a.y));
    const results = anchors.map(a => ({ id: a.profile.id, hashes: new Set<number>(), minPixels: Infinity, maxError: 0 }));
    for (let i = 0; i < 32; i++) {
      const heading = i * Math.PI / 16;
      scene.world.animals = anchors.map(a => ({ ...a, heading }));
      paint();
      scene.world.animals.forEach((a, k) => {
        const pose = scene.renderer2d.getPose(a), check = results[k];
        const image = sample(a.x, a.y);
        check.hashes.add(signature(image));
        check.minPixels = Math.min(check.minPixels, delta(backgrounds[k], image).pixels);
        check.maxError = Math.max(check.maxError, Math.abs(pose.x - a.x), Math.abs(Math.sin(pose.heading - heading)));
      });
    }
    return results.map(r => ({ ...r, hashes: r.hashes.size }));
  });
  for (const result of results) {
    expect(result.hashes, result.id).toBe(32);
    expect(result.minPixels, result.id).toBeGreaterThan(32);
    expect(result.maxError, result.id).toBeLessThan(.001);
  }
});

test('the dock character keeps planted feet through three throws, releases from the drawn hand, and earns lucky bonuses', async ({ page }, testInfo) => {
  await arrive(page);
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
    const rolls = [0.1, 0.5, 0.75, 0.5, 0.95, 0.01, 0.1, 0.5];
    scene.world = new Simulation(1234, () => rolls.shift() ?? 0.5);
    // Keep the lucky pellet available while inspecting all three animations.
    // Feeding resumes below when the test places the intended fish beside it.
    for (const animal of scene.world.animals) { animal.chewLeft = 60; animal.state = 'chewing'; }
  });
  await buy(page);

  for (const animation of ['toss', 'overhand', 'spread']) {
    if (animation === 'spread') {
      await expect(page.locator('#hand-icon')).toHaveClass(/is-lucky/);
      await expect(page.locator('#visit-note')).toContainText('golden pellet');
      await page.screenshot({ path: testInfo.outputPath('lucky-pellet-in-hand.png'), fullPage: true });
    }
    await page.getByRole('button', { name: 'Throw pellets' }).click();
    const positions = await page.evaluate(async expected => {
      const scene = (window as InspectedWindow).inspectedPond;
      const action = scene.world.currentThrow!;
      if (action.animation !== expected) throw new Error('Wrong throw animation');
      const positions = new Set<string>();
      while (scene.world.currentThrow?.id === action.id) {
        const { x, y } = scene.renderer2d.hand;
        positions.add([x.toFixed(2), y.toFixed(2)].join(','));
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      return positions.size;
    }, animation);
    expect(positions).toBeGreaterThan(5);
  }
  await expect(page.locator('#food-count')).toHaveText('7');
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const pellet = scene.world.food.find(food => food.lucky)!;
    scene.world.food = [pellet];
    const fish = scene.world.animals.find(animal => animal.profile.id === 'minnow')!;
    for (const animal of scene.world.animals) { animal.chewLeft = 5; animal.state = 'chewing'; }
    fish.x = pellet.target.x; fish.y = pellet.target.y; fish.chewLeft = 0;
  });
  await expect.poll(() => page.evaluate(() => (window as InspectedWindow).inspectedPond.world.luckyBonus)).toBe(50);
  await expect(page.locator('#lucky-bonus')).toBeVisible();
  await expect(page.locator('#lucky-bonus')).toContainText('+50');
  await expect.poll(() => page.evaluate(() => !!(window as InspectedWindow).inspectedPond.children.getByName('lucky-celebration'))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('lucky-fish-bonus.png'), fullPage: true });
  await page.getByRole('button', { name: 'Begin a new visit' }).click();
  await expect(page.locator('#lucky-bonus')).toBeHidden();
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.pendingThrows)).toBe(0);
  expect(await page.evaluate(() => !!(window as InspectedWindow).inspectedPond.children.getByName('lucky-celebration'))).toBe(false);
});

test('the painted thrower releases food from the visible hand in either direction', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  const throws = await page.evaluate(motions => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.scene.pause(); scene.world.handfuls = 6;
    for (const animal of scene.world.animals) animal.chewLeft = 60;
    scene.world.crowd.people = [];
    const { paint } = window.pondProbe;
    // Successive painted boots have different brushwork. Sample both sole
    // positions on transparency instead of comparing their colours.
    const path = scene.children.getByName('garden-path') as Phaser.GameObjects.GameObject & {
      paint(ctx: CanvasRenderingContext2D): void;
    };
    const boots = document.createElement('canvas').getContext('2d')!;
    boots.translate(-580, -680);
    const planted = () => {
      boots.clearRect(580, 680, 40, 8);
      path.paint(boots);
      return [590, 610].every(x => boots.getImageData(x - 581, 1, 3, 3).data.some((v,i) => i%4===3 && v>192));
    };
    const results = [];
    for (const facing of [-1, 1] as const) for (const animation of ['toss', 'overhand', 'spread'] as const) {
      scene.world.nextThrow = { animation, lucky: false };
      scene.scatter({ x: 600 + facing * 220, y: 389 });
      const action = scene.world.currentThrow!;
      const { releaseDelay, duration } = motions[animation];
      const positions = new Set<string>();
      const advanceTo = (age: number) => {
        const end = action.startedAt + age;
        while (end - scene.world.elapsed > 1e-8) scene.update(0, Math.min(50, (end - scene.world.elapsed) * 1000));
        paint();
        positions.add(JSON.stringify(scene.renderer2d.hand));
      };
      advanceTo(0);
      const ready = planted();
      for (let frame = 1; frame <= 12; frame++) advanceTo(frame / 12 * releaseDelay);
      // Substeps can end a fraction of a nanosecond before the discrete
      // change of painting. Sample just inside the release pose.
      advanceTo(releaseDelay + .001);
      const hand = { ...scene.renderer2d.hand };
      const origins = scene.world.food.filter(food => food.throwId === action.id).map(food => food.origin);
      const feetPlanted = ready && planted();
      for (let frame = 1; frame <= 12; frame++) advanceTo(releaseDelay + (duration - releaseDelay) * frame / 12);
      advanceTo(duration + .05);
      results.push({ facing, animation, hand, origins, feetPlanted, poses: positions.size,
        idleFacing: scene.world.throwFacing, active: !!scene.world.currentThrow });
    }
    return results;
  }, THROW_MOTIONS);
  for (const result of throws) {
    expect(result.idleFacing).toBe(result.facing);
    expect(result.active).toBe(false);
    expect(result.poses).toBeGreaterThanOrEqual(8);
    expect(result.feetPlanted).toBe(true);
    expect(result.origins).toHaveLength(4);
    for (const origin of result.origins) {
      expect(origin.x).toBeCloseTo(result.hand.x, 3);
      expect(origin.y).toBeCloseTo(result.hand.y, 3);
    }
  }
  const canvas = (await page.locator('#pond canvas').boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width * 0.25, canvas.y + canvas.height * 0.4);
  expect(await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    return { facing: scene.world.throwFacing, food: scene.world.handfuls };
  })).toEqual({ facing: 1, food: 0 });
  await page.screenshot({ path: testInfo.outputPath('thrower-looking-right.png'), fullPage: true });
  const reset = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.restart();
    return scene.world.throwFacing;
  });
  expect(reset).toBe(-1);
});

test('the pellet machine animates the coin and crank, grants ten throws, and feeds an untimed pond', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await arrive(page);
  await expect(page.locator('#food-count')).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeFocused();
  await expect(page.locator('#clock')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('pellet-machine.png'), fullPage: true });
  await page.getByRole('button', { name: 'Insert 5 kr coin' }).click();
  await expect(page.locator('#vending-stage')).toHaveAttribute('data-phase', 'turning');
  await expect.poll(() => page.locator('.machine-handle').evaluate(handle => getComputedStyle(handle).transform)).not.toBe('none');
  await expect(page.locator('#machine-coins')).toHaveText('1');
  await expect(page.locator('#food-count')).toHaveText('0');
  await expect(page.locator('#machine-dialog')).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('#food-count')).toHaveText('10');
  await expect(page.locator('#money-used')).toHaveText('5 kr');

  const pond = page.locator('#pond');
  const bounds = await pond.boundingBox();
  await pond.click({ position: { x: bounds!.width / 2, y: bounds!.height / 2 } });
  await pond.press('Space');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Throw pellets' }).click();
  await expect(page.locator('#food-count')).toHaveText('6');
  await expect.poll(async () => Number(await page.locator('#score').textContent()), { timeout: 20_000 }).toBeGreaterThan(0);
  await openGuide(page);
  const score = await page.locator('#score').textContent();
  await page.waitForTimeout(1000);
  await expect(page.locator('#score')).toHaveText(score!);
  await page.getByRole('button', { name: 'Close field guide' }).click();
  await page.getByRole('button', { name: 'Assist mode', exact: true }).click();
  await pond.press('p');
  expect(await page.evaluate(() => (window as InspectedWindow).inspectedPond.world.paused)).toBe(false);
  await expect(page.locator('#pause-button, #paused-overlay')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('zen-pond-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'Begin a new visit' }).click();
  await expect(page.locator('#machine-dialog')).toBeHidden();
  await expect(page.locator('#food-count')).toHaveText('0');
  await expect(page.locator('#score')).toHaveText('0');
  await expect(page.locator('#money-used')).toHaveText('0 kr');
  expect(errors).toEqual([]);
});

test('empty hands can be refilled, collection is visible, and each coin is counted once', async ({ page }, testInfo) => {
  await arrive(page);
  await buy(page);
  for (let i = 0; i < 10; i++) await page.getByRole('button', { name: 'Throw pellets' }).click();
  await expect(page.locator('#food-count')).toHaveText('0');
  await expect(page.locator('#machine-dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Pellet machine' }).click();
  await expect(page.locator('#machine-total')).toHaveText('5 kr');
  await page.getByRole('button', { name: 'Insert 5 kr coin' }).click();
  await expect(page.getByRole('button', { name: 'Insert 5 kr coin' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#machine-dialog')).toBeVisible();
  await expect(page.locator('#vending-stage')).toHaveAttribute('data-phase', 'collecting');
  await expect(page.locator('#food-count')).toHaveText('0');
  await expect.poll(() => page.locator('.collection-hand').evaluate(hand => Number(getComputedStyle(hand).opacity)), { intervals: [50] }).toBeGreaterThan(0.5);
  await page.screenshot({ path: testInfo.outputPath('collecting-pellets.png'), fullPage: true });
  await expect(page.locator('#machine-dialog')).toBeHidden();
  await expect(page.locator('#food-count')).toHaveText('10');
  await expect(page.locator('#money-used')).toHaveText('10 kr');
  await page.getByRole('button', { name: 'Pellet machine' }).click();
  await expect(page.locator('#machine-coins')).toHaveText('2');
  await page.getByRole('button', { name: 'Close pellet machine' }).click();
});

test.describe('mobile touch controls', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the coin machine, touch throwing, and field guide work on a phone', async ({ page }, testInfo) => {
    await arrive(page);
    await page.evaluate(() => {
      const scene = (window as InspectedWindow).inspectedPond;
      const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
      scene.world = new Simulation(2345, () => 0.01);
    });
    await page.screenshot({ path: testInfo.outputPath('pellet-machine-mobile.png') });
    await page.getByRole('button', { name: 'Insert 5 kr coin' }).tap();
    await expect(page.locator('#machine-dialog')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#food-count')).toHaveText('10');
    await expect(page.locator('#hand-icon')).toBeVisible();
    await expect(page.locator('#hand-icon')).toHaveClass(/is-lucky/);
    const iconBox = (await page.locator('#hand-icon').boundingBox())!;
    expect(iconBox.width).toBeGreaterThanOrEqual(30);
    expect(iconBox.height).toBeGreaterThanOrEqual(30);
    await page.screenshot({ path: testInfo.outputPath('lucky-thrower-mobile.png') });
    await page.getByRole('button', { name: 'Assist mode', exact: true }).tap();
    await page.getByRole('button', { name: 'Field guide', exact: true }).tap();
    await expect(page.locator('#guide-dialog')).toBeVisible();
    await expect(page.locator('.species-card')).toHaveCount(6);
    await page.getByRole('button', { name: 'Close field guide' }).tap();
    await expect.poll(() => page.evaluate(() => (window as InspectedWindow).inspectedPond.world.paused)).toBe(false);
    await page.getByRole('button', { name: 'Assist mode', exact: true }).tap();
    await page.locator('#pond').tap();
    await expect(page.locator('#food-count')).toHaveText('9');
    await page.getByRole('button', { name: 'Throw pellets' }).tap();
    await expect(page.locator('#food-count')).toHaveText('8');
    expect(await page.evaluate(() => {
      const scene = (window as InspectedWindow).inspectedPond;
      const { x, y } = scene.renderer2d.hand;
      const canvas = scene.game.canvas.getBoundingClientRect();
      const bounds = document.querySelector('#pond')!.getBoundingClientRect();
      const screenX = canvas.right - canvas.width * y / 800;
      const screenY = canvas.top + canvas.height * x / 1200;
      return screenX > bounds.left && screenX < bounds.right && screenY > bounds.top && screenY < bounds.bottom;
    })).toBe(true);
    const machinePoint = await gardenMachinePoint(page);
    await page.touchscreen.tap(machinePoint.x, machinePoint.y);
    await expect(page.locator('#machine-dialog')).toBeVisible();
    await expect(page.locator('#food-count')).toHaveText('8');
    await page.getByRole('button', { name: 'Close pellet machine' }).tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('zen-pond-mobile.png') });
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('refills complete correctly when decorative animation is reduced', async ({ page }) => {
    await arrive(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('#machine-dialog')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#food-count')).toHaveText('10');
    await expect(page.locator('#money-used')).toHaveText('5 kr');
  });
});

test('ordinary pellet throws keep their original timing while birds take off', async ({ page }, testInfo) => {
  await arrive(page);
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const Simulation = scene.world.constructor as new (seed: number, roll?: () => number) => PondSimulation;
    scene.world = new Simulation(41, () => 0.5);
  });
  await buy(page);
  const bounds = (await page.locator('#pond canvas').boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height * 389 / 800);
  await page.waitForFunction(() => {
    const world = (window as InspectedWindow).inspectedPond.world;
    return world.food.some(food => food.phase === 'air' && food.flightTime >= 0.25)
      && world.animals.some(animal => animal.state === 'flying' && animal.altitude > 20);
  }, undefined, { timeout: 4000 });
  const flight = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    return {
      airbornePellets: scene.world.food.filter(food => food.phase === 'air').length,
      durations: scene.world.food.map(food => food.flightDuration),
      fishFood: scene.world.fishFood,
      birds: scene.world.animals.filter(animal => animal.flight).map(bird => {
        const pose = scene.renderer2d.getPose(bird);
        return { y: pose.y, altitude: bird.altitude, ground: bird.y };
      }),
    };
  });
  expect(flight.airbornePellets).toBe(4);
  expect(flight.durations.every(duration => duration > 0.6 && duration < 1.2)).toBe(true);
  expect(flight.fishFood).toBe(0);
  expect(flight.birds.length).toBeGreaterThan(0);
  expect(flight.birds.some(bird => bird.y < bird.ground - 5)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('ordinary-throw-bird-flight.png'), fullPage: true });
  await expect.poll(() => page.evaluate(() => (window as InspectedWindow).inspectedPond.world.food
    .some(food => food.phase === 'air')), { timeout: 2500 }).toBe(false);
});

test('birds take off with directional wingbeats, cast shadows, and settle back into their swimming poses', async ({ page }, testInfo) => {
  await arrive(page);
  await page.locator('#machine-watch').click();
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const Simulation = scene.world.constructor as new (seed: number, throwRoll?: () => number, behaviorRoll?: () => number) => PondSimulation;
    scene.world = new Simulation(41, undefined, () => 0);
    const world = scene.world;
    world.wind.sampleAt = time => ({ time, direction: 0, strength: 0, x: 0, y: 0 });
    for (const animal of world.animals) animal.chewLeft = 100;
    ['duck', 'gull', 'coot'].forEach((species, index) => {
      const bird = world.animals.find(animal => animal.profile.id === species)!;
      bird.x = 300; bird.y = 280 + index * 110; bird.heading = 0; bird.chewLeft = 0; bird.phase = 0;
      world.food.push({ id: 100 + index, throwId: index, x: 600, y: 695, target: { x: 540, y: bird.y },
        origin: { x: 600, y: 695 }, launchHeight: 0, amount: 1, age: 0, phase: 'air', flightTime: 0, flightDuration: 3, height: 0,
        releaseAt: 0, arcScale: 1, lucky: false, bonusClaimed: false });
    });
    world.step(0.05); world.paused = true; scene.update(1000, 0);
  });
  const takeoff = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    return ['duck', 'gull', 'coot'].map(species => {
      const bird = scene.world.animals.find(animal => animal.profile.id === species)!;
      return { state: bird.state, altitude: bird.altitude };
    });
  });
  for (const bird of takeoff) {
    expect(bird.state).toBe('taking-off');
    expect(bird.altitude).toBeGreaterThan(0);
  }
  const wingbeats = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    const { paint, crop, signature } = window.pondProbe;
    const birds = scene.world.animals.filter(a => a.flight);
    const frames = birds.map(() => new Set<number>());
    for (let i = 0; i < 16; i++) {
      for (const bird of birds) bird.flight!.elapsed = .35 + i / 60;
      scene.world.elapsed += 1 / 60;
      paint();
      birds.forEach((bird, j) => frames[j].add(signature(crop(bird.x - 55, bird.y - 78, 110, 90))));
    }
    for (const bird of birds) bird.flight!.elapsed = .05;
    return frames.map(set => set.size);
  });
  expect(wingbeats).toHaveLength(3);
  for (const count of wingbeats) expect(count).toBeGreaterThan(8);
  await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    for (const bird of scene.world.animals.filter(animal => animal.flight)) { bird.heading = 0; bird.phase = 0; }
    scene.world.paused = false;
    for (let i = 0; i < 10; i++) scene.world.step(0.05);
    scene.world.paused = true; scene.update(1000, 0);
  });
  await page.screenshot({ path: testInfo.outputPath('bird-flight.png'), fullPage: true,
    style: '#paused-overlay { display: none !important; }' });
  const shadowPixels = await page.evaluate(async () => {
    const scene = (window as InspectedWindow).inspectedPond;
    const shadows = scene.children.getByName('bird-shadows') as Phaser.GameObjects.Graphics;
    const snapshot = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return scene.game.canvas.getContext('2d')!.getImageData(0, 0, 1200, 800).data;
    };
    const withShadows = await snapshot(); shadows.setVisible(false);
    const withoutShadows = await snapshot(); shadows.setVisible(true);
    let changed = 0;
    for (let i = 0; i < withShadows.length; i += 4) {
      if (Math.abs(withShadows[i] - withoutShadows[i]) + Math.abs(withShadows[i + 1] - withoutShadows[i + 1]) > 5) changed++;
    }
    return changed;
  });
  expect(shadowPixels).toBeGreaterThan(50);
  const landed = await page.evaluate(() => {
    const scene = (window as InspectedWindow).inspectedPond;
    scene.world.paused = false;
    for (let i = 0; i < 40; i++) scene.world.step(0.05);
    scene.world.paused = true; scene.update(1000, 0);
    return ['duck', 'gull', 'coot'].map(species => {
      const bird = scene.world.animals.find(animal => animal.profile.id === species)!;
      const pose = scene.renderer2d.getPose(bird);
      return { altitude: bird.altitude, flight: bird.flight, scale: pose.scale };
    });
  });
  for (const bird of landed) {
    expect(bird.flight).toBeNull(); expect(bird.altitude).toBe(0);
    expect(bird.scale).toBeGreaterThan(0);
  }
  await page.screenshot({ path: testInfo.outputPath('bird-landing.png'), fullPage: true,
    style: '#paused-overlay { display: none !important; }' });
});
