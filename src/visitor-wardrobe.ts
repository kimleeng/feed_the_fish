import { pixels, TurnSurface, type View } from './turn-surface.ts';
type Box = [number, number, number, number];
type Costume = [Box, Box, Box, Box];

// Profile and back of the garment, sleeve with hand, leg with shoe.
// Each row has a single silhouette and lighting across all the poses.
export const costumes: Costume[] = [
  [[80,24,185,351],[369,26,242,350],[738,23,120,367],[1031,22,156,363]],
  [[55,407,217,388],[365,412,248,383],[737,417,118,379],[1037,424,144,372]],
  [[61,818,227,412],[361,817,266,413],[731,828,129,397],[1033,835,153,388]],
  [[65,11,197,392],[367,15,257,383],[750,15,124,391],[1017,10,175,390]],
  [[68,430,217,363],[366,427,257,366],[753,434,119,365],[1012,429,179,366]],
  [[40,814,249,426],[343,814,297,426],[742,825,126,396],[1017,830,155,404]],
  [[78,35,190,342],[357,37,233,336],[711,38,127,363],[987,26,180,372]],
  [[37,434,255,383],[321,442,311,372],[702,445,145,362],[1002,451,179,357]],
  [[64,855,210,340],[341,857,267,337],[705,864,135,369],[988,855,180,380]],
  [[40,25,264,361],[358,29,299,358],[746,36,138,347],[1007,49,183,324]],
  [[35,438,284,370],[349,440,327,371],[747,449,138,358],[1010,464,176,340]],
  [[80,853,211,364],[375,853,255,358],[728,866,145,361],[994,868,194,359]],
];

type Pin = [number, number]; // x and y as percentages within a crop
type Pins = [number, number, number, number, number, number, number, number, number];
// Shoulder, elbow, fingers, hip, knee, ankle, shoe top, collar and shoulder socket.
export const pins: Pins[] = [
  [42, 40, 70, 30, 29, 28, 82, 50, 42],
  [47, 46, 68, 33, 22, 31, 78, 53, 47],
  [45, 43, 68, 32, 23, 28, 79, 49, 43],
  [45, 37, 67, 36, 25, 26, 82, 51, 40],
  [45, 39, 57, 38, 29, 29, 83, 40, 39],
  [54, 42, 58, 37, 23, 30, 78, 47, 43],
  [46, 44, 61, 39, 33, 39, 73, 44, 48],
  [51, 46, 70, 34, 23, 30, 78, 50, 54],
  [47, 45, 67, 41, 33, 35, 75, 44, 50],
  [55, 39, 46, 33, 23, 29, 75, 50, 51],
  [55, 40, 47, 35, 27, 32, 73, 50, 49],
  [61, 41, 62, 40, 34, 38, 76, 46, 45],
];

// Dimensions in a skeleton with a standing height of 100. Coat and skirt
// widths are independent of limb length. The skirt hem follows the knees.
const cut = [
  [20, 25, 39], [35, 38, 58], [36, 39, 58],
  [21, 26, 40], [23, 27, 36], [37, 41, 57],
  [24, 28, 38], [39, 43, 49], [24, 29, 38],
  [40, 44, 49], [40, 44, 50], [24, 29, 39],
];

type Brush = CanvasRenderingContext2D;
type Point = { x: number; y: number };
interface Part {
  image: HTMLImageElement | HTMLCanvasElement;
  box: Box;
  top: Pin; joint: Pin; tip: Pin;
  width: number;
}
export interface Outfit {
  cloth: TurnSurface;
  width: number; backWidth: number; height: number;
  collar: number; shoulder: number;
  arm: Part; leg: Part; farArm: Part; farLeg: Part;
}

const wardrobe: Outfit[] = [];

// Put the far limbs in the cooler light reflected from the pond. Prepare
// the crops once, so crossing legs stay distinct even on a small screen.
function shade(part: Part): Part {
  const [x,y,w,h] = part.box;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.drawImage(part.image,x,y,w,h,0,0,w,h);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = '#27214036';
  c.fillRect(0,0,w,h);
  return { ...part, image: canvas, box: [0,0,w,h] };
}

