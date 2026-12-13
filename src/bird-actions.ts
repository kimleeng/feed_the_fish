type Brush = CanvasRenderingContext2D;
type Crop = readonly [left: number, top: number, width: number, height: number];
// Flight body in profile, from the front and back, and the separated wing.
const flight: readonly Crop[][] = [
  [[42,84,468,192], [564,57,207,252], [851,55,192,261], [1101,81,419,205]],
  [[26,419,475,174], [563,397,206,237], [851,389,188,246], [1094,411,430,203]],
  [[29,751,490,168], [557,723,215,247], [842,709,202,273], [1091,728,434,223]],
];
// Profile bite, frontal bite and preening. The mallard preens facing left.
const meal: readonly Crop[][] = [
  [[38,115,538,195], [673,59,275,276], [1072,27,428,295]],
  [[51,429,506,200], [673,378,268,266], [1058,365,389,274]],
  [[28,756,546,210], [683,701,252,287], [1059,676,450,298]],
];

let flyers: HTMLImageElement;
let feeding: HTMLImageElement;
let swimming: HTMLImageElement;
const back: Crop[] = [[1296,166,202,151],[1299,473,199,148],[1297,789,205,164]];
const smooth = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

// Outlines on the original paintings. The head and neck travel further round
// the turn than the breast, so they need to be free of the shoulder feathers.
const faces = [
  ['M638 55H711L716 125Q710 190 673 189Q631 187 632 125Z',
   'M630 397H714V477L685 503H653L630 473Z',
   'M635 722H702L709 790L686 827H654L627 786Z'],
  ['M755 183Q806 96 860 182Q876 219 826 279L825 335H787L788 278Q747 223 755 183Z',
   'M762 521Q794 430 855 499Q886 534 833 603L826 645H805L798 597Q762 575 762 521Z',
   'M770 860Q802 802 844 846Q879 885 829 946L823 988H807L798 945Q763 913 770 860Z'],
];
const heads: HTMLCanvasElement[][] = [[], []];
const fronts: HTMLCanvasElement[][] = [[], []];

export function setActionArt(flightSheet: HTMLImageElement, mealSheet: HTMLImageElement, swimSheet: HTMLImageElement): void {
  flyers = flightSheet;
  feeding = mealSheet;
  swimming = swimSheet;
  for (const [action, sheet] of [flyers, feeding].entries()) {
    for (let i = 0; i < 3; i++) {
      const [x, y, w, h] = (action ? meal : flight)[i][1];
      const face = heads[action][i] = document.createElement('canvas');
      face.width = w;
      face.height = h;
      const f = face.getContext('2d')!;
      f.translate(-x, -y);
      f.clip(new Path2D(faces[action][i]));
      f.drawImage(sheet, 0, 0);
      // Fill the portion of the breast behind the articulated neck from
      // its own flanks. Keep both sides of the original feather pattern.
      const torso = fronts[action][i] = document.createElement('canvas');
      torso.width = w;
      torso.height = h;
      const t = torso.getContext('2d')!;
      const end = action ? h * .88 : h * .73;
      const top = action ? 0 : h * .25;
      t.beginPath();
      t.ellipse(w * .5, h * (action ? .43 : .65), w * .52, h * (action ? .45 : .435), 0, Math.PI * 2, 0, true);
      t.clip();
      t.drawImage(sheet, x, y + top, w, end - top, 0, top, w, end - top);
      const inset = action ? h * .31 : top;
      t.drawImage(sheet, x + w * .17, y + inset, w * .11, end - inset, w * .17, inset, w * .34, end - inset);
      t.drawImage(sheet, x + w * .74, y + inset, w * .11, end - inset, w * .50, inset, w * .35, end - inset);
      if (!action) t.drawImage(sheet, x, y + end, w, h - end, 0, end, w, h - end);
    }
  }
}

