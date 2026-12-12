import { fishSurfaceAmount } from '../eating.ts';
import { turtleSurfaceAmount } from '../turtle.ts';
import type { Animal } from '../simulation.ts';
import { Loom } from './mesh.ts';
import { LENGTHS, perspective, TAU, type Stroke } from './movement.ts';

const { sin, cos, PI } = Math;
const rows = [65, 153, 239, 319];

export function carp(mesh: Loom, a: Animal, p: Stroke, time: number) {
  const size = LENGTHS[a.profile.id] * perspective(a.y);
  const young = a.profile.id === 'minnow';
  const row = young ? 3 : a.profile.id === 'carp' ? 2 : a.id % 2;
  const v = rows[row];
  const surfacing = fishSurfaceAmount(a);
  const idling = a.idle ? a.idle.elapsed / a.idle.duration : 0;
  const weight = sin(PI * idling) ** 2;
  const habit = a.idle?.habit;
  const dive = (habit === 'dip' || habit === 'bottom-nose') ? weight : 0;
  const flick = habit === 'tail-flick' ? weight * sin(idling * TAU * 3) : 0;
  const pitch = .42 * surfacing - dive * .24;
  const depth = (1 - surfacing) * ((young ? 12 : 9) + (a.id * 13 % 16)
    + 3.2 * sin(time * .71 + a.phase) + dive * 12);
  mesh.use('fish-carp', 380, 380);
  // Depth changes the light reaching the fish. Compensate for parallax
  // so the fish continues to meet the food at the simulation's bite point.
  mesh.place(a.x, a.y - depth, size / 100, p.heading, -depth - size * .116 * surfacing);
  const power = p.power * (1 - surfacing * .84);
  const curve = (x: number) => {
    const k = (.46 - x / 100);
    return k * k * (18 * p.bend + 8 * flick + 9.5 * power * sin(p.phase * 2.2 - k * 5));
  };
  const extent = young ? 8 : 10.4;
  // A single wave travels through the peduncle and both lobes of the
  // caudal fin. The centre of mass stays comparatively quiet.
  mesh.surface(young ? 9 : 15, 10, (t, s) => {
    const x = t * 70 - 30, theta = TAU * s;
    const r = Math.pow(sin(PI * t), .52) * (.48 + .85 * t);
    const y = r * cos(theta);
    const u = (young ? 111 : 102) + t * (young ? 170 : 196);
    mesh.point(x * cos(pitch), x * sin(pitch) + y * extent, curve(x) + r * extent * .72 * sin(theta),
      u, v - y * (young ? 11 : 18), 0xffffff, 1 + .095 * y);
  });
  mesh.surface(6, 6, (t, s) => {
    const h = 2 * s - 1;
    const x = -26 - t * (17 + 16 * h * h);
    const width = (young ? 7.7 : 12) * (t * .91 + .14);
    mesh.point(x * cos(pitch), x * sin(pitch) + width * h, curve(x),
      92 - t * (42 + h * h * 37), v - h * (2 + 22 * t), 0xfffbea);
  });
  const fan = habit === 'fin-fan' ? weight * sin(idling * TAU * 3) * .42 : 0;
  for (const side of [-1, 1]) {
    const spread = 1 + .13 * sin(p.phase + .5) + fan;
    mesh.surface(4, 3, (t, s) => {
      const x = 16 - 16 * t + (s - .5) * 8 * sin(PI * t);
      mesh.point(x, -2 - 2 * t + x * sin(pitch), curve(x) + side * (5 + t * 11 * spread),
        363 - t * 46, v - 13 + 26 * t + (s - .5) * 12, 0xffecc9);
    });
    if (!young) {
      mesh.oval(32, 2.3 + 32 * sin(pitch), side * 5.75, 1.6, 1.7, .85, 0x321f1d, undefined, 3);
    }
  }
  if (surfacing > .05) {
    const open = .5 + .5 * sin(time * 16);
    mesh.oval(39, 39 * sin(pitch), 0, 2.3, 2 + open, 3.3, 0xffbc68, undefined, 4);
    mesh.oval(40, 40 * sin(pitch) + 1, 0, 1.7, open * 1.5, 2.6, 0x643a2c, undefined, 4);
  }
  return surfacing;
}

export function turtle(mesh: Loom, a: Animal, p: Stroke, time: number, debug: boolean) {
  const air = turtleSurfaceAmount(a);
  if (!debug && !air) return;
  const d = debug ? 4 : 42 * (1 - air);
  mesh.place(a.x, a.y - d, LENGTHS['musk-turtle'] * perspective(a.y) / 100, p.heading, -d);
  mesh.use('fish-turtle', 380, 380);
  mesh.surface(12, 16, (t, s) => {
    const r = sin(t * PI), z = r * sin(s * TAU), x = r * cos(s * TAU);
    mesh.point(-9 + x * 39, cos(t * PI) * 21 - 8, z * 30, 188 + x * 118, 127 + z * 94);
  });
  for (const side of [1, -1]) for (const end of [-1, 1]) {
    const paddle = sin(p.phase + (end * side > 0 ? 0 : PI)) * 4;
    mesh.oval(23 * end + paddle, -7, side * 24, 8, 6, 13, 0xffffff, [232,278,34,41]);
  }
  mesh.oval(34, 3 + 2 * sin(time * 2), 0, 19, 10, 11, 0xffffff, [16,285,88,39], 9);
  return air;
}
