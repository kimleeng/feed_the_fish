import type { Animal, Point } from '../simulation.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
import type { ThrowAnimation } from '../throws.ts';

// One viewing angle for the entire garden. Animals steer in the horizontal XZ
// plane. Only positions and legacy headings in the game state use screen space.
export const TILT = .44;
export const UP = Math.sqrt(1 - TILT * TILT);
export const TAU = Math.PI * 2;
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const mix = (x: number, y: number, t: number) => x + (y - x) * t;
export function smooth(x: number) { const t = clamp(x); return t * t * (3 - 2 * t); }
export const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const bearing = (angle: number) => Math.atan2(Math.sin(angle) / TILT, Math.cos(angle));
export const project = (angle: number) => Math.atan2(Math.sin(angle) * TILT, Math.cos(angle));
export const perspective = (y: number) => clamp(1 + .00056 * (y - 750), .62, 1.06);

export const LENGTHS: Record<string, number> = {
  swan: 132, duck: 57, gull: 53, coot: 44, koi: 59, carp: 51, minnow: 32, 'musk-turtle': 27,
};

// Leave room for the shoulders and neck to anticipate the turn before
// accelerating into flight. A departing swan can be facing the wrong bank.
export function launch(a: Animal, to: Point) {
  const from = bearing(a.heading);
  const target = Math.atan2((to.y - a.y) / TILT, to.x - a.x);
  const arc = delta(from, target);
  return { from, arc, delay: Math.abs(arc) * (a.profile.id === 'swan' ? .61 : .215) };
}

// Preserve angular momentum through changes of target. Slow forward progress
// while turning so the nose follows the course, including at the bank.
export function steer(a: Animal, desired: number, speed: number, limit: number, dt: number) {
  const heading = bearing(a.heading);
  const error = delta(heading, bearing(desired));
  const inertia = a.profile.id === 'swan' ? .24 : a.profile.kind === 'bird' ? .15 : .095;
  const rate = Math.min(limit, a.profile.id === 'minnow' ? 7 : 4.6);
  const v = a.yawSpeed ?? 0;
  const goal = clamp(error / inertia, -rate, rate);
  a.yawSpeed = mix(v, goal, -Math.expm1(-dt * 3 / inertia));
  const next = heading + (v + a.yawSpeed) * .5 * dt;
  a.heading = project(next);
  const drive = speed * (.12 + .88 * smooth(1 - Math.abs(error) / 2.45));
  a.forwardSpeed = mix(a.forwardSpeed ?? 0, drive, -Math.expm1(-dt / inertia));
  return a.forwardSpeed * Math.hypot(Math.cos(next), Math.sin(next) * TILT);
}

// The wrist rig and the simulation use the same release pin, even when a
// display frame straddles the release time.
export function release(animation: ThrowAnimation, facing: number): Point {
  // The right hand opens beside the head before the arm sweeps across
  // the chest. The follow-through carries a leftward throw across the body.
  const [x, height] = animation === 'overhand' ? [26, 85] : animation === 'spread' ? [34, 62] : [26, 68];
  return { x: DOCK_POSITION.x + (facing < 0 ? 20 : x), y: DOCK_POSITION.y - height };
}

export interface Stroke {
  phase: number; power: number; bend: number; heading: number;
}
export class Swimming {
  private states = new WeakMap<Animal, Stroke>();

  get(a: Animal) {
    let pose = this.states.get(a);
    if (!pose) {
      pose = { phase: a.phase, power: 0, bend: 0, heading: bearing(a.heading) };
      this.states.set(a, pose);
    }
    return pose;
  }

  advance(a: Animal, dt: number) {
    if (dt <= 0) return;
    const pose = this.get(a);
    const heading = bearing(a.heading);
    const turn = delta(pose.heading, heading);
    pose.heading = heading;
    pose.bend = mix(pose.bend, clamp(turn / dt / 3, -1, 1), -Math.expm1(-dt * 7));
    const pace = a.moving ? clamp((a.forwardSpeed ?? 0) / a.profile.speed, 0, 1.4) : 0;
    // A kick lasts part of a glide. The rest is a quiet drift, with no
    // metronomic wagging while waiting or chewing.
    pose.phase += dt * TAU * (.31 + .48 * pace + (a.profile.id === 'minnow' ? .45 : 0));
    const kick = smooth((Math.cos(pose.phase) + .62) / 1.45);
    pose.power = mix(pose.power, Math.sqrt(pace) * (.16 + .84 * kick), -Math.expm1(-dt * 10));
  }
}
