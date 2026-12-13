import { EMPLOYEE_POUR_OFFSET } from './employee-pins.ts';
import { EMPLOYEE_HEIGHT, EMPLOYEE_SPEED, RESTOCK_TIMING, type MachineEmployee } from './restocking.ts';
import { walkingDistance } from './walking.ts';

type Canvas = CanvasRenderingContext2D;
type Point = { x: number; y: number };
type Crop = [left: number, top: number, width: number, height: number];

// Coordinates on people4.png. All posed measurements use a height of 100,
// then scale once at the planted feet to the employee's world height.
const coat: Crop = [194, 1, 257, 518];
const shoulderPin = { x: 286, y: 300 };
const arm: Crop = [686, 22, 145, 487];
const boot: Crop = [1134, 5, 200, 510];
const back: Crop = [1118, 519, 229, 505];
const fullBag: Crop = [140, 615, 330, 340];
const emptyBag: Crop = [603, 609, 328, 346];

let sheet: HTMLImageElement;
export function setKeeperArt(image: HTMLImageElement): void { sheet = image; }

const { sin, cos, hypot, PI } = Math;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => .5 - .5 * cos(PI * Math.max(0, Math.min(1, t)));
const stride = walkingDistance('employee', EMPLOYEE_HEIGHT);

// Each limb bends across two overlapping sections of one painted cutout.
// Round the cloth at the joint but leave room for the entire hand or boot.
function bone(c: Canvas, crop: Crop, a: Point, b: Point, start: number, end: number,
  roundTop: boolean, roundBase: boolean): void {
  const [x, y, w, h] = crop;
  const length = hypot(b.x - a.x, b.y - a.y);
  const isLeg = crop === boot;
  const width = isLeg ? 20.25 : 11.6;
  const radius = width * (isLeg ? .295 : .40);
  const upper = roundTop ? radius : 0;
  const lower = roundBase ? radius : 0;
  const sourceY = Math.max(0, start - (roundTop ? .09 : 0));
  const sourceEnd = Math.min(1, end + (roundBase ? .09 : 0));
  c.save();
  c.translate(a.x, a.y);
  c.rotate(Math.atan2(a.x - b.x, b.y - a.y));
  c.beginPath();
  c.moveTo(-radius, 0);
  if (upper) c.arc(0, 0, radius, PI, 2 * PI);
  else c.lineTo(radius, 0);
  if (lower) c.arc(0, length, radius, 0, PI);
  else {
    c.lineTo(width * .66, length * .4);
    c.lineTo(width * .66, length);
    c.lineTo(-width * .5, length);
  }
  c.closePath();
  c.clip();
  const left = -width * (isLeg ? .36 : .5);
  c.drawImage(sheet, x, y + h * sourceY, w, h * (sourceEnd - sourceY),
    left, -upper, width, length + upper + lower);
  c.restore();
}

function leg(c: Canvas, side: number, cycle: number, strength: number, yaw: number, hipHeight: number): void {
  const phase = (cycle + (side < 0 ? .5 : 0)) % 1;
  const swing = Math.max(0, phase * 2 - 1);
  // During support the boot travels back exactly as far as the hips advance.
  const travel = stride * 100 / EMPLOYEE_HEIGHT * (phase < .5 ? .25 - phase : .5 * ease(swing) - .25);
  const reach = mix(side * 2, travel, strength);
  const lift = sin(PI * swing) * strength * 7.7;
  const length = hypot(reach, hipHeight - lift);
  const bend = Math.sqrt(Math.max(1, 25.3 ** 2 - length ** 2 / 4)) / length;
  const project = (forward: number, up: number): Point => ({
    x: forward * cos(yaw) - side * 5 * sin(yaw),
    y: -up + .19 * (forward * sin(yaw) + side * 4 * cos(yaw)),
  });
  const hip = project(0, hipHeight);
  const knee = project(reach * .5 + (hipHeight - lift) * bend, (hipHeight + lift) * .5 + reach * bend);
  bone(c, boot, knee, project(reach, lift), .49, 1, true, false);
  bone(c, boot, hip, knee, .03, .49, false, true);
}

