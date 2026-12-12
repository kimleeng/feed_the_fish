// View-dependent texture mapping for the painted birds. The pins on each
// horizontal section follow the same anatomical features in every view.
// The section edges are fixed, but eyes, beak, shoulders and tail can move
// independently across them as the animal turns.
type Row = readonly [y: number, ...pins: number[]];
export interface View {
  degrees: number;
  left: number;
  right: number;
  rows: readonly Row[];
}

type Brush = CanvasRenderingContext2D;

function buffer(w: number, h: number): Brush {
  const tile = document.createElement('canvas');
  tile.width = w;
  tile.height = h;
  return tile.getContext('2d')!;
}

interface Paint {
  data: Uint8ClampedArray;
  width: number;
  distance: Float32Array;
}

// Signed distance to the nearest feather edge, positive inside a silhouette.
// Interpolate the boundary as the view changes. Simply mixing opacity would
// show water through the wings and leave two faint outlines around the head.
function silhouette({ width, height, data }: ImageData): Float32Array {
  const field = new Float32Array(width * height);
  for (let i = 0; i < field.length; i++) {
    const alpha = data[4 * i + 3];
    const inside = alpha >= 128;
    if (inside !== (data[4 * i - 1] >= 128) || inside !== (data[4 * i + 7] >= 128)
      || inside !== (data[4 * (i - width) + 3] >= 128) || inside !== (data[4 * (i + width) + 3] >= 128)) {
      field[i] = Math.abs(alpha / 255 - .5);
    } else field[i] = 128;
  }
  // Two chamfer passes. The atlas has a transparent border around each view.
  for (let i = width + 1; i < field.length; i++) {
    field[i] = Math.min(field[i], field[i - 1] + 1, field[i - width] + 1,
      field[i - width - 1] + Math.SQRT2, field[i - width + 1] + Math.SQRT2);
  }
  for (let i = field.length - width - 2; i >= 0; i--) {
    field[i] = Math.min(field[i], field[i + 1] + 1, field[i + width] + 1,
      field[i + width - 1] + Math.SQRT2, field[i + width + 1] + Math.SQRT2);
  }
  for (let i = 0; i < field.length; i++) if (data[i * 4 + 3] < 128) field[i] *= -1;
  return field;
}

// Read only once, while loading the paintings. The game canvas is never read.
export function pixels(image: HTMLImageElement | HTMLCanvasElement): Paint {
  const c = image instanceof HTMLCanvasElement ? buffer(image.width, image.height) : buffer(image.naturalWidth, image.naturalHeight);
  c.drawImage(image, 0, 0);
  const sheet = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
  return { data: sheet.data, width: sheet.width, distance: silhouette(sheet) };
}

const radians = Math.PI / 180;
const step = 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

// Intersect a horizontal scanline with the registered feather, beak and
// silhouette contours. Values in the result are texture coordinates.
function section(view: View, y: number): number[] {
  const rows = view.rows;
  let i = 0;
  while (i + 2 < rows.length && rows[i + 1][0] < y) i++;
  const a = rows[i], b = rows[i + 1];
  const t = (y - a[0]) / (b[0] - a[0]);
  const points = [view.left];
  for (let k = 1; k < a.length; k++) points.push(mix(a[k], b[k], t));
  points.push(view.right);
  return points;
}

function sample({ data, distance, width }: Paint, u: number, v: number,
  out: Float32Array): void {
  const stride = 4 * width;
  const x = Math.floor(u), y = Math.floor(v);
  const offset = y * stride + 4 * x;
  const dx = u - x, dy = v - y;
  const p = y * width + x;
  out[4] = mix(mix(distance[p], distance[p+1], dx), mix(distance[p+width], distance[p+width+1], dx), dy);
  for (let i = 0; i < 4; i++) {
    const top = offset + i, bottom = top + stride;
    out[i] = mix(mix(data[top], data[top + 4], dx), mix(data[bottom], data[bottom + 4], dx), dy);
  }
}

// Project a marked point on the rotating surface into the span of the
// current view. An elongated body presents less width when facing the eye.
export function projectedSpan(angle: number, breadth: number): number {
  return Math.hypot(Math.cos(angle), breadth * Math.sin(angle));
}

export class TurnSurface {
  private cache = new Map<number, HTMLCanvasElement>();
  private scratch: Brush;

  constructor(private source: Paint, private views: View[], private width: number,
    private height: number, private breadth: number) {
    this.scratch = buffer(width, height);
  }

