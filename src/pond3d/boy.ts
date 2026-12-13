import type { PondSimulation } from '../simulation.ts';
import { poseAt, type Key } from '../child.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
import { THROW_MOTIONS, type ThrowAnimation, type ThrowEvent } from '../throws.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, limb, Tailor, type Pattern } from './tailor.ts';
import { clamp, mix, release, smooth, TAU, TILT } from './movement.ts';
import { shadow } from './water.ts';
const { sin, cos } = Math;
const dock = DOCK_POSITION;
const yaw = -Math.PI * .5;

// Non-uniform hand path. The last three channels control weight shift,
// shoulder rise and forward reach. All three throws pass through their own
// release pin before continuing into the follow-through.
const ready: Key = [0,25,61,0,0,7];
const winding: Record<ThrowAnimation,Key[]> = {
  toss: [[.48,28,40,-2,-4,-6]],
  overhand: [[.3,30,73,-3,-3,-3],[.63,27,88,-3,0,-7]],
  spread: [[.38,32,49,-2,-3,0],[.67,40,55,1,-1,6]],
};

// Expose the whole pose at once. Start on the anticipation drawing,
// shorten the holds as the wrist accelerates, then linger on the return.
// The simulation clock and the pellets keep moving between drawings.
const windupSamples: Record<ThrowAnimation, readonly number[]> = {
  toss: [.046,.118,.176,.221],
  overhand: [.064,.135,.22,.286,.36,.404],
  spread: [.052,.123,.19,.243,.283],
};
const followSamples = [0,.105,.22,.39,.56,.73,.9];

export function paintedThrowTime(action: ThrowEvent, elapsed: number) {
  const {animation,startedAt} = action;
  const {releaseDelay,duration} = THROW_MOTIONS[animation];
  const launch = startedAt + releaseDelay;
  if (elapsed < launch) {
    const poses = windupSamples[animation];
    let at = poses[0];
    for (const pose of poses) {
      if (startedAt + pose > elapsed) break;
      at = pose;
    }
    return startedAt + at;
  }
  if (elapsed >= startedAt + duration) return startedAt + duration;
  let at = launch;
  for (const fraction of followSamples) {
    const next = launch + fraction*(duration-releaseDelay);
    if (next > elapsed) break;
    at = next;
  }
  return at;
}

export function gestureAt(action: ThrowEvent, elapsed: number) {
  const {animation,facing} = action;
  const motion = THROW_MOTIONS[animation];
  const age = elapsed - action.startedAt;
  const t = age < motion.releaseDelay ? age/motion.releaseDelay :
    1 + (age-motion.releaseDelay)/(motion.duration-motion.releaseDelay);
  const pin = release(animation,facing);
  const x = pin.x - dock.x, y = dock.y - pin.y;
  const high = animation === 'overhand';
  const keys: Key[] = [ready, ...winding[animation],
    [1,x,y,facing*4.2,2.6,high ? 10 : 16],
    [1.22,facing<0 ? 7 : x+2,y + (high ? -13 : 6),facing*5.7,3.3,20],
    [1.63,22,51,.3,-1,9],[2,...ready.slice(1)] as Key];
  return poseAt(keys,clamp(t,0,2));
}

// Solve the arms in three dimensions. Bend the elbow down and away from
// the ribs even when a short projected forearm points into the picture.
function arm(m: Loom, cloth: Pattern, start: Vec, wrist: Vec, side: number) {
  const [x,y,z] = start;
  const dx = wrist[0]-x, dy = wrist[1]-y, dz = wrist[2]-z;
  const length = Math.max(.001,Math.hypot(dx,dy,dz));
  const out = m.painted ? .88 : .37;
  const projection = (-dx*.53 - dy + dz*out*side)/(length*length);
  const u = -.53 - dx*projection, v = -1 - dy*projection, w = out*side - dz*projection;
  const bend = Math.sqrt(Math.max(0,13.3**2-length*length*.25))/Math.max(.1,Math.hypot(u,v,w));
  const elbow: Vec = [x+dx*.5+u*bend,y+dy*.5+v*bend,z+dz*.5+w*bend];
  limb(m,cloth,start,elbow,wrist,m.painted ? 11.2 : 11,.5,yaw,1);
}

const toe = 5.2;
// Keep the front of the planted boot fixed. Roll its heel off the
// boards, blending back into the trouser at the knee.
function stepUp(x: number, y: number, push: number) {
  const a = .38*push*smooth((27-y)/15);
  return [toe+(x-toe)*cos(a)+y*sin(a), y*cos(a)+(toe-x)*sin(a)];
}

