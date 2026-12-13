import { observerHeight } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import type { Loom } from './mesh.ts';
import { shadow } from './water.ts';

// The foreground bench is about 95 units tall. The back should reach
// an adult's hips, with the little feeder just taller than the bench.
export const paintedHeight = (p: Observer) => observerHeight(p) * 1.14;
export type Contact = readonly [x: number, y: number, weight: number];

export interface Cel {
  plate: string;
  width: number;
  height: number;
  start: number;
  end: number;
  top: number;
  bottom: number;
  axis: number;
  sole: number;
  stature: number;
  contacts: readonly Contact[];
}

// Keep the entire painting on a single depth-tested plane. Mirror about
// the body axis, including its contacts with the paving stones.
export function drawCel(m: Loom, ground: Loom, p: Observer, cel: Cel, offset: number) {
  drawPainting(m,ground,p.x+offset,p.y,paintedHeight(p),p.direction,cel);
}

export function drawPainting(m: Loom, ground: Loom, x: number, y: number, height: number, direction: number, cel: Cel) {
  const scale = height/cel.stature;
  shadow(ground,x-height*.15,y+height*.034,height*.31,height*.13,.43);
  shadow(ground,x-height*.06,y+height*.013,height*.24,height*.115,.46);
  for (const [u,v,weight] of cel.contacts) {
    const sx = x + direction*(u-cel.axis)*scale, sy = y + (v-cel.sole)*scale;
    shadow(ground,sx,sy,height*.09,height*.045,.94*weight);
  }
  m.use(cel.plate,cel.width,cel.height,undefined,'cel');
  m.place(x,y,scale,0);
  m.surface(1,1,(t,s)=>{
    const u = cel.start + (cel.end-cel.start)*t;
    const v = cel.top + (cel.bottom-cel.top)*s;
    m.point(direction*(u-cel.axis),cel.sole-v,0,u,v);
  });
}
