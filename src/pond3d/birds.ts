import type { Animal } from '../simulation.ts';
import { Loom, spline, type Vec } from './mesh.ts';
import { clamp, LENGTHS, mix, perspective, smooth, TAU, type Stroke } from './movement.ts';
const { sin, cos, PI } = Math;

export function flightPose(a: Animal, reduced: boolean) {
  const f = a.flight;
  if (!f) return { open: 0, beat: 0, stretch: 0 };
  const time = f.elapsed - (f.runUp?.delay ?? 0);
  const left = f.duration - f.elapsed;
  const heavy = a.profile.id === 'swan';
  const up = f.passage === 'arrival' ? 1 : smooth((time + .05) / (heavy ? .42 : .22));
  const down = f.passage === 'departure' ? 1 : smooth(left / (heavy ? .5 : .31));
  const open = up * down;
  const beat = reduced ? .65 : time * PI * a.profile.flight!.flapRate * (heavy ? .87 : 1) + .58;
  return { open, beat, stretch: open * (f.passage === 'departure' ? smooth(time / .6) : smooth(left / .65)) };
}

// Cross sections run from tail to keel. The water cuts through the hull
// during paddling and exposes its underside when it leaves the pond.
function hull(m: Loom, swan: boolean, row: number, rise: number) {
  const profile = swan
    ? [[-52,16,.3,.2,132,79],[-38,10,8,7,118,92],[-23,9,13,14,95,94],
       [-6,9,14,17,68,95],[11,8,13,15,43,99],[22,9,12,10,22,101],[30,9,1,.4,10,101]]
    : [[-51,18,.2,.3,22,55],[-36,12,7,8,41,68],[-19,10,13,14,63,69],
       [1,11,15,16,92,68],[16,11,13,14,113,68],[27,11,10,9,126,69],[31,11,.4,.4,131,69]];
  const yShift = [0,106,214][row];
  let pin: number[];
  m.surface(18, 14, (t, s, _i, j) => {
    if (!j) pin = spline(profile,t);
    const [x,y,h,r,u,v] = pin;
    const c = cos(s * TAU);
    m.point(x, y + c * h + rise, sin(s * TAU) * r, u, v - c * h * (swan ? 1.15 : 1.08) + yShift);
  });
}

function tail(m: Loom, rise: number, spread: number) {
  for (let i=-4;i<=4;i++) {
    const side = i/4;
    m.surface(6,4,(t,s)=>{
      const r = sin(PI*t)**.52;
      const x = -24 - t*(32-8*side*side);
      const height = 11 + t*(7 - spread*5) + 2*sin(PI*t) + .42*cos(i*2);
      m.point(x, rise + height + 1.5*r*sin(s*PI) + 1.3*side*side,
        side*(5+(.7+spread)*6*t) + (s-.5)*8*r,
        93 + 27*t, 98 - 10*t + (s-.5)*6,0xfffcf8,1+.04*sin(.5*i));
    });
  }
}

// Sections of the same wing from folded coverts to extended primaries.
// Leading and trailing edges have different sweep and twist. The wrist
// lags the shoulder and the tips flex as they reverse direction.
const swanWing = [[32,275,65,315],[73,242,100,310],[113,204,154,282],
  [165,180,205,247],[204,160,242,204],[231,132,246,159]];
const birdWing = [[372,52,384,87],[389,38,406,78],[413,35,431,73],
  [447,35,455,71],[478,34,478,54],[500,30,497,38]];

