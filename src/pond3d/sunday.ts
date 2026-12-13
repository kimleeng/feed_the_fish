import type { Observer } from '../observers.ts';
import { smooth } from './movement.ts';
import { DOCK_POSITION } from '../thrower-art.ts';

export interface Promenade {
  people: readonly Observer[];
  releases: readonly number[];
}

// Stagger the response to a throw. Give someone approaching the dock a
// moment to notice it, then let the shoulders follow the glance.
export function noticeThrow(p: Observer, time: number, releases: readonly number[]) {
  let reaction = 0;
  // When the boy throws twice in succession, keep following the first
  // throw until the second has caught the walker's attention.
  for (const release of releases) {
    const t = time-release-.09-(p.id%4)*.047;
    reaction = Math.max(reaction,smooth(t/.46)*smooth((2.29-t)/.91));
  }
  const ahead = (DOCK_POSITION.x-p.x)*p.direction;
  const nearby = smooth((460-Math.abs(ahead))/187);
  const visible = p.state==='watching' ? 1 : smooth((ahead+65)/115);
  return nearby*visible*reaction;
}

// Fade the glance by distance as two walkers pass. The child has to be in
// front of the walker, in the same part of the path, and within earshot.
export function companion(p: Observer, people: readonly Observer[]) {
  let nearest = 0;
  for (const other of people) {
    if (other.age !== 'kid') continue;
    const ahead = (other.x-p.x)*p.direction;
    const near = smooth((175-ahead)/75)*smooth((ahead+12)/54)*smooth((80-Math.abs(other.y-p.y))/55);
    nearest = Math.max(nearest,near);
  }
  return nearest;
}