function body(c: Brush, index: number, yaw: number, eating: boolean): void {
  const x = Math.cos(yaw), z = Math.sin(yaw);
  const a = eating ? 1 : 0;
  const [u, v, w, h] = (eating ? meal : flight)[index][0];
  const sheet = eating ? feeding : flyers;
  const towards = z > 0;
  const side = smooth((x - .3) / .29);
  const turn = smooth((Math.abs(z) - .57) / .315);
  const width = Math.hypot((eating ? .88 : .835) * x, (eating ? .54 : .45) * z);
  const height = eating ? .39 : .395;
  const bx = (eating ? -.063 : -.127) * x;
  const by = eating ? -.17 : -.005;
  const tilt = x * z * .28;
  const headX = (eating ? .49 : .345) * x * (1 - .09 * z * z);
  const headY = (eating ? -.175 : -.112) + z * (eating ? .035 : .033) - (eating ? 0 : .012 * z * z);
  const face = smooth((Math.abs(yaw) - .75) / .48);
  const seam = eating ? .767 : .765;
  const base = c.globalAlpha;

  // Match asymmetric brush highlights on either side of the mirror seam.
  // Composite each part independently to keep the near cheek opaque.
  function frontal(draw: () => void) {
    draw();
    if (eating && x < .30) {
      c.save();
      c.scale(-1, 1);
      c.globalAlpha *= .5 * (1 - smooth(x / .30));
      draw();
      c.restore();
    }
  }

  function neck() {
    const base = c.globalAlpha;
    c.save();
    c.translate(headX, headY);
    if (face < 1) {
      c.save();
      c.globalAlpha = base * (1 - smooth((face - .25) / .66));
      c.rotate(tilt * .65);
      if (!eating && towards) c.transform(1 - .28 * face, .65 * face, 0, 1, 0, 0);
      const scale = (eating ? 1.15 : 1.09) * (.65 + .35 * x);
      const start = eating ? .702 : .67;
      c.beginPath();
      c.moveTo(-.3, -.24);
      c.lineTo(.24, -.24);
      c.lineTo(.24, .23);
      c.lineTo(-.056, .23);
      c.lineTo(-.056, eating ? .085 : .15);
      c.lineTo(-.3, eating ? .03 : .09);
      c.clip();
      c.drawImage(sheet, u + w * start, v, w * (1 - start), h,
        (start - (eating ? .86 : .82)) * scale, eating ? -.19 : -.10, scale * (1 - start), height);
      c.restore();
    }
    if (face > 0) {
      c.globalAlpha = base * face;
      if (towards) {
        c.transform(1, 0, x * (eating ? .59 : .91), 1, 0, 0);
        const size = eating ? .53 : .47;
        const center = eating ? [.488, .536, .52][index] : .51;
        frontal(() => c.drawImage(heads[a][index], -size * center,
          eating ? -.34 : -.115 - .047 * x, size, eating ? .53 : .50));
      } else if (!eating) {
        const [l, t, b, d] = flight[index][2];
        c.drawImage(flyers, l + b * .29, t, b * .42, d * .24, -.097, -.112, .194, .132);
      }
    }
    c.restore();
  }

  const cover = smooth(-z / .50);
  if (cover > 0) {
    c.globalAlpha = base * smooth(cover * 2);
    neck();
    c.globalAlpha = base;
  }
  c.save();
  c.translate(bx, by);
  c.rotate(tilt);
  if (side > 0) {
    c.save();
    c.beginPath();
    c.roundRect(-width / 2, -height * .5, width, height, [0, .08, .105, 0]);
    c.clip();
    c.globalAlpha = base * side;
    c.drawImage(sheet, u, v, w * seam, h, -width / 2, -height * .5, width, height);
    c.restore();
  }
  if (turn > 0) {
    c.globalAlpha = base * turn;
    if (towards) {
      frontal(() => c.drawImage(fronts[a][index], -width / 2, eating ? -.246 : -.23, width, eating ? .49 : .50));
    } else if (eating) {
      c.beginPath();
      c.ellipse(0, -.013, width * .51, .20, 0, 0, Math.PI * 2);
      c.clip();
      frontal(() => c.drawImage(swimming, ...back[index], -width / 2, -.22, width, .41));
    } else {
      const [l, t, b, d] = flight[index][2];
      c.drawImage(flyers, l, t + d * .23, b, d * .77, -width / 2, -.168, width, .43);
    }
  }
  c.restore();
  if (cover < 1) {
    c.globalAlpha = base * (1 - cover);
    neck();
    c.globalAlpha = base;
  }
}