function trouser(m: Loom, leg: Pattern, ankle: number, step: number, heel: number, rise: number, weight: number) {
  const n = leg.rows.length-1;
  m.surface(n,18,(t,s,i)=>{
    const row = leg.rows[i];
    const u = cos(s*TAU), v = sin(s*TAU);
    // The painted soles taper to a brush tip. Give the mesh a flat
    // footprint, with its front vertex exactly on the pivot.
    const h = Math.max(0,49*(1-i/(n-1)));
    const cut = smooth(h/6);
    const radius = i===n ? 0 : mix(.34,row.radius/leg.width,cut);
    const depth = i===n ? 0 : mix(toe,10.3*radius,cut);
    const [x,y] = stepUp(depth*u,h,heel);
    const z = ((row.x-leg.left)/leg.width-.5)*cut+radius*v;
    m.point(step+x+cut*sin(Math.PI*t)*(rise+2.7*heel),y-x*TILT*.52*smooth(y/7),
      ankle+z*14.3+weight*.43*(1-t)*cut,row.x+row.radius*v*.957,row.y);
  });
}

function hand(m: Loom, centre: Vec, open: number, holding: boolean, seed: number, lucky: boolean) {
  const [x,y,z] = centre;
  if (m.painted) {
    m.oval(x,y,z,4.25,2.82,4.36,0xffffff,[1007,637,74,78],9);
    for (let i=0;i<4;i++) {
      const length = 1.2+sin(Math.PI*i/3)*.51;
      const spread = (i-1.5)*(1.81+open*.51);
      m.oval(x+2.53+open*length,y+1.48+open*.73,z+spread,1.28+open*length,1.08+length*.48,
        1.09,0xffffff,[1065,633,19,45],6);
    }
    m.oval(x-.3,y+1.61,z-3.54,1.5,2.18,1.4,0xffffff,[1000,655,17,59],6);
  } else {
    m.oval(x,y,z,4.2,2.64,4.45,0xf3a365,undefined,7);
    for (let i=0;i<4;i++) {
      const reach = 2.45 + sin(Math.PI * i/3);
      const spread = (i-1.5)*(1.57+open);
      m.oval(x+reach,y+1+open*i*.7,z+spread,1.35,1.64+open*1.27,1.02,0xffb875,undefined,4);
    }
    m.oval(x-.4,y+1.6,z-3.7,1.34,2,1.48,0xffb476,undefined,4);
  }
  if (!holding) return;
  for (let i=0;i<6;i++) {
    const angle = 2.4*i+seed*3.1;
    const radial = Math.sqrt(i)*1.13;
    const size = 1.27+.21*cos(i*54+seed);
    m.oval(x+radial*cos(angle),y+3.4 + (i===0?1:0),z+radial*sin(angle),size,size,size,
      lucky && i===0 ? 0xffec6a : i%2 ? 0xbc5721 : 0xe59a33,undefined,4);
  }
}

