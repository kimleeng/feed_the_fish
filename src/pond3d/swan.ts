import { Loom, spline, type Vec } from './mesh.ts';
import { clamp, mix, smooth, TAU } from './movement.ts';
const { cos, sin, PI } = Math;

// Mute swan in profile. Corresponding centres follow the breast, crop,
// S-curve and nape as the bird reaches for food or stretches into flight.
// Each row holds x/y pairs for swimming, feeding, flying, two radii,
// and a cross section through the original painting (u,v,du,dv).
const vertebrae = [
  [17,3, 17,3, 14,7, 10.5,10.5, 55,292, 17,0],
  [21,11, 21,11, 21,10, 10,10, 50,284, 14,3],
  [22,19, 22,18, 28,13, 7.7,7.5, 53,272, 13,6],
  [19,28, 19,25, 36,14, 6,5.9, 64,261, 10,8],
  [13,37, 17,33, 44,14.4, 5.2,5.3, 77,249, 10,7],
  [10,46, 19,40, 51,14.5, 4.85,4.9, 86,236, 11,3],
  [11,55, 27,44, 58,14.6, 4.65,4.75, 89,222, 11,-2],
  [16,61.5, 36,42, 65,15, 4.6,4.7, 84,208, 10,-7],
  [23,64.2, 43,35, 72,15.8, 4.65,4.8, 75,197, 4,-10],
];

export function swanPose(stretch: number, dip: number, tilt: number, look: number, swallow: number) {
  const pitch = -.51 + .49*stretch - .62*dip + .21*swallow + .029*tilt;
  const yaw = look * (1 - .72*stretch);
  const x = 35.5 + 49.5*stretch + 15.5*dip;
  const y = 60.5 - 44*stretch - 42*dip + tilt*(1-.82*dip) + 3*swallow;
  const z = yaw*17;
  const c = cos(pitch), s = sin(pitch), u = cos(yaw), v = sin(yaw);
  // One coordinate frame for the crown, eye markings, knob and both mandibles.
  function head(a: number, b: number, side: number): Vec {
    const reach = a*c - b*s;
    return [x + reach*u - side*v, y + a*s + b*c, z + reach*v + side*u];
  }
  const rings = vertebrae.map(([ax,ay,bx,by,cx,cy,h,r,...ink],i)=>{
    const follow = smooth(i/9);
    const throat = .85*swallow*Math.exp(-((i-5)**2)/3);
    return [mix(mix(ax,bx,dip),cx,stretch),
      mix(mix(ay,by,dip),cy,stretch) + follow*(tilt*(1-.82*dip)+3*swallow),
      z*follow*.39,h+throat,r+throat,...ink];
  });
  // Loft the cheeks in the same skin as the neck. The underside tucks in
  // under the jaw while the upper curve passes uninterrupted over the crown.
  for (const [a,b,h,r,tx,ty] of [
    [-8,0,4.9,5, 67,192], [-4,-.25,5.95,6.1, 60,191],
    [0,-.35,6.55,6.6, 54,193], [3.8,0,5.65,5.65, 50,194],
    [6.8,.15,4,4.45, 48,195], [8,0,2.4,3.8, 47,196],
  ]) rings.push([...head(a,b,0),h,r,tx,ty,-3,-9]);
  return { rings, head };
}

const bill = [
  [5.4,.15,3.9,4.55], [7,0,3.55,4.55], [9,-.6,2.8,4.1], [10,-1,2.48,3.95],
  [13,-1.7,2.13,3.75], [17,-2.1,1.9,3.65], [19,-2.3,1.68,3.5],
  [20,-2.6,1.4,3.1], [21,-2.8,.88,2.25], [21.55,-2.92,.1,.2],
];

