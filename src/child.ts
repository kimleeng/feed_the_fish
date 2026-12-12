import type { Point, PondSimulation } from './simulation.ts';
import { DOCK_POSITION } from './thrower-art.ts';
import { releaseOrigin, THROW_MOTIONS, type ThrowAnimation } from './throws.ts';

let sheet: HTMLImageElement;
export function setChildArt(image: HTMLImageElement): void { sheet = image; }

type Ctx = CanvasRenderingContext2D;
// Atlas crops, with local pivots in source coordinates. Each sleeve has two
// overlapping pieces; the cap follows the shoulder and the cuff the wrist.
type Part = [number, number, number, number, number, number];
const hair: Part = [125, 0, 488, 447, 370, 419];
const coat: Part = [840, 8, 442, 490, 1060, 446];
const jeans: Part = [134, 501, 385, 523, 327, 1018];
const bag: Part = [599, 569, 245, 390, 763, 615];
const hand: Part = [947, 584, 215, 309, 1061, 736];
const shoulder: Part = [1259, 505, 174, 277, 1338, 589];
const forearm: Part = [1273, 709, 171, 187, 1352, 739];

function paint(ctx: Ctx, part: Part, x: number, y: number, angle: number, sx: number, sy = sx): void {
  const [left, top, w, h, px, py] = part;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(sx, sy);
  if (part === shoulder || part === forearm) {
    // Round each sewn joint in the local sleeve plane before rotation.
    ctx.beginPath();
    ctx.roundRect(left - px, top - py, w, h, part === shoulder ? [0, 0, 74, 74] : [70, 70, 30, 30]);
    ctx.clip();
  }
  ctx.drawImage(sheet, left, top, w, h, left - px, top - py, w, h);
  ctx.restore();
}

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

// Palm position (positive x on throwing side), coat lean, shoulder rise,
// and wrist pitch. Time is relative to release on the way up, then recovery.
export type Key = [time: number, x: number, y: number, lean: number, rise: number, pitch: number];
const ready: Key = [0, 40, -85, 0, 0, 0];
const windup: Record<ThrowAnimation, Key[]> = {
  toss: [ready, [.49, 37, -58, -2, -4, .45]],
  overhand: [ready, [.26, 47, -111, -3, -3, -.45], [.58, 34, -135, -5, -1, -1.12]],
  spread: [ready, [.3, 33, -76, -4, -4, .25], [.65, 65, -82, 2, -1, .14]],
};
const follow: Record<ThrowAnimation, Key> = {
  toss: [1.21, 61, -124, 9, 4, -.52],
  overhand: [1.24, 67, -107, 11, 0, .28],
  spread: [1.24, 74, -97, 10, 0, .23],
};
const releasePitch = { toss: -.24, overhand: -.68, spread: -.29 };

function keysFor(animation: ThrowAnimation): Key[] {
  const release = releaseOrigin(animation, 1);
  return [...windup[animation], [1, release.x - DOCK_POSITION.x, release.y - DOCK_POSITION.y,
    6, 3, releasePitch[animation]], follow[animation],
    [1.65, 38, -79, -1, -2, .22], [2, 40, -85, 0, 0, 0]];
}
const paths = { toss: keysFor('toss'), overhand: keysFor('overhand'), spread: keysFor('spread') };

// A nonuniform cubic Hermite spline keeps the hand, fingers and shoulders
// moving through release. The anchors use the flight simulator's exact pins.
export function poseAt(keys: Key[], t: number): number[] {
  let index = 0;
  while (index < keys.length - 2 && keys[index + 1][0] < t) index++;
  const left = keys[index], right = keys[index + 1];
  const before = keys[index - 1] ?? left, after = keys[index + 2] ?? right;
  const span = right[0] - left[0];
  const u = (t - left[0]) / span;
  return left.map((v, i) => {
    const m = before === left ? 0 : (right[i] - before[i]) / (right[0] - before[0]);
    const n = after === right ? 0 : (after[i] - left[i]) / (after[0] - left[0]);
    return mix(v, right[i], smooth(u)) + span * u * (1 - u) * ((1 - u) * m - u * n);
  });
}

// Solve two links in the vertical plane. Shorter projected reaches turn
// into the scene instead of dislocating the elbow behind the shoulder.
function sleeve(ctx: Ctx, start: Point, wrist: Point, bend: number): void {
  const dx = wrist.x - start.x, dy = wrist.y - start.y;
  const d = Math.hypot(dx, dy);
  const midX = start.x + .515 * dx, midY = start.y + .515 * dy;
  const offset = bend * Math.sqrt(Math.max(0, 22 ** 2 - (d / 2) ** 2)) / Math.max(1, d);
  const x = midX - dy * offset, y = midY + dx * offset;
  const a = Math.atan2(start.x - x, y - start.y);
  const b = Math.atan2(x - wrist.x, wrist.y - y);
  paint(ctx, forearm, x, y, b + .095, .097, Math.hypot(wrist.x - x, wrist.y - y) / 151);
  paint(ctx, shoulder, start.x, start.y, a + .082, .098, Math.hypot(x - start.x, y - start.y) / 165);
}

