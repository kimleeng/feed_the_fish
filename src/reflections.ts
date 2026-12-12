import Phaser from 'phaser';
import { POND, type Animal } from './simulation.ts';
import { WaterShimmer } from './water.ts';
import type { Pose } from './motion.ts';
import type { WindState } from './wind.ts';

// Sample horizontal bands of the garden in wind-driven waves. This wash
// sits between fish bodies and raised snouts.
export function paintSurface(ctx: CanvasRenderingContext2D, garden: HTMLImageElement, wind: WindState, still: boolean): void {
    const time = still ? 0 : wind.time;
    const amplitude = still ? 0 : 1.4 + wind.strength * 3;
    const left = POND.x - POND.rx, width = 2 * POND.rx;
    const scale = garden.width / 1200;
    // Four world units map to whole device rows at every supported zoom.
    // Sample upstream of each crest so the bank itself stays perfectly still.
    for (let y = Math.floor((POND.y - POND.ry) / 4) * 4; y < POND.y + POND.ry; y += 4) {
      const offset = amplitude * (Math.sin(y * .22 - time * 1.7) + .55 * Math.sin(y * .51 + time * 2.4));
      ctx.drawImage(garden, (left + offset) * scale, y * scale, width * scale, 4 * scale,
        left, y, width, 4);
    }
}

// Draw each glint as a native ellipse. Building a Phaser polygon per highlight
// would allocate thousands of temporary points per frame.
export class Glints extends Phaser.GameObjects.Graphics {
  private shimmer: WaterShimmer;
  private strength = 0;

  constructor(scene: Phaser.Scene, seed: number) {
    super(scene);
    this.shimmer = new WaterShimmer(seed);
  }

  reset(seed: number): void { this.shimmer = new WaterShimmer(seed); }

  advance(seconds: number, wind: WindState, still: boolean): void {
    this.strength = still ? 0 : wind.strength;
    if (!still) this.shimmer.step(seconds, wind);
  }

  renderCanvas(renderer: Phaser.Renderer.Canvas.CanvasRenderer, src: Glints, camera: Phaser.Cameras.Scene2D.Camera): void {
    const ctx = renderer.currentContext;
    if (!this.strength || !Phaser.Renderer.Canvas.SetTransform(renderer, ctx, src, camera)) return;
    for (const particle of this.shimmer.particles) {
      const { x, y, age, lifetime } = particle;
      const fade = Math.sin(age / lifetime * Math.PI) ** 2;
      if (fade < .02) continue;
      const alpha = fade * (.2 + this.strength * .35);
      const width = particle.width * (1 + this.strength);
      oval(ctx, x + 2, y + 1.6, width, 2.4, '#125954', alpha * .55);
      oval(ctx, x, y, width, 2.3, '#fff3c4', alpha * 1.2);
      oval(ctx, x - 3, y + 4, width * .48, 1.5, '#fffbea', alpha * .78);
      // A few of the shortest wavelets catch the sun at their peak.
      if (particle.width < 10 && fade > .8) {
        const flash = (fade - .8) * 5;
        oval(ctx, x, y, 1.45, 9 * flash, '#fffde4', flash * .88);
        oval(ctx, x, y, 8 * flash, 1.5, '#fffde4', flash * .88);
      }
    }
    ctx.restore();
  }
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, alpha: number): void {
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

// A small local render target captures each swimming bird once for both the
// broken reflection and the full-detail bird. No frame readback is needed.
export class Mirror {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  readonly half: number;

  constructor(a: Animal) {
    this.half = a.profile.id === 'swan' ? 142 : 92;
    this.canvas.width = this.half * 4;
    this.canvas.height = this.half * 3;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.setTransform(2, 0, 0, 2, this.half * 2, this.half * 2);
  }

  clear(): void { this.ctx.clearRect(-this.half, -this.half, this.half * 2, this.half * 1.5); }

  reflection(c: CanvasRenderingContext2D, time: number, size: number): void {
    const h = this.half;
    const strip = size / 10;
    c.save();
    c.scale(1, -1);
    for (let i = 0; i < 10; i++) {
      const shift = Math.sin(i * 2.45 + time * 2.9) * (1 + i * .58);
      c.globalAlpha = .52 - i * .049;
      c.drawImage(this.canvas, 0, 2 * (h - (i + 1) * strip), 4 * h, 2 * strip,
        -h + shift, -2 - (i + 1) * strip * .52, h * 2, strip * .46);
    }
    c.restore();
  }

  paint(c: CanvasRenderingContext2D): void {
    c.drawImage(this.canvas, -this.half, -this.half, this.half * 2, this.half * 1.5);
  }
}

// Wakes keep a short history of the turning waterline, so a change of heading
// bends the trail instead of rotating an entire V around the bird.
type Track = { x: number; y: number; heading: number; time: number };
export class Wake {
  private points: Track[] = [];
  advance(p: Pose, time: number): void {
    const last = this.points.at(-1);
    if (last && time - last.time < .064) return;
    if (last && (time - last.time > .24 || Math.hypot(last.x - p.x, last.y - p.y) > 20)) this.points.length = 0;
    this.points.push({ x: p.x, y: p.y, heading: p.heading, time });
    if (this.points.length > 23) this.points.shift();
  }

  paint(c: CanvasRenderingContext2D, p: Pose, size: number, time: number, still: boolean): void {
    const pulse = still ? 0 : Math.sin(time * 3 + p.x / 15);
    const light = size > 110 ? 1.65 : 1;
    c.save();
    c.translate(p.x, p.y);
    oval(c, 0, 2, size * .79, size * .16, '#082c34', .25);
    c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const width = size * (.37 + .088 * i) + pulse * (i + 1);
      c.beginPath();
      c.ellipse(0, 1, width, width * .21, 0, i * .75 - .35, Math.PI * (1.06 + i * .2));
      c.globalAlpha = .81 - i * .24;
      c.strokeStyle = i === 1 ? '#ffe4a1' : '#fff1be';
      c.lineWidth = (1.55 - .31 * i) * light;
      c.stroke();
      oval(c, width * .74, 1 + width * .14, size * .084, 1.6 * light, '#fff8d8', .78 - .22 * i);
      oval(c, -width * .53, 1 + width * .18, size * .11, 1.3 * light, '#fff3bd', .74 - .21 * i);
    }
    if (!still && this.points.length > 1) {
      for (const side of [-1, 1]) {
        let x = -side * Math.sin(p.heading) * size * .25;
        let y = side * Math.cos(p.heading) * size * .084;
        for (let i = this.points.length - 1; i >= 0; i--) {
          const point = this.points[i];
          const age = Math.min(1, (time - point.time) / 1.48);
          const spread = side * size * (.25 + age * .28 + .014 * Math.sin(point.time * 32 - time * 2));
          const nx = point.x - p.x - Math.sin(point.heading) * spread;
          const ny = point.y - p.y + Math.cos(point.heading) * spread * .34;
          // A turning, stationary bird makes small rings. Let the trailing
          // foam emerge only after the bird has actually displaced water.
          const travel = Math.hypot(point.x - p.x, point.y - p.y);
          c.globalAlpha = .8 * (1 - age) * Math.min(1, travel / 14);
          c.lineWidth = (2.1 - age * 1.5 + .45 * Math.sin(point.time * 19)) * light;
          c.strokeStyle = '#ffefbe';
          c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke();
          x = nx; y = ny;
        }
      }
    }
    c.restore();
  }
}
