import type { PondSimulation } from '../simulation.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
import { THROW_MOTIONS } from '../throws.ts';
import type { Loom } from './mesh.ts';
import { feederHeight, feederPose } from './feeder-poses.ts';
import { drawPainting } from './cel.ts';
const { sin, cos } = Math;
const dock = DOCK_POSITION;

export function toddler(m: Loom, ground: Loom, w: PondSimulation, time: number, readyWeight: number) {
  const action = w.currentThrow;
  const carrying = w.handfuls > 0 && !w.machine.busy;
  const held = action ? w.elapsed < action.startedAt + THROW_MOTIONS[action.animation].releaseDelay : carrying;
  const lucky = !!(action ? action.lucky : w.nextThrow?.lucky);
  const cel = feederPose(action,w.elapsed,readyWeight,time);
  drawPainting(m,ground,dock.x,dock.y,feederHeight,1,cel);
  if (held) {
    // Keep the loose crumbs on top of the paint until the physics release.
    // The seed stays fixed through the wind-up, including queued throws.
    m.place(cel.palm.x,cel.palm.y,1,0);
    const seed = action?.id ?? (w.lastThrow?.id ?? -1)+1;
    for (let i=0;i<4;i++) {
      const a = 2.4*i+seed*3.1, radius = Math.sqrt(i)*1.47;
      const x = radius*cos(a), y = 2.3+radius*sin(a)*.58;
      m.oval(x,y,2,1.42,1.38,1.1,lucky && i===0 ? 0xffec6a : i%2 ? 0xbd661d : 0xe59a33,undefined,4);
      m.oval(x-.35,y+.82,2.85,.56,.4,.48,0xffdb86,undefined,3);
    }
  }
  return cel.palm;
}
