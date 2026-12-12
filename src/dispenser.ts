import type { PondSimulation } from './simulation.ts';
import { COIN_PRICE, MACHINE_CAPACITY } from './vending.ts';
import { pelletStockLevel } from './pellet-stock-art.ts';
import { EMPTY_HAND_ICON } from './hand-icon.ts';

type Brush = CanvasRenderingContext2D;
type Region = readonly [number, number, number, number];

// The empty painted hopper is the reference coordinate system for all the
// moving parts. Its mouth is at (249, 55) and its foot sits on row 1009.
const parts = {
  body: [22, 10, 455, 1008],
  cap: [543, 14, 399, 293],
  pellets: [510, 351, 448, 283],
  crank: [516, 680, 387, 272],
  coin: [965, 725, 260, 261],
  star: [1262, 737, 246, 225],
  hand: [1054, 2, 439, 699],
} as const;

let sheet: HTMLImageElement;

function paint(c: Brush, part: Region, x: number, y: number, w: number, h: number): void {
  c.drawImage(sheet, ...part, x, y, w, h);
}

export function setDispenserArt(image: HTMLImageElement): void {
  sheet = image;
  // CSS animates the complete cutouts, keeping the crank's spindle fixed.
  const overlays: [string, Region][] = [
    ['.machine-handle', parts.crank],
    ['.coin-button canvas', parts.coin],
    ['.machine-pile', parts.pellets],
    ['.collected-pellets', parts.pellets],
  ];
  for (const [selector, part] of overlays) {
    const canvas = document.querySelector<HTMLCanvasElement>(selector)!;
    canvas.width = part[2];
    canvas.height = part[3];
    paint(canvas.getContext('2d')!, part, 0, 0, canvas.width, canvas.height);
  }
}

function paintHopper(c: Brush, level: number): void {
  paint(c, parts.body, parts.body[0], parts.body[1], parts.body[2], parts.body[3]);
  if (level > 0) {
    // Drop the mound behind the curved wall of the glass, preserving pellet
    // size and the uneven silhouette as it descends. Restore the reflections.
    c.save();
    c.clip(new Path2D('M50 184 Q28 346 164 382 Q253 405 336 380 Q468 338 448 184Z'));
    const top = 353 - 166 * (level / MACHINE_CAPACITY) ** .82;
    paint(c, parts.pellets, 48, top, 400, 228);
    c.globalAlpha *= .17;
    c.drawImage(sheet, 30, 180, 430, 225, 30, 180, 430, 225);
    c.restore();
  }
  // Slim brass-edged slot in the enamel band above the crank.
  c.fillStyle = '#ffdb88';
  c.fillRect(221, 415, 60, 10);
  c.fillStyle = '#53282a';
  c.fillRect(224, 416, 54, 7);
}

function paintLid(c: Brush, open: number): void {
  c.save();
  c.translate(124, 55);
  c.rotate(-2.05 * open * open * (3 - 2 * open));
  paint(c, parts.cap, -42, -171, 334, 214);
  c.restore();
}

export function drawDispenser(c: Brush, world: PondSimulation): void {
  c.save();
  c.scale(.144, .15625);
  c.translate(-249, -1009);
  paintHopper(c, pelletStockLevel(world.machine.fillFraction));
  paintLid(c, world.employee.lidOpen);
  paint(c, parts.crank, 202, 424, 174, 122);
  const plaque = new Path2D();
  plaque.roundRect(174, 648, 150, 73, 13);
  c.fillStyle = '#ffefbe';
  c.strokeStyle = '#903a16';
  c.lineWidth = 6;
  c.fill(plaque);
  c.stroke(plaque);
  c.fillStyle = '#58291a';
  c.font = 'bold 58px Georgia, serif';
  c.textAlign = 'center';
  c.fillText(COIN_PRICE + ' kr', 249, 705);
  c.restore();
}

export function paintMachineCloseup(c: Brush, level: number): void {
  c.canvas.width = 520;
  c.canvas.height = 780;
  c.save();
  c.translate(11, 138);
  const housing = new Path2D();
  housing.rect(0, -138, 500, 758);
  c.clip(housing);
  paintHopper(c, level);
  paintLid(c, 0);
  c.restore();
}

export function paintHand(c: Brush, frame: number, collecting = false): void {
  c.save();
  const scale = c.canvas.width / 100;
  c.scale(scale, scale);
  c.translate(50, 50);
  if (!collecting) c.rotate(-.43 + .09 * Math.cos(frame * 2));
  paint(c, parts.hand, -43, -50, 98, 156);
  if (frame !== EMPTY_HAND_ICON) {
    c.rotate(Math.sin(frame * 2) * .24);
    const width = 39 + frame % 4 * 3;
    paint(c, parts.pellets, -width / 2, -13 + frame % 3, width, width * .62);
    if (frame >= 10) paint(c, parts.star, -17, -19, 34, 32);
  }
  c.restore();
}
