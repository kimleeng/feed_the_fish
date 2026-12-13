import { walkingCycleDistance } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import { drawCel, paintedHeight, type Contact } from './cel.ts';
import type { Loom } from './mesh.ts';
import { smooth } from './movement.ts';
import { registration } from './registration.ts';
import { noticeThrow } from './sunday.ts';
import { sunflowerCels, sunflowerFrame } from './sunflower.ts';

type Design = keyof typeof registration;
function visitorPlate(name: Design, stride: number, gesture: number[], look: number[]) {
  // The first two rows are forward-looking strides. The third is the
  // closing step, pivot, three-quarter view and back. The last is acting.
  const cells = registration[name].map(([stature,left,right],index)=>{
    const start = index%4*336, top = Math.floor(index/4)*512;
    const axis = start+168, sole = top+502;
    const contacts: Contact[] = left===right ? [[axis+left,sole,1]] :
      [[axis+left,sole,index<9 ? .5 : .94],[axis+right,sole,.94]];
    return {plate:'walk-'+name,width:1344,height:2048,start,end:start+336,
      top,bottom:top+512,axis,sole,stature,contacts};
  });
  return {name,stride,cells,gesture,look};
}

// Each sequence goes from rest to its held pose. Use the same intermediate
// drawings in reverse to release the gesture without a snap back to rest.
export const promenadePlates = {
  adult: [
    visitorPlate('cap',    .56,[12,13,14],[15]),
    visitorPlate('sage',   .51,[12,13],[14,15]),
    visitorPlate('basket', .46,[12,13,14],[12,13]),
    visitorPlate('boater', .55,[12,13,14],[15]),
    visitorPlate('seaman', .54,[12,13,14],[12,13]),
  ],
  kid: [
    visitorPlate('ochre', .59,[12,13,15,14],[12,13]),
    visitorPlate('coral', .56,[12,13,14],[12,13]),
    visitorPlate('middy', .55,[12,13,14,15],[12,13,14]),
    visitorPlate('apron', .56,[12,13],[14,15]),
    visitorPlate('blue',  .58,[12,13,15,14],[12,13]),
    visitorPlate('russet',.59,[12,14],[13,15]),
  ],
};

type Plate = ReturnType<typeof visitorPlate>;
const rest = 11;
function atRail(p: Observer, plate: Plate, notice: number) {
  const age = p.watchDuration-p.watchRemaining;
  const phase = ((p.id*7+3)%11)/10;
  const first = (age-.32-phase*Math.min(2.6,p.watchDuration*.32))*p.habitTempo;
  const idle = p.idle;
  let frames = plate.name==='sage' ? plate.look : plate.gesture;
  // Hold a quiet beat after the turn. Stagger the looks along the railing.
  let amount = smooth(first/.55)*smooth((1.85-first)/.53);
  if (idle) {
    const t = idle.elapsed/idle.duration;
    amount = smooth(t/.32)*smooth((1-t)/.32);
    frames = idle.habit==='look-around' || idle.habit==='lean-watch' ? plate.look : plate.gesture;
    if (idle.habit==='weight-shift') return amount>.36 ? 10 : rest;
  } else {
    if (first>=1.85) {
      amount = notice*smooth((first-1.85)/.35);
      frames = plate.look;
    }
    amount *= smooth((p.watchRemaining-.2)/.48);
  }
  const i = Math.floor(amount*(frames.length+.55));
  return i ? frames[i-1] : rest;
}

const hold = (index: number, offset = 0)=>({index,offset});
// A longer contact and a quicker passing foot. Children spend a little
// more of the stride lifting the knee and less on the planted heel.
const steps = {adult:[.16,.27,.39,.5],kid:[.14,.24,.39,.5]};

export function promenadeFrame(p: Observer, still: boolean, notice = 0) {
  const plate = promenadePlates[p.age][p.look];
  if (p.state==='watching') return hold(still ? rest : atRail(p,plate,notice));
  const height = paintedHeight(p);
  const distance = (p.stride-1)*walkingCycleDistance(p)/(4*height);
  const {stride} = plate;
  // The simulation resets stride to one as a visitor leaves. Keep this
  // clock when the path merges back into the lane and the stop is cleared.
  const times = steps[p.age];
  let phase = (distance-.19)/stride + times[0];
  if (p.state==='approaching' && p.stop) {
    const remaining = Math.abs(p.stop.x-p.x)/height;
    if (remaining < .014) return hold(rest);
    if (remaining < .06) return hold(10);
    if (remaining < .13) return hold(9);
    if (remaining < .205) return hold(8);
    // Count back from the closing step, so the turn follows a heel strike
    // even on the curved path around the bench.
    phase = (.205-remaining)/stride + times[0];
  } else if (p.state==='leaving') {
    if (distance < .012) return hold(rest);
    if (distance < .046) return hold(10);
    if (distance < .1) return hold(9);
    if (distance < .19) return hold(8);
  }
  const cycle = phase-Math.floor(phase);
  const second = cycle>=.5;
  const beat = second ? cycle-.5 : cycle;
  const i = times.findIndex(end=>beat<end);
  const middle = ((times[i-1]??0)+times[i])/2;
  const offset = (middle-beat)*height*stride*.36*p.direction;
  return hold(i+(second ? 4 : 0),offset);
}

export function visitorPose(p: Observer, still: boolean, attention = 0) {
  if (p.age==='adult' && p.look===5) {
    const {pose,offset} = sunflowerFrame(p,still,attention);
    return {cel:sunflowerCels[pose],offset};
  }
  const {index,offset} = promenadeFrame(p,still,attention);
  return {cel:promenadePlates[p.age][p.look].cells[index],offset};
}

export function promenadeFigure(m: Loom, ground: Loom, p: Observer, time: number, still: boolean, releases: readonly number[]) {
  const {cel,offset} = visitorPose(p,still,still ? 0 : noticeThrow(p,time,releases));
  drawCel(m,ground,p,cel,offset);
}
