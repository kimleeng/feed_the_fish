import type { Animal } from './simulation.ts';
import { fishSurfaceAmount } from './eating.ts';
import { turtleSurfaceAmount } from './turtle.ts';

type Brush = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const DEPTH = .79;
const HEIGHT = Math.sqrt(1 - DEPTH * DEPTH);

let carpSheet: HTMLImageElement;
let turtleSheet: HTMLImageElement;

export function setFishArt(carp: HTMLImageElement, turtle: HTMLImageElement): void {
  carpSheet = carp;
  turtleSheet = turtle;
}

// Sheet crop and articulation point in original image coordinates.
type Part = [x: number, y: number, w: number, h: number, pivotX: number, pivotY: number];
function paint(c: Brush, sheet: HTMLImageElement, part: Part, x: number, y: number,
  width: number, height: number, angle: number, flip = false): void {
  const [u, v, w, h, px, py] = part;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(width / w, (flip ? -height : height) / h);
  c.drawImage(sheet, u, v, w, h, u - px, v - py, w, h);
  c.restore();
}
function fishPose(a: Animal, time: number, heading: number, phase: number, reduced: boolean) {
  const rise = fishSurfaceAmount(a);
  const idle = reduced ? null : a.idle;
  const t = idle ? idle.elapsed / idle.duration : 0;
  const weight = idle ? Math.sin(t * Math.PI) ** 2 * a.habitIntensity : 0;
  const habit = idle?.habit;
  const depth = habit === 'bottom-nose' ? weight : habit === 'dip' ? .65 * weight : 0;
  const fan = habit === 'fin-fan' ? weight * Math.sin(t * 3 * TAU) : 0;
  const flick = habit === 'tail-flick' ? weight * Math.sin(t * TAU * 4) : 0;
  const wiggle = habit === 'shimmy' ? weight * Math.sin(t * TAU * 3) : 0;
  const amplitude = reduced ? .24 : (1 - rise * .75) * (habit === 'linger' ? 1 - weight * .7 : 1);
  // Undo the screen foreshortening to recover the yaw in the pond plane,
  // then pitch the backbone up for a bite or down to nose the bottom.
  const yaw = Math.atan2(Math.sin(heading) / DEPTH, Math.cos(heading))
    + amplitude * .071 * Math.sin(phase + .3) + wiggle * .12;
  const pitch = .6 * rise - .36 * depth;
  const x = Math.cos(yaw) * Math.cos(pitch);
  const y = Math.sin(yaw) * Math.cos(pitch) * DEPTH - HEIGHT * Math.sin(pitch);
  const length = Math.hypot(x, y);
  const angle = Math.atan2(y, x);
  const size = a.profile.size / 80;
  const height = a.profile.id === 'minnow' ? .73 : a.profile.id === 'carp' ? 1.07 : 1;
  const bob = reduced ? 0 : .7 * Math.sin(time * 1.45 + a.phase);
  const lift = (bob + depth * 10 - rise * 4) * size;
  const spread = .91 + .14 * Math.sin(phase + 2.2) + .43 * fan;
  const bend = .15 * amplitude * Math.sin(phase - 1.4) + .12 * flick;
  const tail = .51 * amplitude * Math.sin(phase - 2.35) + .34 * flick;
  // Compress the trunk as it points at the viewer, leaving the round snout readable.
  const axial = Math.hypot(length, .5 * (1 - length));
  return { rise, depth, size, angle, axial, height, lift, spread, bend, tail };
}

// Sunlit tangerine, marigold, bronze, and the shorter, fine-finned fry.
type Carp = { trunk: Part; fan: Part; fin: Part };
const carpParts: Carp[] = [
  { trunk: [320, 124, 682, 172, 657, 216], fan: [19, 114, 299, 227, 306, 215], fin: [1018, 148, 216, 138, 1210, 170] },
  { trunk: [320, 413, 682, 172, 657, 503], fan: [19, 401, 299, 219, 306, 503], fin: [1018, 437, 216, 138, 1210, 461] },
  { trunk: [320, 705, 682, 172, 657, 793], fan: [19, 696, 299, 216, 306, 793], fin: [1018, 728, 216, 138, 1210, 753] },
  { trunk: [384, 991, 564, 126, 666, 1055], fan: [68, 974, 250, 162, 306, 1055], fin: [1038, 1008, 160, 102, 1178, 1031] },
];
const shell: Part = [140, 78, 908, 690, 616, 421];
const head: Part = [20, 908, 356, 201, 74, 1019];
const gulp: Part = [395, 872, 312, 236, 441, 1030];
const foreleg: Part = [730, 879, 218, 253, 798, 946];
const hindleg: Part = [990, 866, 234, 284, 1158, 936];

function colors(a: Animal): Carp {
  return carpParts[a.profile.id === 'minnow' ? 3 : a.profile.id === 'carp' ? 2 : a.id % 3 === 1 ? 1 : 0];
}

function nibble(a: Animal): number {
  if (!a.meal) return 0;
  const period = a.profile.id === 'koi' ? .7 : a.profile.id === 'carp' ? .48 : a.profile.id === 'minnow' ? .24 : .9;
  return (.5 + .5 * Math.cos((a.meal.duration - a.chewLeft) * TAU / period)) * Math.min(1, a.chewLeft / .16);
}

