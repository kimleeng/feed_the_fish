import type { Observer } from '../observers.ts';
import { smooth } from './movement.ts';
import { DOCK_POSITION } from '../thrower-art.ts';

// Only visitors who have stopped turn their attention to a throw.
export function noticeThrow(p: Observer, time: number, releases: readonly number[]) {
  if (p.state!=='watching') return 0;
  let reaction = 0;
  // When the boy throws twice in succession, keep following the first
  // throw until the second has caught the walker's attention.
  for (const release of releases) {
    const t = time-release-.09-(p.id%4)*.047;
    reaction = Math.max(reaction,smooth(t/.46)*smooth((2.29-t)/.91));
  }
  return smooth((460-Math.abs(DOCK_POSITION.x-p.x))/187)*reaction;
}
