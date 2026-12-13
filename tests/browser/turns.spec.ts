import { test, expect } from './render-probe.ts';
import { writeFile } from 'node:fs/promises';
import type { PondScene } from '../../src/game.ts';
import { type Animal, SPECIES, MUSK_TURTLE } from '../../src/simulation.ts';
import { SWAN } from '../../src/swan.ts';

test('animals turn smoothly through every heading while swimming, flying and eating', async ({ page }, testInfo) => {
  await page.addInitScript(() => document.addEventListener('pond:ready', event => {
    const scene = (event as CustomEvent<PondScene>).detail;
    window.inspectedPond = scene;
    scene.scene.pause();
  }));
  await page.goto('/?pond=painted');
  await expect(page.locator('#loading')).toBeHidden();
  const sweeps = await page.evaluate(profiles => {
    const { children, world, renderer2d } = window.inspectedPond;
    world.paused = true;
    world.elapsed = 1;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const pass = (name: string) => children.getByName(name) as Phaser.GameObjects.GameObject & {
      paint(ctx: CanvasRenderingContext2D): void;
    };
    const source = world.animals;

    // Integrate the difference in premultiplied RGBA over the animal's
    // visible area. Empty pixels and RGB noise in faint brush edges carry
    // little weight, while a sudden change in either outline or paint does.
    function change(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
      let diff = 0, area = 0;
      for (let i = 0; i < a.length; i += 4) {
        const aa = a[i + 3], ab = b[i + 3];
        if (!aa && !ab) continue;
        area += aa + ab;
        diff += Math.abs(aa - ab);
        for (let j = i; j < i + 3; j++) diff += Math.abs(a[j] * aa - b[j] * ab) / 255;
      }
      if (!area) throw new Error('Empty turn frames');
      return diff / (2 * area);
    }

    const poses = profiles.flatMap(profile => {
      const states: Animal['state'][] = profile.kind === 'bird' ? ['roaming', 'flying', 'chewing'] : ['roaming'];
      return states.map(state => ({ profile, state }));
    });
    return poses.map(({ profile, state }) => {
      const bird = profile.kind === 'bird', flying = state === 'flying';
      const model = source.find(a => a.profile.id === (profile.id === 'swan' ? 'duck' : profile.id))!;
      // Freeze the beat, bite and bob. Only the heading should change.
      const animal: Animal = { ...model, profile, state, x: 600, y: 389,
        phase: .7, altitude: 0, idle: null, surfaceLeft: 2, surfaceDuration: 5,
        flight: flying ? { origin: model, destination: model.destination, elapsed: .6, duration: 2 } : null,
        meal: state === 'chewing' ? { duration: 2, amount: 1 } : null, chewLeft: state === 'chewing' ? 1.45 : 0 };
      world.animals = [animal];
      renderer2d.advance(0);
      const pose = renderer2d.getPose(animal);
      const layer = pass(flying ? 'flight-layer' : bird ? 'bird-layer' : 'fish-layer');
      const wakes = pass('bird-wakes');
      const swan = profile.id === 'swan';
      const w = canvas.width = flying ? (swan ? 400 : 248) : (swan ? 240 : 124);
      const h = canvas.height = flying ? (swan ? 360 : 220) : (swan ? 176 : 100);
      const left = pose.x - w / 2;
      const top = pose.y - (bird && !flying ? h - 24 : h / 2);
      ctx.translate(-left, -top);
      const draw = (angle: number) => {
        pose.heading = angle * Math.PI / 180;
        // This pass updates the bird's shared reflection and body texture.
        // Leave out the ripples, water and reflections themselves.
        if (bird && !flying) wakes.paint(ctx);
        ctx.clearRect(left, top, w, h);
        layer.paint(ctx);
        return ctx.getImageData(0, 0, w, h).data;
      };
      // Centre the comparisons on whole degrees so 89.5° → 90.5° and
      // 269.5° → 270.5° each cross a mirror boundary in a single frame.
      const step = state === 'roaming' ? 1 : 2;
      let previous = draw(-step / 2);
      const changes = [];
      for (let angle = 0; angle < 360; angle += step) {
        const next = draw(angle + step / 2);
        changes.push(change(previous, next));
        previous = next;
      }
      return { id: profile.id + ' ' + state, step, changes };
    });
  }, [...SPECIES, MUSK_TURTLE, SWAN]);
  await writeFile(testInfo.outputPath('turn-deltas.json'), JSON.stringify(sweeps));
  for (const { id, step, changes } of sweeps) {
    // Compare each model with its own typical step. A slender fish moves
    // many more pixels per degree than a compact bird looking head-on.
    const sorted = [...changes].sort((a, b) => a - b);
    const tenthPercentile = sorted[sorted.length / 10];
    const median = sorted[sorted.length / 2];
    const peak = sorted.at(-1)!;
    const at = changes.indexOf(peak) * step;
    const seam = Math.max(changes[90 / step], changes[270 / step]);
    expect.soft(tenthPercentile, id + ' stalls between views').toBeGreaterThan(.001);
    expect.soft(seam / median, id + ' flips at a front or back view').toBeLessThan(3.5);
    expect.soft(peak / median, id + ' jumps at ' + at + '°').toBeLessThan(3.5);
  }
});
