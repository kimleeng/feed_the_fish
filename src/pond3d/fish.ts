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
    const eye = young ? 1.3 : 1.6;
    mesh.oval(32, 2.1 + 32 * sin(pitch), side * (young ? 4.1 : 5.45), eye, eye, .85, 0x321f1d, undefined, 4);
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
  // The domed shell has a shallow underside. Leave room for the legs to
  // sweep below its rim and keep the markings on the upper surface.
  mesh.surface(16, 24, (t, s) => {
    const r = sin(t * PI), z = r * sin(s * TAU), x = r * cos(s * TAU);
    const h = cos(t * PI);
    mesh.point(-9 + x * 39, h * (h > 0 ? 21 : 8) - 8, z * 30,
      186 + x * 117, 127 + z * 94, 0xffffff, h > 0 ? 1 : .72);
  });
  const head = 3 + 2 * sin(time * 2);
  mesh.oval(34, head, 0, 19, 10, 11, 0xffffff, [16,285,88,39], 12);
  for (const side of [1, -1]) {
    mesh.oval(43, head + 3.3, side * 8.6, 2.9, 2.8, 1.9, 0xd4ab60);
    mesh.oval(43.4, head + 3.5, side * 9.5, 2.1, 2.1, 1.7, 0x231e1a);
    mesh.oval(44, head + 4.4, side * 10.85, .6, .6, .45, 0xfff9da, undefined, 3);
    for (const end of [-1, 1]) {
      const beat = p.phase + (end * side > 0 ? 0 : PI);
      const root = end > 0 ? 13 : -29;
      const sweep = end * 9 + sin(beat) * 7;
      // Opposite feet recover together. Keep the shoulder underneath the shell.
      mesh.surface(9, 10, (t, s) => {
        const r = sin(PI * t) ** .45, across = cos(s * TAU) * r;
        const x = root + sweep * t + across * 8;
        const y = -8 - t * (8 + 4 * cos(beat)) + sin(s * TAU) * r * (6 - 3 * t);
        const z = 12 + 29 * t - across * sweep * .25;
        mesh.point(x, y, z * side, 246 + 15 * t + 10 * across, 282 + 42 * t);
      });
    }
  }
  return air;
}