function bagPose(p: MachineEmployee, clock: number, bob: number) {
  const lift = p.phase === 'pouring' ? 1 :
    p.phase === 'lifting' ? ease(p.phaseTime / RESTOCK_TIMING.lifting) :
    p.phase === 'closing' ? 1 - ease(p.phaseTime / RESTOCK_TIMING.closing) : 0;
  const mouth = {
    x: mix(16, EMPLOYEE_POUR_OFFSET.x * 100, lift) + sin(lift * PI) * 7,
    y: mix(-67 - bob, EMPLOYEE_POUR_OFFSET.y * 100, lift) - sin(lift * PI) * 18,
  };
  const empty = p.phase === 'pouring' ? ease(p.phaseTime / RESTOCK_TIMING.pouring)
    : p.phase === 'closing' || p.phase === 'leaving' ? 1 : 0;
  return { mouth, angle: .11 + lift * (2.15 + .043 * sin(clock * 7)), empty };
}

function profile(c: Canvas, p: MachineEmployee, clock: number, yaw: number): void {
  const cycle = p.distanceWalked / stride + .25;
  const strength = p.walking ? Math.min(1, p.velocity / EMPLOYEE_SPEED) : 0;
  const bob = (-3.8 + 3.46 * sin(2 * PI * cycle) ** 2) * strength;
  const hip = 50.2 + bob;
  const h = 55;
  const w = h * coat[2] / coat[3];
  const lean = strength * (.056 + .014 * cos(4 * PI * cycle));
  const top = -99.6 - bob - .33 * sin(clock * 1.93);
  const shoulderY = (shoulderPin.y - coat[1]) * h / coat[3];
  const sx = -w / 2 + (shoulderPin.x - coat[0]) * w / coat[2];
  const shoulder = { x: sx + (h - shoulderY) * sin(lean), y: top + shoulderY };
  const bag = bagPose(p, clock, bob);

  function sleeve(side: number): void {
    const start = { x: shoulder.x + side * strength * cos(2 * PI * cycle), y: shoulder.y };
    const d = side > 0 ? 17 : 4;
    const hand = {
      x: bag.mouth.x - sin(bag.angle) * d + side * cos(bag.angle) * 7,
      y: bag.mouth.y + cos(bag.angle) * d + side * sin(bag.angle) * 7,
    };
    if (side > 0 && (p.phase === 'opening' || p.phase === 'closing')) {
      const progress = p.phaseTime / RESTOCK_TIMING[p.phase];
      const pull = p.phase === 'opening' ? sin(PI * progress) ** 2 : sin(PI * Math.max(0, progress - .32) / .68) ** 2;
      hand.x = mix(hand.x, 31, pull);
      hand.y = mix(hand.y, -81, pull);
    }
    const flex = Math.max(0, 1 - hypot(hand.x - start.x, hand.y - start.y) / 34);
    const elbow = { x: mix(start.x, hand.x, .48) - 6 * flex, y: mix(start.y, hand.y, .48) + 14 * flex + .6 };
    bone(c, arm, start, elbow, .31, .53, true, true);
    bone(c, arm, elbow, hand, .53, 1, true, false);
  }

  leg(c, -1, cycle, strength, yaw, hip);
  leg(c, 1, cycle, strength, yaw, hip);
  sleeve(-1);
  c.save();
  c.translate(0, top + h);
  c.rotate(lean);
  c.drawImage(sheet, ...coat, -w / 2, -h, w, h);
  c.restore();

  c.save();
  c.translate(bag.mouth.x, bag.mouth.y);
  c.rotate(bag.angle);
  const bagWidth = 24 - bag.empty * 5;
  c.drawImage(sheet, ...fullBag, -bagWidth / 2, -3, bagWidth, 25);
  if (bag.empty) {
    c.globalAlpha *= bag.empty;
    c.drawImage(sheet, ...emptyBag, -bagWidth / 2, -3, bagWidth, 25);
  }
  c.restore();
  sleeve(1);
}

export function drawEmployee(c: Canvas, p: MachineEmployee, time: number, yaw: number, reduced: boolean): void {
  const clock = reduced ? 0 : time;
  const heading = cos(yaw);
  const turn = ease((.62 - Math.abs(heading)) / .39);
  c.save();
  c.scale(EMPLOYEE_HEIGHT / 100, EMPLOYEE_HEIGHT / 100);
  if (turn < 1) {
    c.save();
    c.globalAlpha *= 1 - turn;
    c.scale((heading < 0 ? -1 : 1) * (1 - .14 * turn), 1);
    profile(c, p, clock, Math.atan2(sin(yaw), Math.abs(heading)));
    c.restore();
  }
  if (turn > 0) {
    c.globalAlpha *= turn;
    c.scale(.91 + .09 * turn, 1);
    const h = 100 + sin(clock * 1.86) * .38;
    const w = back[2] * 100 / back[3];
    c.drawImage(sheet, ...back, -w / 2, -h, w, h);
  }
  c.restore();
}
