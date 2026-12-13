import { observerHeight } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import type { Loom } from './mesh.ts';
import { shadow } from './water.ts';

export const paintedHeight = (p: Observer) => observerHeight(p)*1.42;
export type Contact = [x: number, y: number, weight: number];

interface Cel {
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
  contacts: Contact[];
}

// Keep the entire painting on a single depth-tested plane. Mirror about
// the body axis, including its contacts with the paving stones.
export function drawCel(m: Loom, ground: Loom, p: Observer, cel: Cel, offset: number) {
  const height = paintedHeight(p);
  const scale = height/cel.stature;
  const x = p.x + offset;
  shadow(ground,x-height*.15,p.y+height*.034,height*.31,height*.13,.43);
  shadow(ground,x-height*.06,p.y+height*.013,height*.24,height*.115,.46);
  for (const [u,v,weight] of cel.contacts) {
    const sx = x + p.direction*(u-cel.axis)*scale, sy = p.y + (v-cel.sole)*scale;
    shadow(ground,sx,sy,height*.09,height*.045,.94*weight);
  }
  m.use(cel.plate,cel.width,cel.height,undefined,'cel');
  m.place(x,p.y,scale,0);
  m.surface(1,1,(t,s)=>{
    const u = cel.start + (cel.end-cel.start)*t;
    const v = cel.top + (cel.bottom-cel.top)*s;
    m.point(p.direction*(u-cel.axis),cel.sole-v,0,u,v);
  });
}
