import type { PondSimulation } from '../simulation.ts';
import { poseAt, type Key } from '../child.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
import { THROW_MOTIONS, type ThrowAnimation, type ThrowEvent } from '../throws.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, limb, Tailor, type Pattern } from './tailor.ts';
import { clamp, mix, smooth, TAU, TILT } from './movement.ts';
import { feederHeight, feederPose, release } from './feeder-poses.ts';
import { drawPainting } from './cel.ts';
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

export function gestureAt(action: ThrowEvent, elapsed: number) {
  const {animation,facing} = action;
  const motion = THROW_MOTIONS[animation];
  const age = elapsed - action.startedAt;
  const t = age < motion.releaseDelay ? age/motion.releaseDelay :
    1 + (age-motion.releaseDelay)/(motion.duration-motion.releaseDelay);
  const pin = release(animation);
  const x = pin.x - dock.x, y = dock.y - pin.y;
  const high = animation === 'overhand';
  const keys: Key[] = [ready, ...winding[animation],
    [1,x,y,facing*4.2,2.6,high ? 10 : 16],
    [1.22,facing<0 ? 2 : x+2,y + (high ? -13 : 6),facing*5.7,3.3,20],
    [1.63,22,51,.3,-1,9],[2,...ready.slice(1)] as Key];
  return poseAt(keys,clamp(t,0,2));
}

// Solve the arms in three dimensions. Bend the elbow down and away from
// the ribs even when a short projected forearm points into the picture.
function arm(m: Loom, cloth: Pattern, start: Vec, wrist: Vec, side: number) {
  const [x,y,z] = start;
  const dx = wrist[0]-x, dy = wrist[1]-y, dz = wrist[2]-z;
  const length = Math.max(.001,Math.hypot(dx,dy,dz));
  const out = .37;
  const projection = (-dx*.53 - dy + dz*out*side)/(length*length);
  const u = -.53 - dx*projection, v = -1 - dy*projection, w = out*side - dz*projection;
  const bend = Math.sqrt(Math.max(0,13.3**2-length*length*.25))/Math.max(.1,Math.hypot(u,v,w));
  const elbow: Vec = [x+dx*.5+u*bend,y+dy*.5+v*bend,z+dz*.5+w*bend];
  limb(m,cloth,start,elbow,wrist,11,.5,yaw,1);
}

function hand(m: Loom, centre: Vec, open: number, holding: boolean, seed: number, lucky: boolean) {
  const [x,y,z] = centre;
  m.oval(x,y,z,4.2,2.64,4.45,0xf3a365,undefined,7);
  for (let i=0;i<4;i++) {
    const reach = 2.45 + sin(Math.PI * i/3);
    const spread = (i-1.5)*(1.57+open);
    m.oval(x+reach,y+1+open*i*.7,z+spread,1.35,1.64+open*1.27,1.02,0xffb875,undefined,4);
  }
  m.oval(x-.4,y+1.6,z-3.7,1.34,2,1.48,0xffb476,undefined,4);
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
  const carrying = w.handfuls > 0 && !w.machine.busy;
  const held = action ? w.elapsed < action.startedAt + THROW_MOTIONS[action.animation].releaseDelay : carrying;
  const lucky = !!(action ? action.lucky : w.nextThrow?.lucky);
  if (painted) {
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

  // The unpainted comparison mode retains its continuously posed 3D rig.
  const lift = .52*sin(time*2.52), sway = .82*sin(time*1.13);
  const amount = smooth(readyWeight);
  const [t,x,y,lean,rise,depth] = action ? gestureAt(action,w.elapsed) :
    [0,mix(18,ready[1],amount)+sway,mix(36,ready[2],amount)+lift,0,0,mix(2,7,amount)];
  const settle = action ? (1-smooth(t*3))+smooth((t-1.6)*2.5) : 1;
  const weight = lean + sway*settle;
  const shoulder = rise + lift*settle;
  m.use('child',1536,1024);
  m.place(dock.x,dock.y,1,yaw);
  shadow(ground,dock.x-3,dock.y,21,11,.63);
  const coat = tailor.cut('child',[840,8,442,490]);
  const sleeve = tailor.cut('child',[1259,505,174,391],22);
  const bag = tailor.cut('child',[599,569,245,390]);
  for (const sign of [-1,1]) {
    const leg = tailor.cut('child',[sign<0?134:327,501,192,523]);
    const step = sign*2, ankle = sign*7.35;
    garment(m,leg,leg,41,12.6,15.2,yaw,
      k=>[step+sin(k*Math.PI)*rise,41,ankle+weight*.4*(1-k)]);
    shadow(ground,dock.x+ankle,dock.y-step*TILT,9,7,.85);
  }
  garment(m,coat,coat,39,23,34.8,yaw,k=>[1.4*rise*(1-k),69+shoulder,weight*(1-k*.63)],.5,.5,.022*lean);
  const start = (sign:number): Vec=>[rise*.7,62+shoulder,weight+sign*12.3];
  const carry: Vec = [-1+rise*.6,36+lift*.77+rise*.6,-18+weight*.7];
  arm(m,sleeve,start(-1),carry,-1);
  garment(m,bag,bag,24,10.6,14.4,yaw,k=>[carry[0]-1.4*k,carry[1]+4,carry[2]+k*(.8*sway-lean*.55)],.5,.58);
  const wrist: Vec = [depth,y-depth*TILT,x];
  arm(m,sleeve,start(1),[depth-1,wrist[1]-1,x-1.3],1);
  const open = action ? smooth(t)*smooth((1.7-t)*2) : 0;
  hand(m,wrist,open,held,action?.id ?? w.handfuls,lucky);
  const nod = .7*sin(time*.89);
  const curls = tailor.cut('child',[125,0,488,447],40);
  m.oval(rise,69+shoulder,weight,5.3,5.4,6.2,0xd98342,undefined,7);
  garment(m,curls,curls,34.4,31,37.4,yaw,k=>[rise+nod,99+shoulder,weight+nod*(1-k)],.5,.5,.035*(lean+nod),.014);
  return { x:dock.x+x, y:dock.y-y };
}
