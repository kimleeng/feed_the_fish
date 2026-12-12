import { observerHeight } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import { gesture } from '../people.ts';
import { visitorStep } from '../visitor-gait.ts';
import { portraitViews } from '../visitor-heads.ts';
import { costumes, pins } from '../visitor-wardrobe.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, limb, Tailor } from './tailor.ts';
import { shadow } from './water.ts';
import { clamp, mix, TAU, TILT } from './movement.ts';
const { sin, cos, sqrt, abs } = Math;

export function visitor(m: Loom, ground: Loom, tailor: Tailor, p: Observer, heading: number, time: number, still: boolean) {
  const child = p.age === 'kid', older = !child && p.look === 2;
  const design = p.look + (child ? 6 : 0);
  const skirt = [1,2,5,7,9,10].includes(design);
  const scale = observerHeight(p) * (child ? 1.055 : 1.092) / 100;
  const gait = visitorStep(p, scale*100);
  const g = gesture(p, still);
  const clock = time*p.habitTempo + p.id*2.39;
  const breath = still ? 0 : .29*sin(clock*2.03);
  const sway = still ? 0 : .6*sin(clock*.81);
  const watch = abs(sin(heading)), sideView = cos(heading);
  const walking = gait.effort;
  const phase = TAU*gait.cycle;
  const forward = (older ? 2.3 : .5) + walking*1.25 + 2.1*g.lean;
  const weight = g.shift*1.9 + watch*sway + .7*sin(phase)*walking;
  const low = (child ? 40 : 47) - gait.hipHeight;
  const hip = (child ? 42 : 50) - low;
  const headHeight = child ? 24.5 : older ? 16.8 : 16.35;
  const top = 100 - low + breath - g.lean*1.8 + g.stretch;
  const collar = top - headHeight + 1.1;
  const shoulder = collar - (child ? 7 : 6);
  const wide = child ? 10.6 : skirt ? 10.3 : 10;
  const outfit = 'visitors-' + p.age + '-' + Math.floor(p.look/3);
  const [front, back, sleeve, trouser] = costumes[design];
  const boot = pins[design][6]/100;
  const leg = tailor.cut(outfit,trouser,36);
  const arm = tailor.cut(outfit,sleeve,26);
  m.place(p.x,p.y,scale,heading);
  m.use(outfit,1254,1254);
  shadow(ground,p.x-7*scale,p.y+1,23*scale,10*scale,.41);
  // Feet roll about the heel on landing and the ball during toe-off.
  // The shin and thigh meet at a solved knee for each planted ankle.
  for (const sign of [-1,1]) {
    const near = sign*sideView;
    const shade = .935 + .066*near;
    const foot = sign > 0 ? gait.near : gait.far;
    const lateral = sign*(child ? 5 : 4.7);
    const pitch = foot.pitch;
    const pivot = pitch > 0 ? 9 : -3.1;
    const roll = pivot*sin(pitch);
    const x = foot.dx + pivot*(1-cos(pitch));
    const y = foot.lift + roll;
    const z = lateral + foot.dy/TILT * sideView * .62;
    const ankle: Vec = [x+4.9*sin(pitch),y+4.9*cos(pitch),z];
    const thigh: Vec = [weight*.13,hip,lateral+weight];
    const dx = ankle[0]-thigh[0], dy = hip-ankle[1];
    const length = Math.hypot(dx,dy);
    const link = child ? 18.55 : 22.56;
    const bend = sqrt(Math.max(.1,link*link - .25*length*length)) / length;
    const knee: Vec = [thigh[0]+dx*.5+dy*bend,hip-dy*.5+dx*bend,lateral+weight*.4];
    limb(m,leg,thigh,knee,ankle,skirt ? 16.5 : 17.4,.51,heading,shade,boot);
    // Give the shoe its own sole so a heel can lift without lifting the toe.
    const bottom = leg.rows.length-1, seam = Math.round(boot*bottom);
    m.surface(bottom-seam,12,(t,s,i)=>{
      const row = leg.rows[i+seam];
      const u = cos(s*TAU), v = sin(s*TAU);
      const px = ((row.x-leg.left+row.radius*u)/leg.width-.28)*15;
      const py = 7.4*(1-t);
      m.point(x+px*cos(pitch)+py*sin(pitch),y+py*cos(pitch)-px*sin(pitch),
        z+v*3.1*sin(Math.PI*t)**.33,row.x+row.radius*u*.93,row.y,0xffffff,shade);
    });
    shadow(ground,p.x+scale*((x+1.5)*sideView-z*sin(heading)),
      p.y+scale*TILT*((x+1.5)*sin(heading)+z*sideView),scale*10,scale*5,.7-.1*foot.lift);
  }

  const coatLength = child ? (skirt ? 50 : 39) : skirt ? (older ? 67 : 69) : 43;
  const width = child ? (skirt ? 38 : 23) : skirt ? 34 : (p.look===4 ? 21 : 18.6);
  const breadth = child ? (skirt ? 41 : 26) : skirt ? 37 : 23;
  const hem = -walking*(1.3+1.2*cos(phase*2-1.6));
  garment(m,tailor.cut(outfit,front),tailor.cut(outfit,back),coatLength,width,breadth,heading,
    t=>[forward*(1-t) + (skirt ? hem*t*t : 0),collar,weight],.5,.5,
    -.052*gait.stride,skirt ? .047 : 0);
  m.oval(forward,collar+.85,weight,3.4,4,3.65,0xd18c60,undefined,6);

  for (const sign of [-1,1]) {
    const active = sign===p.habitSide ? 1 : 0;
    const lateral = sign*wide + weight;
    const len = child ? 14.8 : 17.25;
    // Both arms swing in local forward space. At a stop, keep the elbows
    // beside the waist and let the hands settle in front of the coat.
    const swing = -sign*gait.stride;
    const lag = -sign*cos(phase-.54)*walking;
    const focus = active*(g.point*1.24 + g.adjust*1.05);
    const upper = -.065 + .29*swing + watch*.145 + focus + g.stretch*2.5;
    const lower = .18 + .33*lag + watch*.43 + focus + active*(g.point*.29 + g.adjust*1.84) + g.stretch*2.6;
    const socket: Vec = [forward*.76 - sign*gait.stride,shoulder+sign*breath,lateral];
    const elbow: Vec = [socket[0]+len*.94*sin(upper),socket[1]-len*.94*cos(upper),lateral+sign*(skirt ? 2.8 : 1.48)];
    const fingers: Vec = [elbow[0]+len*1.16*sin(lower),elbow[1]-len*1.16*cos(lower),
      mix(lateral+sign*(skirt ? (child ? 5 : 3.8) : 1.1),weight+sign*6,watch*(1-g.point))];
    const cap: Vec = [socket[0]-sin(upper)*3.4,socket[1]+3.4*cos(upper),socket[2]];
    limb(m,arm,cap,elbow,fingers,child ? 12.2 : skirt ? 11.2 : 10.2,.5,heading,.96+.055*sign*sideView);
  }
  const face = 'heads-'+p.age;
  const views = portraitViews(child,p.look);
  const patterns = [views[0],views[2],views[1]].map(pin=>{
    const top = pin.rows[0][0];
    return tailor.cut(face,[pin.left,top,pin.right-pin.left,pin.rows.at(-1)![0]-top],26);
  });
  const lead = (p.state==='leaving' ? -.3 : .29)*sin(2*heading);
  const glance = (.052*sway + .35*g.look + g.point*.17)*p.direction;
  const yaw = clamp(heading + lead + glance,-Math.PI,0);
  const headX = forward + (older ? 1.1 : .15);
  const nod = g.lean*1.3 + .24*walking*sin(phase*2) + breath;
  const sidePin = (views[0].neckX-views[0].left)/patterns[0].width;
  const rearPin = (views[2].neckX-views[2].left)/patterns[1].width;
  m.use(face,1024,1536);
  garment(m,patterns[0],patterns[1],headHeight,
    headHeight*patterns[0].width/patterns[0].height,
    headHeight*patterns[1].width/patterns[1].height,yaw,
    t=>[headX + nod*(1-t),top-.7,weight],sidePin,rearPin,yaw-heading,0,patterns[2]);
}