function carp(c: Brush, a: Animal, time: number, heading: number, phase: number, reduced: boolean): void {
  const { rise, depth, size, angle, axial, height, lift, spread, bend, tail } = fishPose(a, time, heading, phase, reduced);
  const { trunk, fan, fin } = colors(a);
  c.globalAlpha *= 1 - .38 * depth;
  c.translate(0, lift);
  c.rotate(angle);
  c.scale(size * axial, size * height);
  // A travelling beat through the tail stalk, with a delayed swing of the fork.
  c.save();
  c.translate(-21, 0);
  c.rotate(bend);
  paint(c, carpSheet, fan, -3, 0, 41, 25 + 4 * Math.cos(phase), tail);
  c.restore();

  // The farther fin recedes behind the fish as the near fin fans out.
  paint(c, carpSheet, fin, 9, -4, 20, 11, .38 * (spread - 1), true);
  paint(c, carpSheet, fin, 3, -5, 23, 8, .14 + .3 * bend, true);
  paint(c, carpSheet, trunk, 0, 0, 79, 20, 0);
  paint(c, carpSheet, fin, 14, 4, 19, 11, .46 * (1 - spread) - .18 * rise);
}

function turtle(c: Brush, a: Animal, time: number, heading: number, phase: number, reduced: boolean): void {
  c.scale(a.profile.size / 100, a.profile.size / 100);
  c.rotate(heading);
  c.scale(1 - .12 * Math.sin(heading) ** 2, 1);
  for (const side of [-1, 1]) {
    const sweep = (reduced ? .12 : .49) * side * Math.sin(phase);
    c.save();
    c.scale(1, side);
    paint(c, turtleSheet, foreleg, 9, 14, 24, 27, sweep - .18);
    paint(c, turtleSheet, hindleg, -26, 12, 24, 28, .12 - sweep);
    c.restore();
  }
  paint(c, turtleSheet, shell, -6, 0, 80, 57, 0);
}

// A painted sliver of the actual nose lifts above the reflection layer.
// Keep the cut attached to the same trunk landmark as the submerged mouth.
function lips(c: Brush, a: Animal): void {
  const [x, y, w, h, px, py] = colors(a).trunk;
  const jaw = nibble(a);
  const start = x + w * .91;
  c.drawImage(carpSheet, start, y, w * .09, h,
    (start - px) / w * 79, (y - py) / h * 20 - jaw, 7.11 + jaw * 3, 20 + jaw * 2);
}

function turtleNeck(c: Brush, a: Animal, time: number, heading: number, reduced: boolean): void {
  const bite = nibble(a);
  const stretch = reduced ? 0 : Math.sin(time * 2 + a.phase) * 1.65;
  const reach = 20 + stretch + bite * 2;
  c.translate(Math.cos(heading) * reach, Math.sin(heading) * reach - 4 * turtleSurfaceAmount(a));
  const open = bite > .54;
  paint(c, turtleSheet, open ? gulp : head, 0, 0, 33, open ? 23 : 19, heading - .12 * bite);
  c.translate(Math.cos(heading) * 17, Math.sin(heading) * 17);
}

export function drawFish(c: Brush, a: Animal, time: number, heading: number, phase: number, reduced: boolean): void {
  c.save();
  if (a.profile.kind === 'turtle') {
    c.save();
    c.scale(a.profile.size / 100, a.profile.size / 100);
    turtleNeck(c, a, time, heading, reduced);
    c.restore();
    turtle(c, a, time, heading, phase, reduced);
  } else carp(c, a, time, heading, phase, reduced);
  c.restore();
}

export function drawSnout(c: Brush, a: Animal, time: number, heading: number, phase: number, reduced: boolean): void {
  const musk = a.profile.kind === 'turtle';
  if (!musk && !a.meal) return;
  const rise = musk ? turtleSurfaceAmount(a) : fishSurfaceAmount(a);
  if (rise <= 0) return;
  const age = a.meal ? a.meal.duration - a.chewLeft : 0;
  c.save();
  if (musk) {
    c.scale(a.profile.size / 100, a.profile.size / 100);
    turtleNeck(c, a, time, heading, reduced);
  } else {
    const { angle, axial, height, size, lift } = fishPose(a, time, heading, phase, reduced);
    c.globalAlpha *= rise;
    c.translate(0, lift);
    c.scale(size, size);
    c.save();
    c.rotate(angle);
    c.scale(axial, height);
    lips(c, a);
    c.restore();
    c.translate(Math.cos(angle) * 38 * axial, Math.sin(angle) * 38 * axial);
  }
  const cycle = reduced ? 0 : (age / .84) % 1;
  const radius = musk ? 15 : 10;
  c.lineWidth = 1.7;
  c.beginPath(); c.ellipse(0, 3, radius, radius * .32, 0, -.33, Math.PI + .33);
  c.strokeStyle = '#fff9ccdb'; c.stroke();
  c.globalAlpha *= .78 * (1 - cycle);
  c.beginPath(); c.ellipse(0, 3, radius + cycle * 28, (radius + cycle * 28) * .38, 0, 0, TAU);
  c.stroke();
  c.restore();
}
