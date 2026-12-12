type Brush = CanvasRenderingContext2D;
type Paint = HTMLImageElement;

const depth = .46;
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// Paint one section of wing from its shoulder-to-tip and leading-to-trailing
// vectors. In atlas pixels those two axes are (610,-450) and (200,270).
function feathers(c: Brush, atlas: Paint, side: number, x: number, y: number, chordX: number, chordY: number,
  start: number, end: number): void {
  const det = 610 * 270 + 450 * 200;
  const projectedArea = x * chordY - y * chordX;
  const under = side * projectedArea < 0;
  // Even an edge-on wing has a rounded leading edge. Include the thickness
  // of the feather shafts when the projected surface approaches zero area.
  const length = Math.hypot(x, y);
  const thickness = Math.abs(projectedArea) / Math.max(1, length);
  if (thickness < 13) {
    c.save();
    c.globalAlpha *= smooth(1 - thickness / 13);
    c.translate(x * (start < 0 ? 0 : start), y * (start < 0 ? 0 : start));
    c.rotate(Math.atan2(y, x));
    c.beginPath();
    c.ellipse(length * .24, 0, length * .31, start < 0 ? 4.7 : 3.2, 0, 0, Math.PI * 2);
    c.clip();
    c.drawImage(atlas, 344, 675, 255, 133, -length * .07, -5, length * .62, 10);
    c.restore();
  }
  c.save();
  c.transform(x, y, chordX, chordY, 0, 0);
  c.beginPath();
  c.rect(start, -1, end - start, 2.4);
  c.clip();
  c.transform(270 / det, 450 / det, -200 / det, 610 / det, 0, 0);
  c.translate(under ? -833 : -139, -905);
  // The cut between the two painted wings runs diagonally.
  c.beginPath();
  c.moveTo(820, 369);
  c.lineTo(780, 632);
  c.lineTo(675, 864);
  c.lineTo(601, 1024);
  c.lineTo(under ? 1536 : 0, 1024);
  c.lineTo(under ? 1536 : 0, 369);
  c.closePath();
  c.clip();
  c.drawImage(atlas, 0, 369, 1536, 655, 0, 369, 1536, 655);
  c.restore();
}

// The right and left shoulders are independent, with fixed anatomical sides
// throughout a turn. In the pond plane forward = (u,v), lateral = (-v,u).
function wing(c: Brush, atlas: Paint, side: number, u: number, v: number, beat: number, amount: number): void {
  const lift = .24 + Math.sin(beat) * .97;
  const lag = .24 + Math.sin(beat - .52) * 1.06;
  const reach = .26 + .74 * amount;
  const span = 116 * reach;
  const sweep = -(41 + Math.cos(beat - .45) * 13) * reach;
  const chord = (57 + 10 * Math.cos(beat - .4)) * reach;
  const chordX = -u * chord;
  const chordY = -v * (depth + .23 * v * v) * chord + 9 * reach * Math.sin(beat + .68) * u * u;

  c.save();
  c.globalAlpha *= smooth(amount * 3);
  c.translate(u * 20 - v * side * 14, depth * (v * 20 + u * side * 14) - 25);
  // The forewing lifts before the outer flight feathers. Both sections share
  // a wrist axis, so the trailing primaries stay joined at every angle.
  const wrist = .48;
  const inner = side * span * Math.cos(lift);
  const x = (sweep + 17 * reach) * u - inner * v;
  const y = ((sweep + 17 * reach) * v + inner * u) * depth - span * Math.sin(lift);
  feathers(c, atlas, side, x, y, chordX, chordY, -.27, wrist + .008);
  const outer = side * span * Math.cos(lag);
  const endX = (sweep - 16 * reach) * u - outer * v;
  const endY = ((sweep - 16 * reach) * v + outer * u) * depth - span * Math.sin(lag);
  c.translate((x - endX) * wrist, (y - endY) * wrist);
  feathers(c, atlas, side, endX, endY, chordX, chordY, wrist - .008, 1.23);
  c.restore();
}

// The neck lifts from the shoulders and curves over at the crown as the
// swan brakes. Join the two poses at the eye, keeping the bill free to dip.
function archNeck(c: Brush, air: Paint, u: number, v: number, tuck: number): void {
  const dy = v * depth;
  const root = 56 - 8 * tuck;
  let x = root * u, y = root * dy + 1;
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const s = 1 - t;
    const reach = 56 + 60 * t;
    const high = 48 * s ** 3 + 3 * s * t * (65 * s + 53 * t) + 89 * t ** 3;
    const rise = (48 * dy + 1) * s ** 3 - 3 * s * t * (37 * s + 77 * t) + (16 * v - 47) * t ** 3;
    const nx = u * (reach + (high - reach) * tuck);
    const ny = (reach * dy + 1 - 7 * t) * (1 - tuck) + rise * tuck;
    const length = Math.hypot(ny - y, nx - x);
    const radius = 4.7 + 4 * tuck + 1.8 * s ** 3;
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(ny - y, nx - x));
    c.scale(-1, u < 0 ? -1 : 1);
    c.beginPath();
    c.roundRect(-length - radius, -radius, length + radius * 2, 2 * radius, radius);
    c.clip();
    c.drawImage(air, 514 - 19 * i, 187 - 8 * t, 88, 64,
      -length - radius, -radius, length + radius * 2, 2 * radius);
    c.restore();
    x = nx; y = ny;
  }
  c.translate(x, y);
}

