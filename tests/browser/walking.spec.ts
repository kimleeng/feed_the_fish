import { test, expect } from './render-probe.ts';
import { OBSERVER_DESIGNS } from '../../src/observer-looks.ts';
import type { PondScene } from '../../src/game.ts';
import { walkingDistance } from '../../src/walking.ts';
import { EMPLOYEE_HEIGHT } from '../../src/restocking.ts';

type PondWindow = Window & { inspectedPond: PondScene };

test('every painted visitor stays connected from collar to shoes throughout the turn', async ({ page }) => {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    window.inspectedPond = (event as CustomEvent<PondScene>).detail;
    window.inspectedPond.scene.pause();
  }));
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  const sweeps = await page.evaluate(designs => {
    const { children, world, renderer2d } = window.inspectedPond;
    const pass = children.getByName('garden-path') as Phaser.GameObjects.GameObject & {
      paint(ctx: CanvasRenderingContext2D): void;
    };
    const canvas = document.createElement('canvas');
    const w = canvas.width = 150, h = canvas.height = 210;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    const model = world.crowd.people[0];
    const x = 900, y = 760;
    c.translate(w / 2 - x, h - 10 - y);
    return designs.map(design => {
      // Isolate the path on transparency and hold a mid-stride pose. Only
      // the heading changes, so rocking or arm swings cannot mask a pop.
      world.crowd.people = [{ ...model, ...design, x, y, scale: 1, direction: 1, stride: .6,
        velocity: 40, state: 'approaching', stop: { x: 935, y: 744 }, idle: null }];
      const poses = new Set<number>();
      const gaps = [];
      for (let angle = 0; angle <= 90; angle += 2) {
        renderer2d.visitorYaw = () => -angle * Math.PI / 180;
        c.clearRect(x - w / 2, y - h + 10, w, h);
        pass.paint(c);
        const frame = c.getImageData(0, 0, w, h);
        poses.add(window.pondProbe.signature(frame));
        // Exclude the tips of hats and the soft cast shadow.
        for (let row = h - 10 - design.height + 8; row < h - 14; row++) {
          let column = 0;
          while (column < w && frame.data[4 * (row * w + column) + 3] < 128) column++;
          if (column === w) { gaps.push({ angle, row }); break; }
        }
      }
      return { name: design.name, poses: poses.size, gaps };
    });
  }, OBSERVER_DESIGNS);
  for (const { poses, name, gaps } of sweeps) {
    expect(poses, name).toBe(46);
    expect(gaps, name).toEqual([]);
  }
});

test('all twelve visitors and the employee animate through both directions of a continuous stride', async ({ page }, testInfo) => {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    (window as PondWindow).inspectedPond = (event as CustomEvent<PondScene>).detail;
  }));
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  const results = await page.evaluate(({ designs, distance }) => {
    const scene = (window as PondWindow).inspectedPond;
    scene.scene.pause(); scene.world.paused = true;
    const { paint, crop, signature, delta } = window.pondProbe;
    const model = scene.world.crowd.people[0], employee = scene.world.employee;
    scene.world.crowd.people = [];
    paint();
    const results: (ReturnType<typeof delta> & { name: string; poses: number })[] = [];
    const forActor = (x: number) => crop(x - 70, 555, 140, 240);
    const xs = [100, 265, 440, 715, 870, 1030];
    const background = [...xs, 535].map(forActor);
    for (const direction of [1, -1] as const) for (const age of ['adult', 'kid'] as const) {
      const people = scene.world.crowd.people = designs.filter(d => d.age === age).map((design, i) => ({
        ...model, ...design, id: 100 + i, velocity: model.speed, x: xs[i], y: 770, scale: 1,
        state: 'walking' as const, watchRemaining: 0, idle: null, direction,
      }));
      employee.phase = direction === 1 ? 'arriving' : 'leaving';
      employee.x = 535; employee.y = 770; employee.velocity = 52;
      scene.renderer2d.employeeYaw = direction === 1 ? 0 : -Math.PI;
      const actors = [...people, { name: 'employee', x: 535 }];
      const signatures = actors.map(() => new Set<number>());
      for (let frame = 0; frame < 24; frame++) {
        for (const person of people) person.stride = frame * 4 / 24;
        employee.distanceWalked = distance * frame / 24;
        paint();
        actors.forEach((p, i) => signatures[i].add(signature(forActor(p.x))));
      }
      actors.forEach((p, i) => results.push({ name: p.name, poses: signatures[i].size,
        ...delta(background[i], forActor(p.x)) }));
    }
    return results;
  }, { designs: OBSERVER_DESIGNS, distance: walkingDistance('employee', EMPLOYEE_HEIGHT) });
  expect(results).toHaveLength(28);
  for (const actor of results) {
    expect(actor.poses, actor.name).toBeGreaterThan(16);
    expect(actor.pixels, actor.name).toBeGreaterThan(600);
    expect(actor.height, actor.name).toBeGreaterThan(75);
  }
  await page.screenshot({ path: testInfo.outputPath('walking-cycles.png'), fullPage: true });
});
