import type { Observer } from './observers.ts';
import { visitorStep, type VisitorStep } from './visitor-gait.ts';
import { drawVisitorHead, setVisitorHeads } from './visitor-heads.ts';
import { outfit, segment, setCostumes, shoe, type Outfit } from './visitor-wardrobe.ts';
import { pathBlend } from './walking.ts';

type Brush = CanvasRenderingContext2D;
type Point = { x: number; y: number };
const { sin, cos, PI, hypot } = Math;

export function setPeopleArt(adults: HTMLImageElement, kids: HTMLImageElement, clothes: HTMLImageElement[]): void {
  setVisitorHeads(adults, kids);
  setCostumes(clothes);
}

function shadow(c: Brush, x: number, y: number, width: number, opacity: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(-.16);
  c.scale(width, width * .23);
  const g = c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0, '#2b1835');
  g.addColorStop(1, '#25133800');
  c.globalAlpha *= opacity;
  c.fillStyle = g;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

// Work in the vertical plane through the thigh and shin. Roll the shoe
// about heel or toe, then solve the knee from the ankle's new altitude.
function leg(c: Brush, cloth: Outfit, walk: VisitorStep, child: boolean, side: number, yaw: number, shift: number): void {
  const foot = side > 0 ? walk.near : walk.far;
  const leg = side > 0 ? cloth.leg : cloth.farLeg;
  const depth = sin(yaw), forward = cos(yaw);
  const lateral = side * (child ? 5.5 : 5);
  const shoeHeight = child ? 9.8 : 8;
  const pitch = foot.pitch * forward;
  const pivot = pitch > 0 ? (child ? 10.1 : 11) : -4.4;
  const soleX = foot.dx + lateral * depth + pivot * (1 - cos(pitch));
  const soleY = foot.dy + lateral * forward * .22 - foot.lift - pivot * sin(pitch);
  const ankle = { x: soleX + shoeHeight * .74 * sin(pitch), y: soleY - shoeHeight * .74 * cos(pitch) };
  const hip = { x: shift + lateral * depth, y: -walk.hipHeight + lateral * forward * .22 };
  const reach = ankle.x - hip.x;
  const vertical = ankle.y - hip.y - foot.dy;
  const length = hypot(reach, vertical);
  const link = child ? 16.55 : 20.72;
  const bend = Math.sqrt(Math.max(.12, link * link - length * length / 4)) / length;
  const knee = {
    x: hip.x + reach * .51 + vertical * bend * forward,
    y: hip.y + (ankle.y - hip.y) * .51 - reach * bend * forward - 1.15 * depth,
  };
  segment(c, leg, true, hip, knee);
  segment(c, leg, false, knee, ankle);
  c.save();
  c.translate(soleX, soleY);
  c.rotate(pitch);
  shoe(c, leg, depth, shoeHeight);
  c.restore();
}

export function gesture(p: Observer, reduced: boolean) {
  const action = reduced || p.state !== 'watching' ? null : p.idle;
  const t = action ? action.elapsed / action.duration : 0;
  const weight = sin(t * PI) ** 2;
  const amount = (name: NonNullable<Observer['idle']>['habit']) => action?.habit === name ? weight : 0;
  return { point: amount('point'), stretch: amount('stretch'), adjust: amount('adjust-clothes'),
    shift: amount('weight-shift') * p.habitSide, lean: amount('lean-watch'),
    look: amount('look-around') * sin(2 * PI * t), t };
}

function arm(c: Brush, clothes: Outfit, shoulder: Point, child: boolean, side: number, focus: number,
  walk: VisitorStep, yaw: number, g: ReturnType<typeof gesture>): void {
  const distance = child ? 27 : 32;
  const depth = sin(yaw);
  const active = side === focus ? 1 : 0;
  // Counter-swing from the shoulder. The forearm follows a little later.
  const swing = -side * walk.stride * cos(yaw);
  const lag = -side * cos(2 * PI * (walk.cycle - .09)) * walk.effort * cos(yaw);
  const lift = g.stretch * 2.45 + active * (g.point * 1.58 + g.adjust * 1.03);
  const reach = 1 - active * (.25 * g.point + .2 * g.adjust);
  const upper = -.12 * cos(yaw) + .4 * swing + side * (.09 * depth + lift);
  const lower = .18 * cos(yaw) + .32 * lag + side * (.03 * depth + lift
    + g.stretch * .35 + active * (g.point * .46 + g.adjust * 2.91));
  const elbow = { x: shoulder.x + sin(upper) * distance * .43 * reach,
    y: shoulder.y + cos(upper) * distance * .43 * reach };
  const fingers = { x: elbow.x + sin(lower) * distance * .57 * reach,
    y: elbow.y + cos(lower) * distance * .57 * reach };
  const sleeve = side > 0 ? clothes.arm : clothes.farArm;
  segment(c, sleeve, false, elbow, fingers);
  segment(c, sleeve, true, shoulder, elbow);
}

