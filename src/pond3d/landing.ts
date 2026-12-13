import type { Animal, Point } from '../simulation.ts';
import { SWAN_RAMP_SECONDS, swanCruiseTime } from '../swan.ts';
import { TILT } from './movement.ts';

// Water speeds are along the keel, in the same units as swimming. The
// direction's projection converts that distance to a length on the map.
export interface Glide {
  elapsed: number;
  duration: number;
  entry: number;
  exit: number;
  projection: number;
}

// The first part of the slide sheds most of the speed. Integrating the
// quadratic drag curve keeps the same run-out even on a partial frame.
export function glideDistance(g: Glide, time: number) {
  const t = time / g.duration;
  return time * (g.exit + (g.entry - g.exit) * (1 - t + t*t/3));
}

export function planLanding(a: Animal, to: Point, flightSeconds: number) {
  const dx = to.x - a.x, dy = to.y - a.y;
  const range = Math.hypot(dx, dy);
  const projection = range / Math.hypot(dx, dy / TILT);
  const id = a.profile.id;
  const swan = id === 'swan';
  const [seconds, entry] = swan ? [.86, 178] : id === 'duck' ? [.39, 138]
    : id === 'gull' ? [.31, 132] : [.34, 110];
  const glide: Glide = { elapsed: 0, duration: seconds, entry, exit: swan ? a.profile.speed * .48 : 0, projection };
  const contact = entry * projection;

  // The visiting swan touches down at its chosen patch of open water.
  // Keep its full cruising speed until the flare, then coast beyond it.
  if (swan) {
    const cruise = a.profile.flight!.speed;
    const brake = SWAN_RAMP_SECONDS.arrival;
    const duration = (range + (cruise - contact) * brake / 2) / cruise;
    return { duration, climb: 0, brake, cruise, contact, glide };
  }

  // A food flight includes the slide in both its distance and time budget.
  // Each smooth speed ramp covers the average of its two end speeds.
  const duration = flightSeconds - seconds;
  const climb = Math.min(.28, duration * .4);
  const brake = Math.min(.32, duration * .4);
  const air = range - glideDistance(glide, seconds) * projection;
  const cruise = (air - contact * brake / 2) / (duration - (climb + brake) / 2);
  return { duration, climb, brake, cruise, contact, glide };
}

export type Landing = ReturnType<typeof planLanding>;

export function airborneDistance(plan: Landing, time: number) {
  const { climb, brake, duration, cruise, contact } = plan;
  const slowing = Math.max(0, time - (duration - brake));
  return cruise * swanCruiseTime(time, climb) - (cruise - contact) * swanCruiseTime(slowing, brake);
}
