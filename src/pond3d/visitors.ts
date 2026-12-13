import { observerHeight } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import { gesture } from '../observer-idles.ts';
import { portraitViews } from '../visitor-heads.ts';
import { costumes, pins } from '../visitor-wardrobe.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, limb, Tailor } from './tailor.ts';
import { shadow } from './water.ts';
import { clamp, mix, smooth, TAU, TILT } from './movement.ts';
import { pathHeading, shoePoint, walkingPose } from './walk.ts';
import type { Promenade } from './sunday.ts';
import { sunflower } from './sunflower.ts';
import { promenadeFigure, stance } from './promenade.ts';
const { sin, cos } = Math;

export function visitor(m: Loom, ground: Loom, tailor: Tailor, p: Observer, gaze: number, time: number, still: boolean,
  promenade?: Promenade) {
  if (promenade && p.age === 'adult' && p.look === 5) {
    sunflower(m, ground, p, time, still, promenade);
    return;
  }
  const heading = promenade ? stance(p,gaze) : pathHeading(p,gaze);
  const child = p.age === 'kid', older = !child && p.look === 2;
  const design = p.look + (child ? 6 : 0);
  const study = !!promenade;
  const skirt = [1,2,5,7,9,10].includes(design);
  const scale = observerHeight(p) * (study ? 1.42 : child ? 1.055 : 1.092) / 100;
  const g = gesture(p, still);
  const clock = time*p.habitTempo + p.id*2.39;
  const breath = still ? 0 : .29*sin(clock*2.03);
  const sway = still ? 0 : .6*sin(clock*.81);
  const watch = Math.max(0,-sin(gaze)), sideView = cos(heading);
  const strideScale = study && !child && !older ? 1.17 : 1;
  const gait = walkingPose(p,heading,scale*100,g.shift*1.9 + watch*sway,study ? watch : 0,strideScale);
  const { phase, weight, effort: walking, counter, transfer } = gait;
  const forward = (older ? 2.5 : .6) + walking*(1.55+.24*sin(2*phase-.6)) + 2.1*g.lean;
  const headHeight = child ? 24.5 : older ? 16.8 : 16.35;
  const top = 100 - gait.drop*.86 + breath - g.lean*1.8 + g.stretch;
  const collar = top - headHeight + 1.1;
  const shoulder = collar - (child ? 8.3 : 7.6);
  const wide = child ? 9.7 : skirt ? 9.35 : 8.7;
  const outfit = 'visitors-' + p.age + '-' + Math.floor(p.look/3);
  const [front, back, sleeve, trouser] = costumes[design];
  const linen = study && design===0;
  const [, , , , , anklePin, bootPin, collarPin, socketPin] = pins[design];
  const boot = (linen ? pins[4][6] : bootPin)/100;
  const leg = linen ? tailor.cut('visitors-adult-1',costumes[4][3],48) : tailor.cut(outfit,trouser,48);
  m.place(p.x,p.y,scale,heading);
  m.use(linen ? 'visitors-adult-1' : outfit,1254,1254);
  shadow(ground,p.x-7*scale,p.y+1,23*scale,10*scale,.41);
  if (study) {
    // Broken violet shadows along the paving, in the same direction
    // as the benches. Preserve the contact patches beneath each shoe.
    shadow(ground,p.x-17*scale,p.y+4*scale,26*scale,12*scale,.27);
    shadow(ground,p.x-(33+sway)*scale,p.y+8*scale,19*scale,10*scale,.23);
  }

  // The trouser meets the boot on the very same ring of vertices. Place
  // that ring from each painted outfit's ankle seam, including tall boots.
  const bottom = leg.rows.length-1, seam = Math.round(boot*bottom);
  const shoeLength = child ? 16.45 : linen ? 17.45 : older && study ? 14.5 : 15.65;
  const bootHeight = (1-boot)*(child ? 39 : 46);
  const above = bootHeight-gait.ankleHeight;
  if (study && !skirt) {
    // Continue the trousers underneath the pocket. Both thighs rotate
    // inside this volume, even as the leading hip drops to take weight.
    const belt = leg.rows[5];
    m.oval(.25,gait.hipHeight+3.1,weight,child ? 8.6 : design===4 ? 9.45 : 8.12,
      child ? 7.7 : 6.7,9.3,linen ? 0xe7ae71 : 0xfff2e7,
      [belt.x-.8*belt.radius,belt.y-16,belt.radius*1.6,58],14,.91);
  }
  for (const { sign, hip, knee, ankle, pitch, lift } of gait.legs) {
    const shade = study ? .905 + .094*sign*sideView : .94 + .067*sign*sideView;
    const cuff = shoePoint(ankle,pitch,0,above,0);
    const section = (i: number, u: number, v: number) => {
      const row = leg.rows[i+seam], t = i/(bottom-seam);
      const cx = ((row.x-leg.left)/leg.width-(linen ? pins[4][5] : anklePin)/100)*smooth(t/.45);
      const px = (cx + u*row.radius/leg.width)*shoeLength;
      const rz = mix(leg.rows[seam].radius*shoeLength/leg.width,child ? 3.45 : 3.05,smooth(t/.48));
      return shoePoint(ankle,pitch,px,above-bootHeight*t,v*rz*(1-smooth((t-.86)/.14)));
    };
    const width = study && !skirt ? shoeLength*(design===4 ? 1.35 : 1.12) : shoeLength;
    const cloth = linen ? 0xeeb876 : study && design===10 ? 0xad8469 : 0xffffff;
    limb(m,leg,hip,knee,cuff,width,.505*gait.length/(gait.length-above),heading,shade,boot,
      (u,v)=>section(0,u,v),cloth);
    m.surface(bottom-seam,14,(_t,s,i)=>{
      const row = leg.rows[i+seam], u = cos(s*TAU);
      const [x,y,z] = section(i,u,sin(s*TAU));
      const tint = linen ? (row.y<755 ? 0xeeb876 : 0xffdfbd) : 0xffffff;
      m.point(x,y,z,row.x+row.radius*u*.94,row.y,tint,shade);
    });
    const [x,,z] = shoePoint(ankle,pitch,2,-gait.ankleHeight,0);
    shadow(ground,p.x+scale*(x*sideView-z*sin(heading)),
      p.y+scale*TILT*(x*sin(heading)+z*sideView),scale*9,scale*4,.76-.095*lift);
  }

  if (promenade) {
    if (design===0 || design===2 || design===7 || design===11) {
      // The arm beyond the rib cage disappears behind the coat and
      // swings into view opposite the near foot. The wrist follows late.
      const length = child ? 15.6 : 17.8;
      const arc = older ? .23 : .39;
      const upper = -.11 + arc*p.direction*walking*cos(phase-.31)+.17*watch;
      const lower = .27 + arc*p.direction*walking*cos(phase-.63)+.25*watch;
      const root: Vec = [1, (child ? 72 : 80)-gait.drop, -p.direction*7.6];
      const elbow: Vec = [1+length*sin(upper),root[1]-length*cos(upper),root[2]];
      const hand: Vec = [elbow[0]+length*sin(lower),elbow[1]-length*cos(lower),root[2]];
      m.use(outfit,1254,1254);
      limb(m,tailor.cut(outfit,sleeve,26),root,elbow,hand,child ? 11 : 10,.49,heading,.86);
    }
    promenadeFigure(m,p,design,scale,time,still,gait,watch,promenade,g);
    return;
  }
  const arm = tailor.cut(outfit,sleeve,34);
  const coatLength = child ? (skirt ? 50 : 39) : skirt ? (older ? 67 : 69) : 43;
  const width = child ? (skirt ? 38 : 23) : skirt ? 34 : (p.look===4 ? 21 : 18.6);
  const breadth = child ? (skirt ? 41 : 26) : skirt ? 37 : 23;
  const hem = skirt ? walking*(.9+.92*cos(phase*2-1.6)) : 0;
  const upperWeight = weight*.62;
  garment(m,tailor.cut(outfit,front),tailor.cut(outfit,back),coatLength,width,breadth,heading,
    t=>[forward*(1-t) + hem*t*t,collar,mix(upperWeight,weight,t)],collarPin/100,.5,
    counter,skirt ? .039 : 0,undefined,gait.pelvis*(skirt ? .55 : 1));
  m.oval(forward,collar+.85,upperWeight,3.55,4,3.8,0xd18c60,undefined,8);

  for (const sign of [-1,1]) {
    const active = sign===p.habitSide ? 1 : 0;
    const lateral = sign*wide*cos(counter) + upperWeight;
    const len = child ? 14.85 : 17.4;
    // The clavicles turn with the coat, opposite the advancing hip.
    // The forearm trails the upper arm and never locks at full extension.
    const swing = -sign*cos(phase-.31)*walking;
    const lag = -sign*cos(phase-.68)*walking;
    const focus = active*(g.point*1.34 + g.adjust*1.05);
    const arc = older ? .21 : child ? .34 : .292;
    const upper = -.118 + arc*swing + watch*.21 + focus + g.stretch*2.5;
    const lower = .207 + arc*lag + .086*swing + watch*.48 + focus +
      active*(g.point*.16 + g.adjust*1.84) + g.stretch*2.6;
    const seam = (socketPin-collarPin)*width/100;
    const socket: Vec = [forward*.78+seam*.64 - sign*wide*sin(counter),
      shoulder+sign*(breath-.38*transfer),lateral];
    const elbow: Vec = [socket[0]+len*.93*sin(upper),socket[1]-len*.93*cos(upper),
      lateral+sign*(skirt ? 3.5 : 2.15)];
    const fingers: Vec = [elbow[0]+len*1.13*sin(lower),elbow[1]-len*1.13*cos(lower),
      mix(lateral+sign*(skirt ? (child ? 6 : 5) : 1.75),upperWeight+sign*5.2,watch*(1-g.point))];
    const cap: Vec = [socket[0]-sin(upper)*3.1,socket[1]+3.1*cos(upper),lateral-sign*.98];
    limb(m,arm,cap,elbow,fingers,child ? 12 : skirt ? 11 : 10.1,.5,heading,.96+.055*sign*sideView);
  }
  const face = 'heads-'+p.age;
  const views = portraitViews(child,p.look);
  const patterns = [views[0],views[2],views[1]].map(pin=>{
    const top = pin.rows[0][0];
    return tailor.cut(face,[pin.left,top,pin.right-pin.left,pin.rows.at(-1)![0]-top],26);
  });
  const lead = (p.state==='leaving' ? -.3 : .29)*sin(2*gaze);
  const glance = (.052*sway + .35*g.look + g.point*.17)*p.direction;
  const yaw = clamp(gaze + lead + glance,-Math.PI,0);
  const headX = forward + (older ? 1.1 : .15);
  const nod = g.lean*1.3 + .24*walking*sin(phase*2) + breath;
  const sidePin = (views[0].neckX-views[0].left)/patterns[0].width;
  const rearPin = (views[2].neckX-views[2].left)/patterns[1].width;
  m.use(face,1024,1536);
  garment(m,patterns[0],patterns[1],headHeight,
    headHeight*patterns[0].width/patterns[0].height,
    headHeight*patterns[1].width/patterns[1].height,yaw,
    t=>[headX + nod*(1-t),top-.7,upperWeight],sidePin,rearPin,yaw-heading,0,patterns[2]);
}