export function swanNeck(m: Loom, rise: number, stretch: number, dip: number,
  tilt: number, look: number, swallow: number) {
  const { rings, head } = swanPose(stretch,dip,tilt,look,swallow);
  let pin: number[], pitch = 0, yaw = 0;
  m.surface(56,24,(t,s,_i,j)=>{
    if (!j) {
      pin = spline(rings,t);
      const a = spline(rings,clamp(t-.003)), b = spline(rings,clamp(t+.003));
      const dx = b[0]-a[0], dz = b[2]-a[2];
      // Transport a lateral axis through both vertical tangents of the S.
      // Computing a compass bearing here flips a ring when dx crosses zero.
      const dy = b[1]-a[1];
      pitch = Math.atan2(dy,dx);
      yaw = Math.atan2(dz,Math.hypot(dx,dy));
    }
    const [x,y,z,h,r,u,v,du,dv] = pin;
    const n = cos(s*TAU), side = sin(s*TAU)*r, along = -side*sin(yaw);
    m.point(x - h*n*sin(pitch) + along*cos(pitch), rise + y + h*n*cos(pitch) + along*sin(pitch),
      z + side*cos(yaw), u+n*du,v+n*dv,0xffffff,1.035);
  });

  function mark(a: number, b: number, side: number, rx: number, ry: number, rz: number, color: number) {
    const [x,y,z] = head(a,b,side);
    m.oval(x,rise+y,z,rx,ry,rz,color,undefined,7);
  }
  // Slim black lores broaden toward the bill. A narrow outline runs down
  // each side of the orange upper mandible, ending in the black nail.
  for (const sign of [-1,1]) {
    m.surface(10,6,(t,s)=>{
      const h = 1.12 + 2.45*t;
      const [x,y,z] = head(2.15+5*t, .92-.88*t + (2*s-1)*h, sign*(6.35-1.8*t-.91*t*t*(2*s-1)**2));
      m.point(x,y+rise,z,-1,0,0x211c23);
    });
    mark(2.18,1,6.07*sign,1.42,1.38,.74,0x35272a);
    mark(2.27,1.04,6.57*sign,1.04,1.06,.53,0x17141c);
    mark(2.5,1.48,7.02*sign,.38,.38,.24,0xffedce);
    mark(11.9,-.48,3.62*sign,.95,.45,.26,0x772d19);
  }
  m.surface(27,20,(t,s,_i,j)=>{
    if (!j) pin = spline(bill,t);
    const [a,b,h,r] = pin, n = cos(s*TAU);
    const [x,y,z] = head(a,b+n*h,r*sin(s*TAU));
    const black = a < 8.5 - .72*n || a > 20.25 - .9*n || (n < -.42 && n > -.73);
    m.point(x,rise+y,z,-1,0,black ? 0x261d25 : n < -.73 ? 0xba4817 : 0xff7926,1+.11*n);
  });
  mark(7.5,2.24,0,2.85,2.75,3.55,0x231d24);
}

// The outer mantle is one continuous folded wing with a high, rounded
// shoulder and a tapered train. Follow the painted overlapping primaries
// instead of stacking separate points above the silhouette.
const mantle = [
  [20,13,7, .3,.2, 25,92,96],
  [14,14,10, 6,4.2, 34,84,104],
  [6,17,12, 9.5,5.6, 44,71,105],
  [-4,20,12, 12.2,6.1, 54,57,104],
  [-15,22,11, 14.5,6.65, 69,47,101],
  [-25,24,9, 13.4,6.3, 85,44,95],
  [-34,25,7, 10.4,5, 101,47,87],
  [-40,25,5, 7,3.7, 111,51,78],
  [-44,26,4, 3.8,2.2, 115,55,70],
  [-46,27,3, .15,.15, 117,58,66],
];
export function restingWing(m: Loom, side: number, rise: number, open: number, roll: number) {
  const fold = 1-smooth(open/.68);
  if (!fold) return;
  let pin: number[];
  m.surface(40,24,(t,s,_i,j)=>{
    if (!j) pin = spline(mantle,t);
    const [x,y,z,h,r,u,upper,lower] = pin;
    const a = cos(s*TAU), b = sin(s*TAU);
    const ripple = .48*sin(t*TAU*7 - 2.5*b)*smooth(t*2)*sin(PI*t);
    const top = y + a*(h+ripple);
    const depth = z + b*r - a*2.7*sin(PI*t);
    m.point(mix(-30*t,x,fold),rise+mix(11,top+side*roll*depth,fold),side*depth*fold,
      u - b*3, mix(lower,upper,.5+.5*a),0xffffff,.965+.055*a+.032*b);
  });
}