function body(c: Brush, air: Paint, water: Paint, u: number, v: number, tuck: number, showNeck: boolean): void {
  const dy = v * depth;
  const along = Math.hypot(u, dy);
  const endView = smooth(1 - (Math.abs(u) - (v < 0 ? .29 : .19)) / .33);
  const size = .145;
  c.save();
  c.translate(0, -23);
  c.save();
  c.transform(-u, -dy, -dy / along, u / along, 0, 0);
  c.scale(size, size);
  // Cross the vertical smoothly. Turn the back of the plumage toward the
  // light by rotating the cylinder around its own long axis.
  const blend = smooth((.37 - u) / .74);
  const torso = (flip: number, weight: number) => {
    if (!weight) return;
    c.save();
    c.globalAlpha *= weight;
    c.scale(1, flip);
    // At cruise the straight neck is part of the original flight painting.
    const start = tuck ? 600 : 236;
    c.drawImage(air, start, 30, 1536 - start, 335, start - 989, -181, 1536 - start, 335);
    c.restore();
  };
  torso(1, Math.min(1, (1 - blend) * 2));
  torso(-1, Math.min(1, blend * 2));
  c.restore();
  if (!showNeck) { c.restore(); return; }

  if (tuck) archNeck(c, air, u, v, tuck);
  else c.translate(116 * u, 116 * dy - 6 * Math.abs(u));
  if (endView < 1) {
    c.save();
    c.globalAlpha *= Math.min(1, (1 - endView) * 2);
    c.scale(u > 0 ? -1 : 1, 1);
    // Subtract the beak's painted downward pitch as its silhouette aligns
    // with the end-on bill. This keeps both tips on the same trajectory.
    const pitch = -Math.atan2(dy, Math.abs(u)) + .55 * smooth((.8 - Math.abs(u)) / .46);
    c.rotate(pitch * (1 - tuck) - .84 * tuck);
    c.scale((.44 + .56 * along) * (1 + .2 * tuck), 1 + .2 * tuck);
    c.beginPath();
    c.roundRect(-173 * size, -79 * size, 240 * size, 179 * size, [0, 13, 13, 0]);
    c.clip();
    c.drawImage(air, 22, 86, 275, 179, -173 * size, -79 * size, 275 * size, 179 * size);
    c.restore();
  }
  if (endView > 0) {
    c.globalAlpha *= Math.min(1, endView * 2);
    c.rotate(-Math.atan2(u, Math.abs(dy)) * Math.sign(v));
    if (v > 0) {
      c.beginPath(); c.ellipse(0, 3, 10, 17, 0, 0, Math.PI * 2); c.clip();
      c.drawImage(water, 900, 514, 121, 228, -10, -11, 20, 32);
    } else {
      c.beginPath(); c.ellipse(0, 0, 9.5, 10, 0, 0, Math.PI * 2); c.clip();
      c.drawImage(water, 1285, 514, 115, 158, -9, -10, 18, 19);
    }
  }
  c.restore();
}

export function drawSwanFlight(c: Brush, flying: Paint, swimming: Paint, heading: number, beat: number,
  amount: number, reduced: boolean, drawPerched: (showNeck: boolean) => void): void {
  const u = Math.cos(heading), v = Math.sin(heading);
  const near = u < 0 ? -1 : 1;
  c.save();
  c.translate(0, reduced ? 0 : amount * 3.5 * Math.sin(beat - 1.47));
  wing(c, flying, -near, u, v, beat, amount);
  // When viewed along the keel, neither shoulder should cover the neck.
  const over = smooth((Math.abs(u) - .08) / .35);
  if (over < 1) wing(c, flying, near, u, v, beat, amount);
  // Blend the plumage, but always render a single opaque head and bill.
  const airborne = smooth((amount - .41) / .24);
  if (airborne < 1) {
    c.save();
    c.globalAlpha *= Math.min(1, (1 - airborne) * 2);
    drawPerched(airborne < .5);
    c.restore();
  }
  if (airborne > 0) {
    c.save();
    c.globalAlpha *= Math.min(1, airborne * 2);
    body(c, flying, swimming, u, v, smooth((1 - amount) / .47), airborne >= .5);
    c.restore();
  }
  if (over > 0) {
    c.globalAlpha *= over;
    wing(c, flying, near, u, v, beat, amount);
  }
  c.restore();
}
