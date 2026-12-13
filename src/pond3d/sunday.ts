import type { Observer } from '../observers.ts';
import { Loom, spline, type Vec } from './mesh.ts';
import type { walkingPose } from './walk.ts';
import { Tailor } from './tailor.ts';
import { mix, smooth, TAU, TILT } from './movement.ts';
import { DOCK_POSITION } from '../thrower-art.ts';
const { sin, cos } = Math;

export interface Promenade {
  people: readonly Observer[];
  releases: readonly number[];
}

// Stagger the response to a throw. Give someone approaching the dock a
// moment to notice it, then let the shoulders follow the glance.
export function noticeThrow(p: Observer, time: number, releases: readonly number[]) {
  let reaction = 0;
  // When the boy throws twice in succession, keep following the first
  // throw until the second has caught the walker's attention.
  for (const release of releases) {
    const t = time-release-.09-(p.id%4)*.047;
    reaction = Math.max(reaction,smooth(t/.46)*smooth((2.29-t)/.91));
  }
  const ahead = (DOCK_POSITION.x-p.x)*p.direction;
  const nearby = smooth((460-Math.abs(ahead))/187);
  const visible = p.state==='watching' ? 1 : smooth((ahead+65)/115);
  return nearby*visible*reaction;
}

// Fade the glance by distance as two walkers pass. The child has to be in
// front of the walker, in the same part of the path, and within earshot.
export function companion(p: Observer, people: readonly Observer[]) {
  let nearest = 0;
  for (const other of people) {
    if (other.age !== 'kid') continue;
    const ahead = (other.x-p.x)*p.direction;
    const near = smooth((175-ahead)/75)*smooth((ahead+12)/54)*smooth((80-Math.abs(other.y-p.y))/55);
    nearest = Math.max(nearest,near);
  }
  return nearest;
}

// The same skull, rolled, pitched and turned about the base of the neck.
// Bind the smile and nape once in local space. A look over a shoulder
// must not reshape the face or interpolate a second pair of eyes.
export function portrait(m: Loom, tailor: Tailor, row: number, neck: Vec, height: number,
  heading: number, yaw: number, pitch: number, roll: number) {
  m.oils('sunday-faces',1254,1254);
  const cut = (i: number)=>tailor.cut('sunday-faces',[8+i*418,8+row*418,402,402],36);
  const child = row===2;
  const face = cut(1), rear = cut(2);
  const angle = yaw-heading;
  const size = height/(child ? 386 : 408);
  const pivot = child ? 203 : row===0 ? 174 : 229;
  const facing = row===1 ? -1 : 1;
  if (!child) {
    // Sample the painted jaw at the collar so the neck shares its hue.
    m.oval(neck[0],neck[1]-.5,neck[2],2.96,2.52,3.36,0xffffff,
      row===0 ? [138,310,69,55] : [162,749,72,48],10,.86);
  }
  const up = cos(pitch), down = sin(pitch);
  const bank = sin(roll), level = cos(roll);
  m.surface(36,32,(t,s,i)=>{
    const b=rear.rows[i], f=face.rows[i];
    const u = cos(TAU*s), v = sin(TAU*s);
    const cap = i===0 ? .03 : 1;
    const x = ((f.x-face.left-pivot)*facing+u*f.radius*cap)*size;
    const z = (b.x-rear.left-202+v*b.radius*cap)*size;
    const y = ((child ? .905 : .94)-t)*height;
    const forward = x*up+y*down;
    const high = y*up-x*down;
    const across = z*level+high*bank;
    const lift = high*level-z*bank;
    const relief = (forward*sin(yaw)+across*cos(yaw))*TILT*.75;
    const px = neck[0]+forward*cos(angle)-across*sin(angle);
    const py = neck[1]+lift+relief;
    const pz = neck[2]+forward*sin(angle)+across*cos(angle);
    // Both sides use one smiling portrait. The woman's portrait
    // faces left on the sheet. Meet the nape in the hair, behind the ear.
    const sideU = child ? .7*(u+Math.abs(v)) : facing*u;
    const blend = child ? smooth((-u-.04)/.5) : smooth((-u-.18)/.52);
    m.point(px,py,pz,f.x+f.radius*sideU*.956,f.y,0xffffff,1,1,b.x+b.radius*v*.952,b.y,blend);
  });
}

// The jacket is open below the last button. The painting shows a coat
// blowing backwards, so use it for the colour, independently of the cut.
// Sections are [drop from collar, forward offset, depth and half width].
const frock = [
  [0,0,4,4.7],[2,0,5.1,7.2],[4.5,0,7.6,11.3],[8,.3,9,12.1],
  [13,.6,9.5,11.6],[18,.7,9,10.2],[22,.45,8.2,9.45],
  [26,0,8.4,10.25],[30,-.45,9,11.2],[34,-1,9.8,11.6],
  [38,-1.7,10.3,12.2],[42,-2.3,10.7,12.6],[45,-2.8,11,13],
];
const cardigan = [
  [0,0,4.5,5.4],[2.2,0,6.6,8.7],[5,-.4,8.9,10.6],[10,0,10.2,10.9],
  [16,.35,10.4,10.9],[21,0,9.4,10.4],[25,-.4,9.7,11.2],
  [29,-.4,10.9,12.3],[32,-.4,11.6,13],[36,-.3,11.4,13],
  [43,-.35,12.1,13.4],[50,-.5,13.8,14.4],[57,-.9,15.2,15.7],
  [64,-1.2,16.9,17.1],[71,-1.5,18.3,18.4],
];