function wing(m: Loom, swan: boolean, row: number, side: number, rise: number,
  open: number, beat: number, bank: number, stretching: number, clearance: number) {
  const reach = Math.max(open, stretching);
  const gull = !swan && row === 2;
  const span = swan ? 91 : gull ? 116 : 81;
  const sweep = gull ? 48 : 36;
  // Flare at touchdown. At low altitude the tips can no longer make
  // the full downstroke without sweeping through the water.
  const shoulder = mix(.68 + .36*sin(beat),.24 + .94*sin(beat),clearance);
  const wrist = mix(.56 + .4*sin(beat-.63),.19 + 1.05*sin(beat-.63),clearance);
  const lift = mix(shoulder, 1.2, stretching) + bank * side;
  const tip = mix(wrist, .92, stretching) + bank * side;
  const fan = swan ? 40 : gull ? 31 : 37;
  const y0 = [0,106,214][row];
  const feathers = swan ? 12 : 9;
  let pin: number[];
  // Extra sections at each flight feather form the scalloped trailing edge.
  m.surface(feathers * 3, 8, (t,s,i,j) => {
    if (!j) pin = spline(swan ? swanWing : birdWing, t);
    const scallop = i % 3 === 0 ? 0 : 1;
    const edge = (scallop - .3) * s ** 3 * smooth(t * 3) * (swan ? 2.5 : 1.9);
    const arch = Math.pow(Math.max(0, sin(PI * t)), .64);
    const high = swan ? 25 : 14;
    const foldX = 17 - t * 61 - 8 * s * arch + edge;
    const foldY = 12 + (swan ? 14 : 5) * t + (high * (.77 - s) - 6 * s) * arch + edge;
    const foldZ = 10 + 7 * arch - t * t * 9 - (s - .68) ** 2 * 17 * arch;
    const inner = Math.min(t, .49), outer = t - inner;
    const travel = span * (cos(lift) * inner + cos(tip) * outer);
    const height = span * (sin(lift) * inner + sin(tip) * outer);
    const chord = fan * (1 - .88 * t ** 3);
    const x = 20 + 7 * sin(t * PI) - sweep * t * t - s * chord - edge;
    // Embed the entire root chord inside the ribcage, even on the
    // underside of the far wing at maximum camber.
    const root = smooth(t/.18);
    const y = 11 + 7*root + height + 4*sin(PI*s) - s*(5 + 6*cos(beat - .7))*(1-t)*root;
    const z = 4 + travel + (4 + 2*s)*root;
    m.point(mix(foldX,x,reach), rise + mix(foldY,y,reach), side * mix(foldZ,z,reach),
      mix(pin[0],pin[2],s), mix(pin[1],pin[3],s) + y0, 0xffffff,
      1.025 - .105 * s + .035 * scallop);
  });
}

// The raised secondary feathers lie like overlapping tiles on each folded
// wing. Their quills spread along the back, then tuck under as the primaries
// extend. Pick up the peach contours from the original feather painting.
function coverts(m: Loom, side: number, rise: number, open: number) {
  const folded = 1 - smooth(open/.42);
  if (!folded) return;
  for (let rank=0;rank<3;rank++) {
    const count = 8-rank;
    for (let i=0;i<count;i++) {
      const t = (i+.65)/count;
      const x = 14 - 49*t - rank*1.6;
      const y = 8 + 14*t + (rank*7+1)*sin(PI*t*.84);
      const z = 10 + 8.6*sin(t*PI) - t*t*8 - rank*2.7;
      const length = (12 + t*8 - rank) * folded;
      const arc = 6+1.9*rank+sin(i*1.7);
      m.surface(5,4,(a,b)=>{
        const w = sin(PI*a)**.65;
        const h = (2*b-1)*w;
        const height = y + (arc*a+4*h)*folded;
        m.point(x + (5-1.6*h)*folded - length*a, rise + height,
          side*(z + folded*(1.9*w - 2*h - a*2.6) - 7*(1-folded)),
          45 + t*42 + 14*a, 90 - rank*8 - 7*a - h*4, 0xfffcf8,
          .9 + .105*b + .066*a + .032*rank);
      });
    }
  }
}

