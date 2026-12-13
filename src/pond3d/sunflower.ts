import { observerHeight, walkingCycleDistance } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import { gesture } from '../observer-idles.ts';
import type { Loom } from './mesh.ts';
import { companion, noticeThrow, type Promenade } from './sunday.ts';
import { shadow } from './water.ts';

// Both plates are 1536 × 1024. Keep the entire painting on a single plane.
// The pins below are in source pixels: waist axis, ground level and boot contacts.
type Contact = [x: number, y: number, weight: number];
function cel(plate: 'sunflower-step' | 'sunflower-turn', index: number,
  axis: number, sole: number, crown: number, left: Contact, right: Contact) {
  const edges = index < 5 ? [0,326,604,936,1232,1536] : [0,296,605,904,1220,1536];
  const column = index % 5;
  return { plate, axis, sole, crown, contacts: [left,right], start: edges[column], end: edges[column+1] };
}
const step = 'sunflower-step', turn = 'sunflower-turn';
export const sunflowerCels = {
  land:     cel(step,3,1077,476,11,[1002,471,.49],[1135,475,1]),
  roll:     cel(step,0,168,478,11,[115,471,.45],[170,477,1]),
  pass:     cel(turn,1,476,481,12,[455,480,1],[476,481,.78]),
  lift:     cel(step,1,471,478,11,[410,477,1],[514,453,.17]),
  reach:    cel(step,2,776,475,11,[685,475,1],[869,470,.69]),
  cross:    cel(turn,3,1090,481,11,[1069,473,.65],[1093,481,1]),
  extend:   cel(turn,2,781,480,12,[693,479,1],[883,470,.48]),
  glance:   cel(turn,4,1377,480,12,[1317,474,.58],[1454,480,1]),
  gather:   cel(turn,5,170,1007,527,[107,988,.45],[197,1006,1]),
  pivot:    cel(turn,6,464,1005,528,[445,1004,.47],[471,998,1]),
  turn:     cel(turn,7,761,1006,527,[733,1001,.78],[756,1005,1]),
  settle:   cel(turn,8,1069,1007,527,[1051,1006,1],[1078,1006,1]),
  upright:  cel(step,7,761,1010,526,[744,1008,1],[771,1009,1]),
  watch:    cel(step,8,1057,1010,526,[1044,1009,1],[1070,1009,1]),
  lean:     cel(step,9,1362,1010,526,[1352,1009,1],[1378,1009,1]),
  release:  cel(step,6,466,1009,527,[438,1002,.59],[467,1008,1]),
  depart:   cel(step,5,161,1010,526,[117,1009,.69],[189,1008,1]),
  resume:   cel(step,4,1375,476,11,[1341,475,.68],[1395,475,1]),
};

type Drawing = keyof typeof sunflowerCels;
// Exposures are fractions of a pair of steps. On the way to the water the
// last long stride goes straight into the turn, without closing the skirt.
const cycle: readonly [number, Drawing][] = [
  [5,'land'], [8,'roll'], [12,'pass'], [15,'lift'], [21,'reach'],
  [24,'gather'], [27,'cross'], [30,'extend'],
];
const strideLength = .53; // in figure heights

function watchingPose(p: Observer, still: boolean, notice: number): Drawing {
  if (still) return 'upright';
  const elapsed = p.watchDuration - p.watchRemaining;
  // The hem finishes its swing after the shoes meet. Keep the three
  // quiet poses on their original 18-frame holds at 30 frames/second.
  if (elapsed < .38) return 'settle';
  if (elapsed < .98) return 'upright';
  if (elapsed < 1.58) return 'watch';
  if (elapsed < 2.21) return 'lean';
  if (elapsed < 2.62) return 'watch';
  const g = gesture(p, false);
  const attention = Math.max(notice, g.lean, Math.abs(g.look));
  if (p.watchRemaining < .25 && !p.idle) return 'upright';
  if (p.watchRemaining < .55 && !p.idle && attention > .22) return 'watch';
  return attention > .76 ? 'lean' : attention > .22 ? 'watch' : 'upright';
}

function hold(pose: Drawing, offset = 0) { return {pose,offset}; }

export function sunflowerFrame(p: Observer, still: boolean, notice = 0, nearby = false) {
  if (p.state === 'watching') {
    const shift = !still && p.idle?.habit === 'weight-shift' ? gesture(p,false).shift*1.6 : 0;
    return hold(watchingPose(p,still,notice), shift);
  }
  const height = observerHeight(p)*1.42;
  // Leaving resets the simulation's stride to 1. Keep that distance clock
  // through the merge with the path, even when the stop is cleared.
  const travel = (p.stride-1)*walkingCycleDistance(p)/4/height;
  let phase = travel/strideLength;
  if (p.stop && p.state === 'approaching') {
    const remaining = Math.abs(p.x-p.stop.x)/height;
    if (remaining < .014) return hold('settle');
    if (remaining < .052) return hold('turn');
    if (remaining < .132) return hold('pivot');
    if (remaining < .224) return hold('gather');
    // Arrive heel first at any of the railings, even on a shorter lane.
    phase = .5 + (.33-remaining)/strideLength;
  } else if (p.state === 'leaving') {
    if (travel < .011) return hold('upright');
    if (travel < .049) return hold('release');
    if (travel < .105) return hold('depart');
    if (travel < .164) return hold('resume');
  }
  const beat = (phase-Math.floor(phase))*30;
  let start = 0;
  for (const [end,pose] of cycle) {
    if (beat < end) {
      // Let the planted shoe carry the weight. The figure covers the
      // rest of the step on the change of drawing, as in the timed study.
      const offset = ((start+end)/2-beat)/30*strideLength*height*.4;
      const glance = !still && nearby && (pose === 'land' || pose === 'extend');
      return hold(glance ? 'glance' : pose, offset*p.direction);
    }
    start = end;
  }
  return hold('land');
}

export function sunflower(m: Loom, ground: Loom, p: Observer, time: number, still: boolean, crowd: Promenade) {
  const notice = still ? 0 : noticeThrow(p,time,crowd.releases);
  const nearby = !still && companion(p,crowd.people) > .72;
  const {pose,offset} = sunflowerFrame(p,still,notice,nearby);
  const cel = sunflowerCels[pose];
  const height = observerHeight(p)*1.42;
  const scale = height/(cel.sole-cel.crown+1);
  const x = p.x + offset;
  shadow(ground,x-height*.15,p.y+height*.034,height*.31,height*.13,.43);
  shadow(ground,x-height*.06,p.y+height*.013,height*.24,height*.115,.46);
  for (const [u,v,weight] of cel.contacts) {
    const sx = x + p.direction*(u-cel.axis)*scale, sy = p.y + (v-cel.sole)*scale;
    shadow(ground,sx,sy,height*.09,height*.045,.94*weight);
  }
  m.use(cel.plate,1536,1024,undefined,'cel');
  m.place(x,p.y,scale,0);
  m.surface(1,1,(t,s)=>{
    const u = cel.start + (cel.end-cel.start)*t;
    const v = cel.crown-4 + s*(cel.sole-cel.crown+9);
    m.point(p.direction*(u-cel.axis),cel.sole-v,0,u,v);
  });
}