export function toddler(m: Loom, ground: Loom, tailor: Tailor, w: PondSimulation, time: number, readyWeight: number, painted = false) {
  const action = w.currentThrow;
  const poseTime = painted && action ? paintedThrowTime(action,w.elapsed) : w.elapsed;
  if (painted && action && time !== 0) time = poseTime;
  const carrying = w.handfuls > 0 && !w.machine.busy;
  const held = action ? w.elapsed < action.startedAt + THROW_MOTIONS[action.animation].releaseDelay : carrying;
  const lucky = !!(action ? action.lucky : w.nextThrow?.lucky);
  const lift = .52*sin(time*2.52), sway = .82*sin(time*1.13);
  const amount = painted && action ? 1 : smooth(readyWeight);
  const [t,x,y,lean,rise,depth] = action ? gestureAt(action,poseTime) :
    [0,mix(painted ? 21 : 18,ready[1],amount)+sway,mix(painted ? 42 : 36,ready[2],amount)+lift,0,0,mix(2,7,amount)];
  const settle = action ? (1-smooth(t*3))+smooth((t-1.6)*2.5) : 1;
  // Follow the handful with the eyes first. On release the child pushes
  // up from the trailing foot and the sack follows a beat later.
  const check = painted ? settle*amount*(.63+.37*cos(time*1.72+1.24)) : 0;
  const push = painted ? smooth((t-.55)*1.8)*smooth((1.82-t)*1.6) : 0;
  const trail = painted ? smooth((t-.79)*1.8)*smooth((2-t)*1.6) : 0;
  const weight = lean + sway*settle + check*1.88;
  const shoulder = rise + lift*settle - check*1.6;
  if (painted) m.oils('handful',1536,1024);
  else m.use('child',1536,1024);
  m.place(dock.x,dock.y,1,yaw);
  shadow(ground,dock.x-3,dock.y,21,11,.63);
  const coat = painted ? tailor.cut('handful',[885,26,382,452],50) : tailor.cut('child',[840,8,442,490]);
  const sleeve = painted ? tailor.cut('handful',[1270,6,194,312],30) : tailor.cut('child',[1259,505,174,391],22);
  const bag = painted ? tailor.cut('handful',[1234,458,289,540],36) : tailor.cut('child',[599,569,245,390]);
  for (const sign of [-1,1]) {
    const leg = painted ? tailor.cut('handful',[sign<0?78:213,576,135,396],60)
      : tailor.cut('child',[sign<0?134:327,501,192,523]);
    const step = sign * (painted ? 3.2 : 2);
    const heel = sign<0 ? push : 0;
    const ankle = sign*(painted ? 7.8 : 7.35);
    if (painted) trouser(m,leg,ankle,step,heel,rise,weight);
    else garment(m,leg,leg,41,12.6,15.2,yaw,
      k=>[step+sin(k*Math.PI)*rise,41,ankle+weight*.4*(1-k)]);
    shadow(ground,dock.x+ankle,dock.y-step*TILT,9,7,.85-.22*heel);
  }
  const twist = .022*lean + check*.18 - push*.29;
  garment(m,coat,coat,painted ? 41 : 39,23,painted ? 39 : 34.8,yaw,k=>[(1.4*rise+check*2)*(1-k),(painted?78:69)+shoulder,weight*(1-k*.63)],
    .5,.5,twist,painted ? .06 : 0);
  // Use the same section at the armhole as the coat. Pivot inside the
  // sleeve head, including the depth correction when the chest twists.
  const start = (sign:number): Vec=>{
    if (!painted) return [rise*.7,62+shoulder,weight+sign*12.3];
    const across = sign*10.2, angle = twist*.8;
    const depth = -across*sin(angle);
    return [(rise*1.4+check*2)*.8+depth,71+shoulder-depth*TILT*.75,weight*.87+across*cos(angle)];
  };
  const carry: Vec = [-1+rise*.6-5*push,(painted ? 43 : 36)+lift*.77+rise*.6+3*push,
    -18+weight*.7-(painted ? 2.2+1.2*sin(time*1.29)+4*push : 0)];
  arm(m,sleeve,start(-1),carry,-1);
  garment(m,bag,bag,painted ? 27 : 24,10.6,14.4,yaw,k=>[carry[0]-(1.4+trail*6)*k,carry[1]+4,
    carry[2]+k*(.8*sway-lean*.55-3*trail)],.5,painted ? .5 : .58);
  const wrist: Vec = [depth,y-depth*TILT,x];
  arm(m,sleeve,start(1),[depth-1,wrist[1]-1,x-1.3],1);
  const open = action ? smooth(painted ? (t-.81)/.26 : t)*smooth((1.7-t)*2) : 0;
  hand(m,wrist,open,held,action?.id ?? w.handfuls,lucky);
  const nod = .7*sin(time*.89);
  if (painted) {
    const curls = tailor.cut('handful',[26,1,272,244],44);
    const glance = .31*sin(time*.95)*settle*(1-amount)+.45*check+.37*push*(action?.facing ?? 1);
    const tilt=.075*sway+.15*check+.056*lean;
    m.oval(rise,77+shoulder,weight,6,5.1,6.6,0xc57844,undefined,8);
    // Pivot through the neck. The roll changes the line of action from
    // the planted foot to the curls as he reaches past his shoulder.
    m.surface(44,32,(t,s,i)=>{
      const row=curls.rows[i], a=TAU*s;
      const x=row.radius*cos(a)*.12, z=(row.x-161+row.radius*sin(a))*.124;
      const y=30*(1-t);
      const across=z*cos(tilt)+y*sin(tilt);
      const high=y*cos(tilt)-z*sin(tilt);
      const forward=x*cos(glance)-across*sin(glance);
      m.point(rise+nod+forward+check*y*.22,76+shoulder+high-forward*TILT*.79,
        weight+across*cos(glance)+x*sin(glance),row.x+row.radius*sin(a)*.973,row.y);
    });
  } else {
    const curls = tailor.cut('child',[125,0,488,447],40);
    m.oval(rise,69+shoulder,weight,5.3,5.4,6.2,0xd98342,undefined,7);
    garment(m,curls,curls,34.4,31,37.4,yaw,k=>[rise+nod,99+shoulder,weight+nod*(1-k)],.5,.5,.035*(lean+nod),.014);
  }
  return { x:dock.x+x, y:dock.y-y };
}
