import type { Animal } from './simulation.ts';
import { SWAN_RAMP_SECONDS, swanCruiseTime } from './swan.ts';
import { drawSwanFlight } from './swan-flight.ts';
import { pixels, projectedSpan, TurnSurface, type View } from './turn-surface.ts';

type Brush = CanvasRenderingContext2D;
let swimming: HTMLImageElement;
let flying: HTMLImageElement;
let body: TurnSurface;
let neck: TurnSurface;

// The wing sails, channel between them, breast and tail converge at different
// rates as the back comes into view. The keel is anchored to the waterline.
const wings: View[] = [
  { degrees: -90, left: 1154, right: 1530, rows: [
    [85,1213,1297,1344,1390,1471], [147,1194,1325,1344,1358,1492],
    [202,1177,1332,1344,1354,1507], [266,1177,1269,1342,1415,1506],
    [334,1214,1288,1346,1400,1476], [397,1302,1320,1346,1376,1387]] },
  { degrees: 0, left: 10, right: 415, rows: [
    [116,207,235,255,278,308], [169,150,192,218,285,356],
    [215,119,155,190,290,361], [269,42,99,176,327,394],
    [327,28,95,165,274,339], [373,76,108,159,208,239]] },
  { degrees: 45, left: 418, right: 766, rows: [
    [105,554,591,617,646,697], [165,517,575,614,678,730],
    [207,488,551,591,661,734], [262,449,525,553,688,738],
    [336,435,484,554,647,692], [388,481,509,541,585,618]] },
  { degrees: 90, left: 797, right: 1131, rows: [
    [85,862,923,966,1014,1064], [144,842,947,966,983,1097],
    [202,811,952,966,978,1116], [268,818,912,966,1018,1112],
    [335,850,898,966,1033,1080], [400,911,936,966,996,1021]] },
];

// Keep the bill, eye and inside of the S-curve attached to the same neck
// section as it turns, even as the head occludes the neck in a front view.
const collars: View[] = [
  { degrees: -90, left: 1194, right: 1490, rows: [
    [512,1304,1319,1342,1365,1386], [589,1292,1300,1312,1359,1393],
    [632,1306,1309,1314,1332,1380], [664,1311,1314,1318,1324,1375],
    [698,1312,1315,1319,1324,1374], [735,1310,1314,1318,1322,1375],
    [798,1298,1319,1344,1363,1384], [872,1264,1305,1342,1377,1421], [962,1270,1302,1342,1379,1411]] },
  { degrees: 0, left: 23, right: 319, rows: [
    [512,96,146,178,211,266], [616,77,122,194,225,302],
    [638,73,109,181,223,308], [664,71,91,144,231,309],
    [702,70,83,98,222,304], [737,52,61,72,204,290],
    [798,151,179,204,233,251], [872,99,135,166,208,248], [962,135,154,177,200,234]] },
  { degrees: 45, left: 428, right: 724, rows: [
    [512,498,541,570,595,638], [610,485,542,575,605,663],
    [635,492,533,567,584,666], [664,490,516,545,591,666],
    [702,497,512,528,585,660], [733,491,498,507,572,646],
    [798,523,548,572,598,615], [872,478,519,556,597,643], [962,503,523,551,580,615]] },
  { degrees: 90, left: 813, right: 1109, rows: [
    [512,921,940,961,983,1001], [610,914,931,962,991,1011],
    [635,927,945,964,981,997], [664,938,950,980,984,992],
    [702,942,956,979,984,992], [733,949,961,969,977,994],
    [798,912,939,960,979,1008], [872,869,925,960,996,1055], [962,901,928,960,990,1027]] },
];

export function setSwanArt(water: HTMLImageElement, air: HTMLImageElement): void {
  swimming = water;
  flying = air;
  const paint = pixels(water);
  body = new TurnSurface(paint, wings, 308, 168, .61);
  neck = new TurnSurface(paint, collars, 148, 225, .81);
}

const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const tau = Math.PI * 2;