  private bake(degrees: number): HTMLCanvasElement {
    const cached = this.cache.get(degrees);
    if (cached) return cached;
    const c = buffer(this.width, this.height);
    const frame = c.createImageData(this.width, this.height);
    let at = 0;
    while (at + 2 < this.views.length && this.views[at + 1].degrees < degrees) at++;
    const a = this.views[at], b = this.views[at + 1];
    const t = (degrees - a.degrees) / (b.degrees - a.degrees);
    // Orthographic projection of forward and lateral offsets in pond space.
    // Normalize by the foreshortened width before sampling the two textures.
    const delta = (b.degrees - a.degrees) * radians;
    const ax = Math.sin(delta * (1 - t)) * projectedSpan(a.degrees * radians, this.breadth);
    const bx = Math.sin(delta * t) * projectedSpan(b.degrees * radians, this.breadth);
    const across = bx / (ax + bx);
    const weight = smooth(t);
    const ca = new Float32Array(5), cb = new Float32Array(5);
    const normalize = (v: View, y: number) =>
      (y - v.rows[0][0]) / (v.rows[v.rows.length - 1][0] - v.rows[0][0]);
    const levels = a.rows.map((r, i) => this.height * mix(normalize(a, r[0]), normalize(b, b.rows[i][0]), t));
    let band = 0;
    for (let y = 0; y < this.height; y++) {
      if (band + 2 < levels.length && y + .5 > levels[band + 1]) band++;
      const fall = (y + .5 - levels[band]) / (levels[band + 1] - levels[band]);
      const ay = mix(a.rows[band][0], a.rows[band + 1][0], fall);
      const by = mix(b.rows[band][0], b.rows[band + 1][0], fall);
      const au = section(a, ay), bu = section(b, by);
      let left = 0, x = 0;
      for (let i = 1; i < au.length; i++) {
        const right = this.width * mix((au[i] - a.left) / (a.right - a.left),
          (bu[i] - b.left) / (b.right - b.left), across);
        for (; x + .5 < right; x++) {
          const u = (x + .5 - left) / (right - left);
          sample(this.source, mix(au[i-1], au[i], u), ay, ca);
          sample(this.source, mix(bu[i-1], bu[i], u), by, cb);
          const fa = ca[3] * (1 - weight), fb = cb[3] * weight;
          const alpha = fa + fb;
          if (alpha < 1 || (ca[4] < -1 && cb[4] < -1)) continue;
          const p = (y * this.width + x) * 4;
          for (let k = 0; k < 3; k++) frame.data[p+k] = (ca[k]*fa + cb[k]*fb) / alpha;
          const edge = mix(ca[4], cb[4], weight);
          frame.data[p+3] = 255 * (.5 + edge / (1.7 + .13 * Math.abs(ca[4] - cb[4]) * 4 * weight * (1 - weight)));
        }
        left = right;
      }
    }
    c.putImageData(frame, 0, 0);
    // Reconcile asymmetric painted highlights gently when passing directly
    // through the front/back view. Both halves meet at the same silhouette.
    if (this.views[0].degrees === -90 && Math.abs(degrees) > 78) {
      this.scratch.setTransform(-1, 0, 0, 1, this.width, 0);
      this.scratch.globalCompositeOperation = 'copy';
      this.scratch.globalAlpha = 1;
      this.scratch.drawImage(c.canvas, 0, 0);
      this.scratch.resetTransform();
      const f = .5 * smooth((Math.abs(degrees) - 78) / 12);
      c.globalCompositeOperation = 'destination-in';
      c.globalAlpha = 1 - f;
      c.fillRect(0, 0, this.width, this.height);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = f;
      c.drawImage(this.scratch.canvas, 0, 0);
    }
    this.cache.set(degrees, c.canvas);
    return c.canvas;
  }

  // Bounded cache, 61 surfaces over the visible half-turn. The final angle
  // is sampled continuously. Add premultiplied colours in an isolated buffer
  // so partially transparent feather edges don't dim at intermediate angles.
  texture(yaw: number): HTMLCanvasElement {
    const angle = Math.min(90, Math.max(-90, yaw / radians));
    const start = Math.floor(angle / step) * step;
    const t = (angle - start) / step;
    const a = this.bake(start);
    if (t < 1e-6) return a;
    const b = this.bake(start + step);
    const c = this.scratch;
    c.globalCompositeOperation = 'copy';
    c.globalAlpha = 1 - t;
    c.drawImage(a, 0, 0);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = t;
    c.drawImage(b, 0, 0);
    return c.canvas;
  }
}
