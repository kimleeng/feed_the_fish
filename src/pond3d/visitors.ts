import { observerHeight } from '../observer-art.ts';
import type { Observer } from '../observers.ts';
import { gesture } from '../people.ts';
import { portraitViews } from '../visitor-heads.ts';
import { costumes, pins } from '../visitor-wardrobe.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, limb, Tailor } from './tailor.ts';
import { shadow } from './water.ts';
import { clamp, mix, smooth, TAU, TILT } from './movement.ts';
import { pathHeading, shoePoint, walkingPose } from './walk.ts';
import { basket, companion, noticeThrow, portrait, sundayClothes, type Promenade } from './sunday.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
const { sin, cos } = Math;

export function visitor(m: Loom, ground: Loom, tailor: Tailor, p: Observer, gaze: number, time: number, still: boolean,
  promenade?: Promenade) {
  const heading = pathHeading(p,gaze);
  const child = p.age === 'kid', older = !child && p.look === 2;
  const design = p.look + (child ? 6 : 0);
  const study = promenade && (design===0 || design===2);
  const skirt = [1,2,5,7,9,10].includes(design);
  const scale = observerHeight(p) * (child ? 1.055 : 1.092) / 100;
  const g = gesture(p, still);
  const clock = time*p.habitTempo + p.id*2.39;
  const breath = still ? 0 : .29*sin(clock*2.03);
  const sway = still ? 0 : .6*sin(clock*.81);
  const watch = Math.max(0,-sin(gaze)), sideView = cos(heading);
  const gait = walkingPose(p,heading,scale*100,g.shift*1.9 + watch*sway);
  const { phase, weight, effort: walking, counter, transfer } = gait;
  const attention = study && !still ? walking*companion(p,promenade.people) : 0;
  const notice = study && !still ? noticeThrow(p,time,promenade.releases) : 0;
  const forward = study
    ? (older ? 1.92 : .24) + walking*(.62+.14*sin(2*phase-.6)) + .61*attention + .44*sway + 1.2*notice + 1.9*g.lean
    : (older ? 2.5 : .6) + walking*(1.55+.24*sin(2*phase-.6)) + 2.1*g.lean;
  const headHeight = child ? 24.5 : older ? 16.8 : 16.35;
  const top = 100 - gait.drop*.86 + breath - g.lean*1.8 + g.stretch;
  const collar = top - headHeight + 1.1 - attention*.83;
  const shoulder = collar - (child ? 8.3 : study ? 7.1 : 7.6);
  const wide = study ? (older ? 9.2 : 10.1) : child ? 9.7 : skirt ? 9.35 : 8.7;
  const outfit = 'visitors-' + p.age + '-' + Math.floor(p.look/3);
  const [front, back, sleeve, trouser] = costumes[design];
  const linen = study && !older;
  const [, , , , , anklePin, bootPin, collarPin, socketPin] = pins[design];
  const boot = (linen ? pins[4][6] : bootPin)/100;
  const leg = linen ? tailor.cut('visitors-adult-1',costumes[4][3],48) : tailor.cut(outfit,trouser,48);
  const arm = study && !older ? tailor.cut('sunday-best',[939,26,214,587],38) : tailor.cut(outfit,sleeve,34);
  m.place(p.x,p.y,scale,heading);
  if (study) m.oils(linen ? 'visitors-adult-1' : outfit,1254,1254);
  else m.use(outfit,1254,1254);
  shadow(ground,p.x-7*scale,p.y+1,23*scale,10*scale,.41);

  // The trouser meets the boot on the very same ring of vertices. Place
  // that ring from each painted outfit's ankle seam, including tall boots.
  const bottom = leg.rows.length-1, seam = Math.round(boot*bottom);
  const shoeLength = child ? 16.45 : linen ? 16.3 : older && study ? 14.5 : 15.65;
  const bootHeight = (1-boot)*(child ? 39 : 46);
  const above = bootHeight-gait.ankleHeight;
  if (linen) {
    // The top of each trouser leg sits inside the waistband, which is
    // visible through the open front of the coat even at full stride.
    m.oval(.25,gait.hipHeight+3,weight,7.85,8.4,10.05,0xe5ac76,[1030,439,77,125],12);
  }
  for (const { sign, hip, knee, ankle, pitch, lift } of gait.legs) {
    const shade = .94 + .067*sign*sideView;
    const cuff = shoePoint(ankle,pitch,0,above,0);
    const section = (i: number, u: number, v: number) => {
      const row = leg.rows[i+seam], t = i/(bottom-seam);
      const cx = ((row.x-leg.left)/leg.width-(linen ? pins[4][5] : anklePin)/100)*smooth(t/.45);
      const px = (cx + u*row.radius/leg.width)*shoeLength;
      const rz = mix(leg.rows[seam].radius*shoeLength/leg.width,child ? 3.45 : 3.05,smooth(t/.48));
      return shoePoint(ankle,pitch,px,above-bootHeight*t,v*rz*(1-smooth((t-.86)/.14)));
    };
    limb(m,leg,hip,knee,cuff,shoeLength,.505*gait.length/(gait.length-above),heading,shade,boot,
      (u,v)=>section(0,u,v),linen ? 0xebb77e : 0xffffff);
    m.surface(bottom-seam,14,(_t,s,i)=>{
      const row = leg.rows[i+seam], u = cos(s*TAU);
      const [x,y,z] = section(i,u,sin(s*TAU));
      const tint = linen ? (row.y<755 ? 0xebb77e : 0xffdfbd) : 0xffffff;
      m.point(x,y,z,row.x+row.radius*u*.94,row.y,tint,shade);
    });
    const [x,,z] = shoePoint(ankle,pitch,2,-gait.ankleHeight,0);
    shadow(ground,p.x+scale*(x*sideView-z*sin(heading)),
      p.y+scale*TILT*(x*sin(heading)+z*sideView),scale*9,scale*4,.76-.095*lift);
  }

  const coatLength = child ? (skirt ? 50 : 39) : skirt ? (older ? 67 : 69) : 43;
  const width = child ? (skirt ? 38 : 23) : skirt ? 34 : (p.look===4 ? 21 : 18.6);
  const breadth = child ? (skirt ? 41 : 26) : skirt ? 37 : 23;
  const hem = skirt ? walking*(.9+.92*cos(phase*2-1.6)) : 0;
  const upperWeight = weight*.62;
  if (study) sundayClothes(m,tailor,older,heading,collar,forward,gait,sway);
  else garment(m,tailor.cut(outfit,front),tailor.cut(outfit,back),coatLength,width,breadth,heading,
    t=>[forward*(1-t) + hem*t*t,collar,mix(upperWeight,weight,t)],collarPin/100,.5,
    counter,skirt ? .039 : 0,undefined,gait.pelvis*(skirt ? .55 : 1));
  if (!study) m.oval(forward,collar+.85,upperWeight,3.55,4,3.8,0xd18c60,undefined,8);

  if (study) {
    for (const sign of [-1,1]) {
      const laden = older && sign===-1;
      const active = sign===(older ? 1 : p.habitSide);
      const reach = active ? g.point : 0;
      const adjust = active ? g.adjust : 0;
      const stretch = laden ? 0 : g.stretch;
      const swing = -sign*walking*cos(phase-.27);
      const lag = -sign*walking*cos(phase-.66);
      // A low reach points across the water. Bend the elbow first to
      // touch the lapel instead of rotating a straight arm past the head.
      const upper = laden ? -.08+.13*swing : -.16+.34*swing + .16*watch + reach*1.12 + adjust*.53 + stretch*1.88;
      const lower = laden ? .22+.13*lag : .28+.3*lag + .28*watch + reach*.96 + adjust*1.77 + stretch*1.38;
      const lateral = upperWeight+sign*wide*cos(counter);
      const x = forward*.83-1.17-sign*wide*sin(counter);
      // Share the chest's camera correction at the socket, then taper
      // it out along the arm so both shoulders start inside the jacket.
      const y = shoulder-.56*transfer*sign + TILT*.69*(sideView*(lateral-upperWeight)-1.17*sin(heading));
      const cap: Vec = [x-.9*sin(upper),y+3.66,lateral-sign*1.8];
      const elbow: Vec = [x+15.2*sin(upper),y-15.2*cos(upper),
        lateral+sign*(laden ? 4.3 : 1.94+1.9*adjust+stretch*4.3)];
      const handSide = laden ? lateral-8 : mix(lateral+sign*(older ? 5.8 : 4.65),
        upperWeight+sign*(5+reach*9),Math.max(watch,adjust));
      const fingers: Vec = [elbow[0]+18.44*sin(lower),elbow[1]-18.44*cos(lower),handSide];
      // On the way in, brush the waistcoat with one hand. Relax the
      // elbow as he turns to the rail or notices a throw.
      if (linen && sign===1 && p.direction===1) {
        const rest = walking*(1-watch)*(1-notice)*(1-Math.max(reach,adjust,stretch));
        elbow[0] = mix(elbow[0],x-9.2+1.15*swing,rest);
        elbow[1] = mix(elbow[1],y-12.65,rest);
        elbow[2] += 3*rest;
        fingers[0] = mix(fingers[0],4.7,rest);
        fingers[1] = mix(fingers[1],collar-32+TILT*sideView*7,rest);
        fingers[2] = mix(fingers[2],weight+8.8,rest);
      }
      if (older) m.oils(outfit,1254,1254);
      limb(m,arm,cap,elbow,fingers,older ? 11 : 13.25,.48,heading,.94+.07*sign*sideView,laden ? .84 : 1);
      if (laden) basket(m,fingers,walking*.172*cos(phase-1.11)+.038*sway);
    }
  } else {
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
  }
  if (study) {
    const beat = still ? 0 : sin(clock*1.47+.4);
    const incline = (older ? .06 : -.025)+.17*attention+.046*beat+.018*walking*sin(phase*2-.55);
    const listen = (.086+.084*beat+.142*attention)*walking*(1-watch);
    const look = g.look*.47 + g.point*.25 + watch*sway*.38;
    const lead = (p.state==='leaving' ? -.3 : .29)*sin(2*gaze);
    const towardsDock = Math.atan2(-210,DOCK_POSITION.x-p.x);
    const glance = gaze+lead+p.direction*(listen+look);
    const yaw = glance+clamp(towardsDock-glance,-.97,.97)*notice;
    portrait(m,tailor,older ? 1 : 0,[forward+(older ? 1.25 : .45),collar+.35,upperWeight],headHeight*1.05,
      heading,yaw,incline+.16*g.lean-.08*notice,.034*transfer+.084*attention+.064*sway);
    return;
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
