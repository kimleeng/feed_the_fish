import { observerHeight, walkingCycleDistance } from './observer-art.ts';
import { pathY, watchPathY, type Observer } from './observers.ts';
import { pathBlend } from './walking.ts';

const tau = 2 * Math.PI;
const mod = (x: number) => x - Math.floor(x);

// The crowd's stride clock measures distance in the original garden artwork.
// The new figures take shorter steps. Use the same ground travel so a change
// of pace never pushes a planted shoe along the path.
const lengths = {
  adult: [36, 34, 31, 37, 39, 35],
  kid: [43, 40, 45, 41, 43, 46],
};

export function visitorStep(p: Observer, height = observerHeight(p), strideScale = 1) {
  const scale = height / 100;
  const length = lengths[p.age][p.look]*strideScale;
  const travel = (p.stride - 1) * .25 * walkingCycleDistance(p) / scale;
  const cycle = mod(.25 + travel / length);
  const walking = p.state !== 'watching' && p.velocity > 0;
  const stop = p.state === 'walking' ? null : p.stop;
  // Gather the feet over the last half-step, or lead out from rest.
  const effort = walking ? (stop ? pathBlend(Math.abs(p.x - stop.x) / (length * scale * .36)) : 1) : 0;
  const child = p.age === 'kid';
  const low = .5 + .5 * Math.cos(2 * tau * (cycle - .055));
  const hipHeight = (child ? 40 : 47) - low * effort * (child ? 2.2 : 1.65);
  const stride = Math.cos(tau * (cycle - .025)) * effort;
  const laneAt = (x: number) => stop ? watchPathY(x, p.lane, stop) : pathY(x, p.lane);
  const grade = walking ? (laneAt(p.x + 2) - laneAt(p.x - 2)) * .25 * p.direction : 0;
  const tangent = 1 / Math.hypot(1, grade);

  function foot(side: number) {
    const t = mod(cycle + (side < 0 ? .5 : 0));
    // Double support either side of contact. The swinging foot accelerates
    // through the passing position and slows again before heel strike.
    const swing = Math.max(0, (t - .58) / .42);
    const reach = (.29 - t + pathBlend(swing)) * length * effort;
    const dx = tangent * reach;
    const dy = walking ? (laneAt(p.x + dx * scale * p.direction) - laneAt(p.x)) / scale : 0;
    const lift = (child ? 4.7 : 3.8) * Math.sin(swing * Math.PI) ** 2 * effort;
    const pitch = (-.13 * (1 - pathBlend(t / .1)) + .4 * pathBlend((t - .45) / .22)
      - .53 * pathBlend((t - .67) / .29)) * effort;
    return { dx, dy, lift, pitch };
  }
  return { scale, cycle, stride, effort, hipHeight, near: foot(1), far: foot(-1) };
}

export type VisitorStep = ReturnType<typeof visitorStep>;