function glide(c: Brush, a: Animal, time: number, heading: number, reduced: boolean, unfold: number, showNeck = true): void {
  const x = Math.cos(heading), toward = Math.sin(heading);
  const side = Math.abs(x), yaw = Math.asin(toward);
  const sway = reduced ? 0 : Math.sin(time * 2.26 + a.phase);
  const nod = reduced ? 0 : Math.sin(time * 1.64 + a.phase);
  const bite = a.meal ? 1 - a.chewLeft / a.meal.duration : 0;
  const idle = !reduced && a.idle ? a.idle : null;
  const progress = idle ? idle.elapsed / idle.duration : 0;
  const rest = Math.sin(progress * Math.PI) ** 2;
  const dip = smooth(bite / .15) * smooth((.78 - bite) / .32) * (.93 + .07 * Math.cos(bite * tau * 3))
    + (idle?.habit === 'dip' ? .74 * rest : 0);
  const swallow = Math.sin(Math.PI * smooth((bite - .61) / .38));
  const crane = idle?.habit === 'look-around' ? rest * a.habitSide : 0;
  const arch = idle?.habit === 'bob' ? rest * Math.sin(progress * tau * 2) : 0;
  const collar = neck.texture(yaw);
  const direction = x < 0 ? 1 : -1;
  c.save();
  c.scale(direction, 1);
  c.translate(0, sway * 1.2 + arch * 3);
  const drawNeck = () => {
    c.save();
    const reach = smooth(side);
    c.beginPath();
    c.rect(-154, -150, 308, 149 - 19 * smooth(-toward));
    c.clip();
    // Rotate the root with the keel. Lower the head toward the surface
    // when the neck extends toward the camera instead of along the bank.
    c.translate(-side * (51 + unfold * 8) + direction * crane * 5,
      -17 + Math.min(0, toward) * 16 + arch * 5 - 4 * swallow + 41 * dip * (1 - reach));
    c.rotate(-dip * reach * 1.32 + side * (nod * .047 + swallow * .09 - unfold * .44) + direction * crane * .17);
    c.scale(1, 1 + .025 * nod + .08 * swallow - .08 * dip);
    c.drawImage(collar, -34, -84, 68, 103);
    c.restore();
  };
  // Only the neck's base crosses the wing line. Its exposed upper section
  // stays fully opaque as the shoulder moves from behind to in front of it.
  const exposed = smooth((toward + .7) / .57);
  if (showNeck && exposed < 1) drawNeck();
  c.save();
  c.rotate(.013 * sway * side - toward * side * .11);
  const span = 154 * projectedSpan(yaw, .61);
  const rise = 78 + 3 * toward + 1.4 * nod - 32 * unfold;
  c.drawImage(body.texture(yaw), -span/2, 3 - rise, span, rise);
  c.restore();
  if (showNeck && exposed > 0) {
    c.globalAlpha *= exposed;
    drawNeck();
  }
  c.restore();
}

export function drawSwan(c: Brush, a: Animal, time: number, heading: number, reduced: boolean): void {
  const flight = a.flight;
  if (!flight) return glide(c, a, time, heading, reduced, 0);
  const arriving = flight.passage === 'arrival';
  const ramp = SWAN_RAMP_SECONDS[flight.passage ?? 'departure'];
  const fromWater = arriving ? flight.duration - flight.elapsed : flight.elapsed;
  const amount = smooth(fromWater / ramp);
  // Time the last upstroke from touchdown so every route ends in a flare.
  // On launch the first strokes are stronger, settling to 2.5 beats/sec.
  const cruise = swanCruiseTime(fromWater, ramp);
  const rate = Math.PI * a.profile.flight!.flapRate;
  const beat = reduced ? .81 : arriving ? 2.15 - cruise * rate
    : 1.8 + (fromWater + .4 * (fromWater - cruise)) * rate + a.phase;
  drawSwanFlight(c, flying, swimming, heading, beat, amount, reduced,
    showNeck => glide(c, a, time, heading, reduced, Math.min(1, amount / .53), showNeck));
}
