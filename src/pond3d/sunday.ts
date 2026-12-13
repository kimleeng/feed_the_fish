import type { Observer } from '../observers.ts';
import { Loom, type Vec } from './mesh.ts';
import { garment, Tailor } from './tailor.ts';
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

// Map the painted portraits onto skull sections in the head's own frame.
// The neck is the pivot for pitch, roll and yaw. Neither the tip of the
// cap nor the woman's low bun should turn with the shoulders.
export function portrait(m: Loom, tailor: Tailor, row: number, neck: Vec, height: number,
  heading: number, yaw: number, pitch: number, roll: number) {
  m.oils('sunday-faces',1254,1254);
  const cut = (i: number)=>tailor.cut('sunday-faces',[8+i*418,8+row*418,402,402],36);
  const profile = cut(0), threeQuarter = cut(1), rear = cut(2);
  const child = row===2;
  const depth = sin(yaw), side = cos(yaw);
  const angle = yaw-heading;
  const size = height/(child ? 359 : 418);
  const pivot = child ? 225 : row===0 ? 175 : 198;
  const turn = child ? smooth(Math.abs(side)/.58) : smooth((depth-.075)/.14);
  const near = side < 0 ? -1 : 1;
  const up = cos(pitch), down = sin(pitch);
  const bank = sin(roll), level = cos(roll);
  m.surface(36,28,(t,s,i)=>{
    const a=profile.rows[i], b=rear.rows[i], c=threeQuarter.rows[i];
    const u = cos(TAU*s), v = sin(TAU*s);
    const cap = i===0 || i===36 ? .05 : 1;
    const x = (a.x-profile.left-pivot+u*a.radius*cap)*size;
    const z = (b.x-rear.left-203+v*b.radius*cap)*size;
    const y = (child ? .88-t : .945-t)*height;
    const forward = x*up+y*down;
    const high = y*up-x*down;
    const across = z*level+high*bank;
    const lift = high*level-z*bank;
    // At three quarters use the painted cheek contour instead of the
    // profile's projecting nose. Keep its actual depth behind that outline.
    const acrossFace = (u*Math.abs(side)-v*depth*near);
    const facing = row===1 ? -1 : 1;
    const cheek = ((c.x-threeQuarter.left-(child ? 189 : 177))*facing+acrossFace*c.radius*cap)*size;
    const contour = turn*(cheek*near-(side*x-depth*z));
    const relief = (forward*depth+across*side)*TILT*.9;
    const px = neck[0]+forward*cos(angle)-across*sin(angle)+contour*cos(heading);
    const py = neck[1]+lift+relief;
    const pz = neck[2]+forward*sin(angle)+across*cos(angle)-contour*sin(heading);
    const sideU = a.x+a.radius*mix(u,acrossFace,.74*Math.abs(depth))*.967;
    const backU = b.x+b.radius*mix(v,acrossFace*near,child ? .17 : .82*Math.abs(side))*.967;
    const toBack = smooth((-depth-.34-u*.27*Math.abs(side))/.54);
    // The middle portrait of the silver-haired woman faces left.
    const angled = .973*acrossFace*facing;
    const middleU = c.x+c.radius*angled;
    if (child) {
      // Keep the central curls on the back of the skull, revealing the
      // ear around the temple. A whole-head dissolve blurs both paintings.
      const temple = smooth((u+.58)/.44)*smooth(Math.abs(side)/.32);
      const cheekU = c.x+c.radius*mix((u+near*v)*.68,angled,.33);
      m.point(px,py,pz,backU,b.y,0xffffff,1,1,cheekU,c.y,temple);
    }
    else if (depth>0) m.point(px,py,pz,sideU,a.y,0xffffff,1,1,middleU,c.y,turn);
    else m.point(px,py,pz,sideU,a.y,0xffffff,1,1,backU,b.y,toBack);
  });
}

// The skirt flares over the advancing knee. Let the heavier folds trail
// the hip, with a shallower ripple underneath the buttons of the coat.
export function sundayClothes(m: Loom, tailor: Tailor, older: boolean, heading: number,
  collar: number, forward: number, weight: number, counter: number, pelvis: number,
  phase: number, walking: number, sway: number) {
  const name = 'sunday-best';
  m.oils(name,1254,1254);
  const front = tailor.cut(name,older ? [13,622,401,625] : [12,30,380,584],48);
  const back = tailor.cut(name,older ? [430,622,415,625] : [432,24,425,586],48);
  const lag = walking*sin(phase-.83);
  const trail = walking*(older ? .6+1.6*cos(phase*2-1.6) : -1.7+.9*cos(phase*2-.5));
  garment(m,front,back,older ? 72 : 45,older ? 42 : 34,older ? 39 : 34,heading,
    t=>[forward*(1-t)+trail*t**3,collar,weight*(.62+.38*t)+t**3*(1.9*lag+sway)],
    older ? .51 : .638,.5,counter,older ? .052 : .025,undefined,pelvis+.13*lag);
}

// A solid tapered body with a separate bowed handle. Swing everything
// about the grip, so the bottom lags the hand and settles at the rail.
export function basket(m: Loom, grip: Vec, swing: number) {
  m.oils('sunday-best',1254,1254);
  function vertex(x: number,y: number,z: number,u: number,v: number) {
    m.point(grip[0]+x*cos(swing)-y*sin(swing),grip[1]+y*cos(swing)+x*sin(swing),
      grip[2]+z+y*.22,u,v);
  }
  m.surface(14,24,(t,s,i)=>{
    const width = 8.6-t*1.72+.43*cos(t*Math.PI*2);
    const z = sin(TAU*s), x = cos(TAU*s);
    const r = i===0 || i===14 ? .01 : 1;
    vertex(width*x*r,-7.7-t*12,5*z*r,1042+(158-22*t)*x*r,i===0 ? 983 : 881+224*t);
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