export function drawVisitor(c: Brush, p: Observer, time: number, heading: number, reduced: boolean): void {
  const child = p.age === 'kid';
  const clothes = outfit(child, p.look);
  const walk = visitorStep(p);
  const g = gesture(p, reduced);
  const clock = reduced ? 0 : (time * p.habitTempo + p.id * 2.38);
  const breath = reduced ? 0 : sin(clock * 2) * .36;
  const phase = walk.cycle * PI * 2;
  const yaw = Math.asin(Math.max(0, -sin(heading)));
  const side = cos(yaw), depth = sin(yaw);
  const rest = reduced ? 0 : depth * (1 - walk.effort) * sin(clock * .86);
  const shift = g.shift * 2.4 + depth * sin(phase) * walk.effort * 1.1 + rest * .85;
  const headHeight = child ? 31 : 22.8;
  const lean = (.045 + .014 * sin(phase * 2)) * walk.effort * side
    + .048 * g.shift + .015 * depth * walk.stride - rest * .016;
  const base = child ? 40 : 47;
  const top = -102 + headHeight + base - walk.hipHeight - breath + g.lean * 3.2 - g.stretch * 1.5;
  const width = hypot(clothes.width * side, clothes.backWidth * depth);
  const height = clothes.height + breath - g.lean * 2.4 + g.stretch;
  const neckX = shift + (clothes.collar - .5) * width * side + lean * 30;
  const shoulderY = top + (child ? 9.2 : 8.3) + depth * 1.45;
  const socket = (clothes.shoulder - .5) * width * side;
  const shoulder = (sign: number) => ({
    x: shift + socket + lean * 21 + sign * (depth * (child ? 10.5 : 9.3) - .95 * walk.stride),
    y: shoulderY + sign * (.82 * side + depth * walk.stride * .82),
  });
  const sleeve = (sign: number) => arm(c,clothes,shoulder(sign),child,sign,p.habitSide,walk,yaw,g);

  c.save();
  c.scale(walk.scale * p.direction, walk.scale);
  shadow(c, -p.direction * 7, 1, 24, .38);
  for (const sign of [-1,1]) {
    const f = sign > 0 ? walk.near : walk.far;
    shadow(c, f.dx + sign * 5 * depth + 2 * side, f.dy + sign * side, 11, .6 - .085 * f.lift);
  }
  leg(c,clothes,walk,child,-1,yaw,shift);
  leg(c,clothes,walk,child,1,yaw,shift);

  sleeve(-1);
  c.save();
  c.translate(shift, top);
  c.transform(1,0,-lean,1,lean * 30,0);
  const garment = clothes.cloth.texture(yaw);
  if (height > 45) {
    // The fitted bodice follows the hips. The wider skirt continues to
    // swing after the leading leg has planted.
    const seam = .43;
    const sway = -walk.effort * (.034 + .055 * cos(phase * 2 - 1)) * side;
    const h = garment.height * seam;
    c.drawImage(garment,0,0,garment.width,h,-width/2,0,width,height*seam);
    c.translate(0, height * seam);
    c.transform(1,0,sway,1,0,-.55);
    c.drawImage(garment,0,h,garment.width,garment.height-h,-width/2,0,width,height*(1-seam)+.55);
  } else c.drawImage(garment,-width/2,0,width,height);
  c.restore();

  // When the far shoulder comes into view, expose its sleeve over the
  // seam of the dress. Keep one arm on each side through the turn.
  if (depth > .65) {
    c.save();
    c.globalAlpha *= pathBlend((depth - .65) / .35);
    sleeve(-1);
    c.restore();
  }
  sleeve(1);

  const lead = p.state === 'leaving' ? -.39 : .38;
  const glance = reduced ? 0 : .075 * sin(clock * .9) * sin(clock * .37);
  const headTurn = yaw + lead * sin(yaw * 2) + glance - .53 * Math.abs(g.look) - .2 * g.point;
  const pitch = lean * .42 + breath * .047 + g.lean * .14 - .07 * g.stretch
    + walk.effort * .028 * sin(2 * phase - .66) + g.look * .07;
  c.translate(neckX + g.look * 1.75, top + 2.5);
  c.rotate(pitch);
  drawVisitorHead(c,p.age,p.look,headTurn,headHeight);
  c.restore();
}
