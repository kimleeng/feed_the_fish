import { DOCK_POSITION } from '../thrower-art.ts';
import { THROW_MOTIONS, type ThrowAnimation, type ThrowEvent } from '../throws.ts';

// Each pose is a complete painting. Register the cupped palm relative to
// the midpoint between the boots, in pixels of the original painting.
export const feederHeight = 105;
const sheets = {
  rest: { height: 474, hand: [[78,180],[78,180],[87,170],[77,158],[83,147],
    [92,292],[91,309],[96,288],[96,311],[79,309]] },
  toss: { height: 466, hand: [[95,284],[86,288],[93,172],[66,133],[127,187],
    [129,281],[111,339],[111,383],[91,347],[90,286]] },
  high: { height: 476, hand: [[101,272],[74,324],[76,377],[51,383],[69,429],
    [64,467],[101,429],[121,350],[113,222],[91,265]] },
  sweep: { height: 460, hand: [[88,278],[84,266],[81,215],[102,199],[128,244],
    [132,308],[106,355],[115,388],[104,335],[82,286]] },
  left: { height: 468, hand: [[102,388],[98,339],[66,349],[46,307],[45,267],
    [81,211],[90,199],[73,253],[85,314],[111,238]] },
} as const;

function drawings(sheet: keyof typeof sheets) {
  const {height,hand} = sheets[sheet];
  const scale = feederHeight / height;
  return hand.map(([x,y],i) => {
    const start = (i%5)*352, top = Math.floor(i/5)*512;
    const lifted = (sheet==='toss' || sheet==='sweep') && i===7 || sheet==='high' && i>=5 && i<=7;
    const feet = sheet==='sweep' ? 50 : sheet==='rest' || sheet==='toss' ? 40 : 45;
    return {
      plate: 'dock-'+sheet, width: 1760, height: 1024, start, end:start+352,
      top, bottom:top+512, axis:start+160, sole:top+502, stature:height,
      contacts: [[start+160-feet,top+502,lifted ? .44 : 1],
        [start+160+feet,top+502,sheet==='left' && i===3 ? .44 : 1]] as const,
      palm: { x: DOCK_POSITION.x+x*scale, y: DOCK_POSITION.y-y*scale },
    };
  });
}
const rest = drawings('rest'), toss = drawings('toss'), high = drawings('high');
const sweep = drawings('sweep'), left = drawings('left');
const launch = { toss:toss[6], overhand:high[5], spread:sweep[5] };

// Both directions use his right hand. The arm crosses the chest on the
// follow-through to the left without switching the pouch to the other hand.
export function release(animation: ThrowAnimation) {
  return {...launch[animation].palm};
}

type Pose = typeof rest[number];
type Exposure = readonly [at:number, drawing:Pose];
const windup: Record<ThrowAnimation, Exposure[]> = {
  toss: [[0,toss[1]],[.064,toss[2]],[.122,toss[3]],[.177,toss[4]],[.224,toss[5]]],
  overhand: [[0,high[0]],[.071,high[1]],[.155,high[2]],[.249,high[3]],[.368,high[4]]],
  spread: [[0,sweep[0]],[.068,sweep[1]],[.134,sweep[2]],[.202,sweep[3]],[.268,sweep[4]]],
};
// Recovery times are fractions of the time between release and the next
// possible throw. Linger at full extension before settling back to ready.
const follow: Record<ThrowAnimation, Exposure[]> = {
  toss: [[.13,toss[7]],[.4,toss[8]],[.61,toss[9]],[.81,rest[7]]],
  overhand: [[.12,high[6]],[.31,high[7]],[.54,high[8]],[.72,high[9]],[.88,rest[7]]],
  spread: [[.13,sweep[6]],[.28,sweep[7]],[.48,sweep[8]],[.67,sweep[9]],[.85,rest[7]]],
};
const across: Exposure[] = [[.1,left[1]],[.22,left[2]],[.35,left[3]],[.52,left[4]],[.66,left[5]],[.78,left[7]],[.92,rest[7]]];

function held(exposures: Exposure[], time: number, fallback: Pose) {
  let pose = fallback;
  for (const [at,drawing] of exposures) {
    if (time < at) break;
    pose = drawing;
  }
  return pose;
}

function throwing(action: ThrowEvent, elapsed: number) {
  const {animation, startedAt, facing} = action;
  const {releaseDelay, duration} = THROW_MOTIONS[animation];
  const leave = startedAt + releaseDelay;
  if (elapsed < leave) return held(windup[animation],elapsed-startedAt,rest[7]);
  const t = (elapsed-leave)/(duration-releaseDelay);
  if (facing<0 && animation==='overhand' && t>=.08 && t<.18) return left[0];
  return held(facing<0 ? across : follow[animation], t, launch[animation]);
}

const empty: Exposure[] = [[2.3,rest[1]],[2.65,rest[2]],[3.6,rest[1]],[4,rest[0]],
  [6.8,rest[3]],[7.28,rest[4]],[8.1,rest[3]],[8.5,rest[0]],[10.8,left[6]],[11.3,left[5]],[12,left[6]],[12.35,rest[0]]];
const ready: Exposure[] = [[2.1,rest[8]],[2.6,rest[9]],[3.3,rest[8]],[3.72,rest[7]],[6.3,left[8]],[7.1,rest[7]]];

export function feederPose(action: ThrowEvent | null, elapsed: number, readyWeight: number, time: number) {
  if (action) return throwing(action,elapsed);
  if (readyWeight <= 0) return held(empty,time%13.8,rest[0]);
  if (readyWeight < .4) return rest[5];
  if (readyWeight < .77) return rest[6];
  return held(ready,time%9.4,rest[7]);
}