// Screen-right arm coordinates. Mirroring this local frame preserves the
// anatomical shoulder at each side while hands change roles between throws.
function arm(ctx: Ctx, side: number, origin: Point, palm: Point, pitch: number, carrying: boolean, swing: number): void {
  ctx.save();
  ctx.scale(side, 1);
  const x = palm.x * side, y = palm.y;
  const start = { x: origin.x * side, y: origin.y };
  const wrist = carrying ? { x, y } : { x: x - 6.8 * Math.cos(pitch), y: y - 6.8 * Math.sin(pitch) };
  sleeve(ctx, start, wrist, carrying ? -.27 : .7);
  if (carrying) paint(ctx, bag, x, y, swing, -.118, .118);
  else paint(ctx, hand, x, y, pitch + 1.18, .076, .076);
  ctx.restore();
}

interface Stance { time: number; side: number; changedAt: number; holding: number }
const stances = new WeakMap<PondSimulation, Stance>();

export function drawChild(ctx: Ctx, world: PondSimulation, reduced: boolean): Point {
  const action = world.currentThrow;
  const time = world.elapsed;
  const side = action?.facing ?? world.throwFacing;
  const loaded = action || world.handfuls > 0 ? 1 : 0;
  let stance = stances.get(world);
  if (!stance) {
    stance = { time, side, changedAt: -1, holding: loaded };
    stances.set(world, stance);
  }
  const dt = Math.max(0, time - stance.time);
  stance.time = time;
  if (side !== stance.side) {
    stance.side = side;
    stance.changedAt = action?.startedAt ?? time;
  }
  stance.holding = mix(stance.holding, loaded, 1 - Math.exp(-dt * 18));

  const age = action ? time - action.startedAt : 0;
  const motion = THROW_MOTIONS[action?.animation ?? 'toss'];
  const t = age <= motion.releaseDelay ? age / motion.releaseDelay :
    1 + (age - motion.releaseDelay) / (motion.duration - motion.releaseDelay);
  const [, reach, y, lean, rise, pitch] = action ? poseAt(paths[action.animation], t) : ready;
  const breath = reduced ? 0 : Math.sin(time * 2.45) * .85;
  const glance = reduced ? 0 : Math.sin(time * .92) * Math.cos(time * .46);
  // A change of direction passes the bag across the front of the coat.
  // Both hands tuck in briefly before the next arm reaches out.
  const turn = side * (smooth((time - stance.changedAt) / .16) * 2 - 1);
  const reachWeight = Math.abs(turn);
  const throwingSide = turn < 0 ? -1 : 1;
  const tilt = turn * (.024 + lean * .014) + glance * .017;
  const shoulderY = -97 - rise - breath;
  const shoulderX = 44 * Math.sin(tilt);
  const readyAmount = Math.max(stance.holding, smooth(t * 3));
  const idleWeight = 1 - smooth(t * 2) + smooth((t - 1.55) / .45);
  const palm = {
    x: turn * mix(35, reach, readyAmount),
    y: mix(-88, mix(-62, y, readyAmount) - idleWeight * breath * 1.6, reachWeight),
  };
  const swing = reduced ? 0 : Math.sin(time * 1.72) * .026;
  const pouch = { x: shoulderX - turn * (34 + 35 * swing),
    y: mix(-91, shoulderY + 27 + lean * .24, reachWeight) };
  const farShoulder = { x: shoulderX - 18 * throwingSide, y: shoulderY + lean * .18 };
  const nearShoulder = { x: shoulderX + 18 * throwingSide, y: shoulderY - lean * .35 };

  arm(ctx, -throwingSide, farShoulder, pouch, 0, true, swing + lean * .009);
  arm(ctx, throwingSide, nearShoulder, palm, mix(1.16, pitch, readyAmount), false, 0);
  paint(ctx, jeans, 0, 0, 0, .136, .136);
  paint(ctx, coat, 0, -55, tilt, .135, (-55 - shoulderY) / 319);
  paint(ctx, hair, 60 * Math.sin(tilt) + turn * 2, shoulderY - 10,
    tilt * .68 + turn * .06 + glance * .07, .139, .14);
  return palm;
}