// A swept, tapered neck, with the bill pinned to its final tangent. Turning
// the head affects the top of the neck first and leaves the keel in place.
function neck(m: Loom, swan: boolean, row: number, rise: number, stretch: number,
  dip: number, tilt: number, look: number, preen: number, swallow: number) {
  const duck = !swan && row === 0, coot = row === 1;
  const long = swan ? 1 : 0;
  const x = (swan ? 36 + 47 * stretch - 14 * dip : 26 + 9 * stretch + 7 * dip) - preen * 33;
  const y = (swan ? 58 - 41 * stretch - 43 * dip : 34 - 13 * stretch - 28 * dip)
    + tilt + 3 * swallow - preen * 14;
  const side = look * (swan ? 14 : 9) + preen * 10;
  const points = swan ? [
    [16,9,0,13,45,294], [22 + 7*stretch,16-3*dip,0,9,48,277],
    [21+18*stretch-5*dip,26-9*stretch-8*dip,side*.1,6.3,59,263],
    [15+33*stretch-8*dip,38-21*stretch-17*dip,side*.24,5.5,80,243],
    [13+44*stretch-9*dip,49-32*stretch-27*dip,side*.46,5.45,88,222],
    [17+49*stretch-10*dip,57-40*stretch-35*dip+tilt*.5,side*.67,5.9,82,205],
    [26+49*stretch-12*dip,61-44*stretch-41*dip+tilt,side*.84,6,70,194],
    [x,y,side,6.2,52,194],
  ] : [[14,9,0,13,113,69], [18,18,0,10,117,65],
    [x*.76, y*.84+1,side*.48,8,126,duck ? 48 : 55], [x,y,side,8,131,43]];
  const offset = [0,106,214][row];
  const rings = swan ? 40 : 10;
  let pin: number[], a = 0;
  m.surface(rings, swan ? 22 : 12, (t, s, _i, j) => {
    if (!j) {
      pin = spline(points, t);
      const before = spline(points, clamp(t - .01)), after = spline(points, clamp(t + .01));
      a = Math.atan2(after[1] - before[1], after[0] - before[0]);
    }
    const [px,py,pz,r,u,v] = pin;
    const n = cos(TAU * s), h = n * r;
    m.point(px - sin(a)*h, rise + py + cos(a)*h, pz + sin(TAU*s)*r*.98,
      swan ? u + n * 8 : u - n * 4, v + offset - n * 2);
  });
  const w = swan ? 10 : 12;
  const h = swan ? 8.1 : 10.6;
  const Y = y + rise;
  const billAngle = swan ? -.86 + .69*stretch - .28*dip : -.1 - .74*dip;
  const bill = (swan ? 18 : (duck ? 15 : 13)) * (1 - .38*preen);
  const headU = swan ? 47 : [134,135,136][row];
  const headV = swan ? 195 : [43,155,264][row];
  m.oval(x,Y,side,w,h,8.5,0xffffff,[headU + (swan ? 12 : -12), headV-10,swan ? -24 : 24,20],swan ? 16 : 10);
  // A black mask connects the knob and the eye on both sides of the swan.
  for (const sign of [-1,1]) {
    const z = side + sign * 7.7;
    if (swan) m.oval(x + 5,Y-1.7,z*.98,4.1,2.25,1.26,0x231e21,undefined,6);
    m.oval(x+3.4,Y+1-long,z,1.86,1.95,1.15,0x201c1a,undefined,5);
    m.oval(x+4,Y+1.6-long,z+sign*.94,.55,.57,.45,0xffedb5,undefined,3);
  }
  const shade = coot ? 0xfff0cc : swan ? 0xff7716 : duck ? 0xffb521 : 0xffac20;
  const bx = x + w * .69, by = Y - (swan ? 3 : 1);
  if (swan || coot) m.oval(bx+1,by+2,side,4.6,4.3,5,swan ? 0x221b1d : 0xfff8de,undefined,6);
  m.surface(8,10,(t,s) => {
    const thick = (1 - t ** 3) * (swan ? 3 : 2.7);
    const dy = cos(s*TAU) * thick;
    const tip = t > .86 && (swan || duck);
    const c = tip || (swan && t < .2) ? 0x30222a : shade;
    m.point(bx + cos(billAngle)*bill*t - sin(billAngle)*dy,
      by + sin(billAngle)*bill*t + cos(billAngle)*dy, side + sin(s*TAU)*thick*1.35 + look*t*6,
      -1,0,c,dy < 0 ? .8 : 1);
  });
}

export function bird(m: Loom, a: Animal, p: Stroke, time: number, reduced: boolean) {
  const swan = a.profile.id === 'swan';
  const row = a.profile.id === 'duck' || swan ? 0 : a.profile.id === 'coot' ? 1 : 2;
  const f = flightPose(a, reduced);
  const action = reduced ? null : a.idle;
  const t = action ? action.elapsed / action.duration : 0;
  const envelope = sin(t * PI) ** 2;
  const g = (habit: string) => action?.habit === habit ? envelope : 0;
  const chew = a.meal ? 1 - a.chewLeft / a.meal.duration : 0;
  const dip = smooth(chew / .19) * smooth((.67 - chew) / .32) + g('dip') + g('dabble');
  const swallow = sin(PI * smooth((chew - .61) / .38));
  const sway = reduced ? 0 : sin(time * 2.1 + a.phase);
  const bob = sway * .8 + g('bob') * sin(t * TAU * 2) * 3;
  const tilt = sway + g('double-nod') * sin(t * TAU * 3) * 5;
  const look = .44 * p.bend + g('look-around') * .67 * a.habitSide;
  const rise = f.open * (8 - 1.4 * sin(f.beat - 1)) + bob - dip * 2;
  const bank = .16 * p.bend + .18 * (g('shimmy') + g('foot-paddle')) * sin(t * TAU * 3);
  const scale = LENGTHS[a.profile.id] * (perspective(a.y) + a.altitude * .0011) / 100;
  m.place(a.x,a.y,scale,p.heading,a.altitude);
  m.use(swan ? 'swan' : 'birds-flight',510,340);
  hull(m,swan,row,rise);
  neck(m,swan,row,rise,f.stretch,dip,tilt,look,g('preen') + g('scratch'),swallow);
  if (swan) {
    tail(m,rise,f.open);
    for (const side of [-1,1]) coverts(m,side,rise,f.open);
    m.use('swan-flight',510,340);
  }
  for (const side of [-1,1]) {
    wing(m,swan,row,side,rise,f.open,f.beat,bank,side === a.habitSide ? g('wing-stretch') : 0,
      smooth(a.altitude/(swan ? 42 : 29)));
  }
}