export function sundayClothes(m: Loom, tailor: Tailor, older: boolean, heading: number,
  collar: number, forward: number, gait: ReturnType<typeof walkingPose>, sway: number) {
  const { phase, weight, effort, counter, pelvis } = gait;
  const name = 'sunday-best';
  m.oils(name,1254,1254);
  // Stop before the ragged bottom edge of each illustration. The hem
  // has its own continuous edge and needs a full row of opaque paint.
  const front = tailor.cut(name,older ? [13,622,401,565] : [12,30,380,483],48);
  const back = tailor.cut(name,older ? [430,622,415,565] : [432,24,425,500],48);
  const side = cos(heading), depth = sin(heading);
  const kick = cos(phase-.54)*effort;
  const lag = sin(phase-1.08)*effort;
  let drop=0, x=0, z=0, rx=0, rz=0, twist=0, open=0, flare=0;
  m.surface(48,32,(t,s,i,j)=>{
    if (!j) {
      let offset;
      [drop,offset,rx,rz] = spline(older ? cardigan : frock,t);
      const waist = smooth(drop/36);
      flare = smooth((drop-23)/(older ? 48 : 22));
      x = forward*(1-waist)+offset+flare*(older ? .65*kick*kick : -.93*effort);
      z = weight*mix(.62,1,waist)+flare*(.64*lag+.5*sway);
      twist = mix(counter,pelvis,waist)+flare*.056*lag;
      open = older ? 0 : 1.38*smooth((drop-24)/22);
    }
    const a = open+(TAU-2*open)*s;
    const u = cos(a), v = sin(a);
    const pleat = 1+flare*(older ? .054 : .021)*cos(a*(older ? 13 : 9)+.5*lag);
    // Keep the front panels clear of the advancing thigh. Both sides
    // of the skirt rise and fall independently as a knee swings through.
    const knee = older ? Math.max(0,kick*v)*smooth((drop-30)/20)*Math.max(0,u) : 0;
    const dx = rx*pleat*u+3.1*knee;
    const dz = rz*pleat*v;
    const px = dx*cos(twist)-dz*sin(twist), pz = dx*sin(twist)+dz*cos(twist);
    const relief = (px*depth+pz*side)*TILT*.69;
    const rise = flare*(older ? 1.4*knee+.48*v*lag+.58*cos(7*a) : 1.4*effort+.8*v*kick-.86*u);
    const f = front.rows[i], b = back.rows[i];
    // Map the whole painted side between its two seams, including
    // the inside edge of the split. Leave the lapels on the chest.
    const sideU = 2*(u+1)/(1+cos(open))-1;
    const rear = smooth((-u-.31)/.56)*smooth((-depth-.02)/.7);
    m.point(x+px,collar-drop+rise+relief,z+pz,
      f.x+sideU*f.radius*.952,f.y,0xffffff,1,1,b.x+v*b.radius*.96,b.y,rear);
  });
}

// A tapered weave and rolled rim with a separate bowed handle. Swing everything
// about the grip, so the bottom lags the hand and settles at the rail.
export function basket(m: Loom, grip: Vec, swing: number) {
  m.oils('sunday-best',1254,1254);
  function vertex(x: number,y: number,z: number,u: number,v: number,shade=1) {
    m.point(grip[0]+x*cos(swing)-y*sin(swing),grip[1]+y*cos(swing)+x*sin(swing),
      grip[2]+z+y*.22,u,v,0xffffff,shade);
  }
  // Turn the top back into the basket. Use the darker wicker for the inside.
  m.surface(18,24,(_t,s,i)=>{
    const t = Math.max(0,i-5)/13;
    const z = sin(TAU*s), x = cos(TAU*s);
    const r = i===0 || i===18 ? 0 : i<3 ? .85 : i===3 ? .94 : 1;
    const h = i<2 ? -14 : i===3 ? -7.3 : i===5 ? -8.7 : -7.9-t*12;
    vertex((8.9-t*1.82)*x*r,h,5.3*z*r,1042+(158-22*t)*x*r,i<2 ? 989 : 881+224*t,
      i<2 ? .33 : i===2 ? .67 : i===5 ? .82 : 1);
  });
  m.surface(22,8,(t,s)=>{
    const a = Math.PI*t, x = cos(a), y = sin(a);
    const radius = cos(TAU*s);
    vertex((5.6+.77*radius)*x, (8.3+.77*radius)*y-8.3,.77*sin(TAU*s),
      1042+(100+11*radius)*x,874-(156+10*radius)*y);
  });
  const [x,y,z] = grip;
  m.oval(x,y+.9,z,2.38,2.02,1.94,0xe69760);
  for (let i=0;i<4;i++) m.oval(x-1.48+i*.96,y+.12,z-1.22,.72,1.17,.71,0xf7b275,undefined,4);
}