export function setCostumes(images: HTMLImageElement[]): void {
  // Pack just the two torso views at twice their maximum on-screen size
  // before computing the distance field. Keep limbs at source resolution.
  const canvas = document.createElement('canvas');
  canvas.width = 2 * 188; canvas.height = costumes.length * 252;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  for (const [i, row] of costumes.entries()) {
    const image = images[Math.floor(i / 3)];
    for (let k = 0; k < 2; k++) {
      const [x,y,w,h] = row[k];
      const left = k * 188 + 4, top = i * 252 + 4;
      // The short summer sleeves have an open armhole. Line it with
      // matching fabric as the shoulder moves around to the back.
      if (i >= 6 && !k) {
        const [u,v,a,b] = row[1];
        const dress = cut[i][2] > 45;
        c.drawImage(image, u+a*.39,v+b*.16,a*.19,b*.15,
          left+(dress ? 70 : 56),top+25,dress ? 41 : 66,dress ? 62 : 102);
      }
      c.drawImage(image, x-3,y-3,w+6,h+6, left,top,180,244);
    }
  }
  const paint = pixels(canvas);
  for (const [i, [, ,arm,leg]] of costumes.entries()) {
    const child = i >= 6;
    const image = images[Math.floor(i / 3)];
    const [sx, ex, fx, hx, kx, ax, boot, collar, shoulder] = pins[i];
    const [width, backWidth, height] = cut[i];
    const view = (k: number): View => {
      const x = k*188, y = i*252;
      const seam = x+4+1.8*(k ? 50 : shoulder);
      return { degrees: k*90, left: x, right: x+187, rows: [
        [y, x+94], [y+51, seam], [y+144, x+94], [y+251, x+94],
      ] };
    };
    const sleeve: Part = { image, box: arm, width: child ? 13 : 11.6,
      top: [sx,14], joint: [ex,51], tip: [fx,98] };
    const trouser: Part = { image, box: leg, width: child ? 18 : (height > 45 ? 16.8 : 18.5),
      top: [hx,5], joint: [kx,45], tip: [ax,boot] };
    wardrobe[i] = {
      cloth: new TurnSurface(paint, [view(0),view(1)], 132, height > 45 ? 202 : 144, backWidth / width),
      width, backWidth, height, collar: collar / 100, shoulder: shoulder / 100,
      arm: sleeve, leg: trouser, farArm: shade(sleeve), farLeg: shade(trouser),
    };
  }
}

export function outfit(child: boolean, look: number): Outfit {
  return wardrobe[look + (child ? 6 : 0)];
}

// A change of basis maps the two pins exactly to the joint centres.
// The slightly overlapping pieces include the curve of the joint on both
// sides of a bend. Their painted edges define the silhouette.
export function segment(c: Brush, part: Part, first: boolean, a: Point, b: Point): void {
  const {image, box: [x,y,w,h], width} = part;
  const [u,v] = first ? part.top : part.joint;
  const [s,t] = first ? part.joint : part.tip;
  const dx = b.x-a.x, dy = b.y-a.y, length = Math.max(.1, Math.hypot(dx,dy));
  const top = first ? 0 : v - 11;
  const bottom = first ? t + 11 : t === 98 ? 100 : t + 5;
  c.save();
  c.transform(dy / length,-dx / length,dx / length,dy / length,a.x,a.y);
  // Round the overlap about the joint, especially on the outside of a
  // bent knee where the corners of a rectangular crop would stick out.
  const radius = width * (part.tip[1] === 98 ? .32 : .24);
  c.beginPath();
  c.rect(-width,first ? -width : 0,2 * width,length + width);
  c.moveTo(radius,first ? length : 0);
  c.arc(0,first ? length : 0,radius,0,2 * Math.PI);
  c.clip();
  c.transform(1,0,(u-s)*width/(100*length),1,0,0);
  c.drawImage(image,x,y+top*h/100,w,(bottom-top)*h/100,
    -u*width/100, (top-v)*length/(t-v), width, (bottom-top)*length/(t-v));
  c.restore();
}

// Shoes rotate on the paving, independently of the angle of the shin.
export function shoe(c: Brush, part: Part, depth: number, height: number): void {
  const { image, box: [x,y,w,h], width, tip: [u,v] } = part;
  const start = (v - 3) / 100;
  const span = width * (1 - .34 * depth);
  const pivot = u / 100 + (.5 - u / 100) * depth;
  c.drawImage(image,x,y+start*h,w,h*(1-start),-span*pivot,-height,span,height);
}