export function peck(c: Brush, index: number, yaw: number, amount: number, preen: boolean): void {
  const x = Math.cos(yaw), z = Math.sin(yaw);
  c.save();
  c.rotate((amount - .8) * (preen ? .34 : .22) * x);
  if (preen) {
    const w = Math.hypot(.91 * x, .56 * z);
    if (index === 0) c.scale(-1, 1);
    c.rotate(x * z * .32);
    c.drawImage(feeding, ...meal[index][2], -w / 2, -.525, w, .55);
  } else body(c, index, yaw, true);
  c.restore();
}

// The painted wing is pinned to the shoulder and wrist. Its lift, retreat and
// flex are projected separately so the tips trail on reversal of each beat.
export function wing(c: Brush, index: number, yaw: number, side: number, phase: number, reach: number): void {
  const [x, y, w, h] = flight[index][3];
  const span = (index === 2 ? 1.18 : index === 1 ? .88 : 1) * reach;
  const dx = Math.cos(yaw), dy = Math.sin(yaw);
  const lift = .28 + .96 * Math.sin(phase);
  const flex = .92 - .08 * Math.cos(phase);
  const sweep = -.25 - Math.cos(phase) * .17;
  const along = Math.cos(lift) * side;
  const tipX = span * (sweep * dx - along * dy);
  const tipY = span * (.46 * (sweep * dy + along * dx) - Math.sin(lift));
  const rootX = -.128 * side * dy;
  const rootY = .045 * side * dx;
  // Chord points toward the tail. A slight camber keeps it readable in profile.
  const blade = .33 * side * dy ** 2;
  const fore = -dx * .47 * reach - tipY * blade;
  const down = (.09 - dy * .15) * reach + tipX * blade;
  const lag = (.72 * Math.sin(phase - .52) - Math.sin(phase)) * span;
  const endX = tipX * flex;
  const endY = tipY - lag * .32;
  const length = Math.max(.001, Math.hypot(endX, endY));
  const acrossX = -endY / length;
  const acrossY = endX / length;
  // A finite feather thickness keeps the leading edge and the wrist
  // attached even when a flat painted wing would turn perfectly edge-on.
  const projected = acrossX * fore + acrossY * down;
  const thickness = Math.hypot(projected, .22 * reach);
  const chordX = acrossX * thickness * side;
  const chordY = acrossY * thickness * side;
  const wrist = .48;
  const bend = (dx * span * .073 * acrossX + lag * .26 * acrossY) * smooth(length / .38);
  const wristX = wrist * endX + acrossX * bend;
  const wristY = wrist * endY + acrossY * bend;
  c.save();
  c.translate(rootX, rootY);
  c.save();
  c.transform(wristX, wristY, chordX, chordY, 0, 0);
  c.drawImage(flyers, x, y, w * (wrist + .01), h, -.06, -.46, 1.08, 1);
  c.restore();
  c.translate(wristX, wristY);
  c.transform(endX - wristX, endY - wristY, chordX, chordY, 0, 0);
  c.drawImage(flyers, x + w * wrist, y, w * (1 - wrist), h, -.01, -.46, 1.01, 1);
  c.restore();
}

export function fly(c: Brush, index: number, yaw: number, phase: number, reach: number): void {
  // At the front both shoulders run behind the breast, and at the back
  // both sit over it. Ease the transition without moving either wing twice.
  const z = Math.sin(yaw);
  const near = 1 - smooth((z - .14) / .66);
  const far = smooth((-z - .3) / .61);
  const alpha = c.globalAlpha;
  if (far < 1) {
    c.globalAlpha = alpha * smooth((1 - far) * 3);
    wing(c, index, yaw, -1, phase, reach);
  }
  if (near < 1) {
    c.globalAlpha = alpha * smooth((1 - near) * 3);
    wing(c, index, yaw, 1, phase, reach);
  }
  c.globalAlpha = alpha;
  body(c, index, yaw, false);
  if (far > 0) {
    c.globalAlpha = alpha * far;
    wing(c, index, yaw, -1, phase, reach);
  }
  if (near > 0) {
    c.globalAlpha = alpha * near;
    wing(c, index, yaw, 1, phase, reach);
  }
  c.globalAlpha = alpha;
}
