import Phaser from 'phaser';
import type { PondScene } from './game.ts';
import { type Animal, type Point, type PondSimulation } from './simulation.ts';
import { hasEatenRecently } from './animal-energy.ts';
import { turtleSurfaceAmount } from './turtle.ts';
import { drawBird } from './birds.ts';
import { drawFish, drawSnout } from './fish.ts';
import { drawChild } from './child.ts';
import { drawEmployee } from './keeper.ts';
import { drawVisitor } from './people.ts';
import { drawDispenser } from './dispenser.ts';
import { MACHINE_POSITION, EMPLOYEE_HEIGHT } from './restocking.ts';
import { EMPLOYEE_POUR_OFFSET } from './employee-pins.ts';
import { DOCK_POSITION } from './thrower-art.ts';
import { THROW_MOTIONS } from './throws.ts';
import { Glints, Mirror, paintSurface, Wake } from './reflections.ts';
import { Motion } from './motion.ts';
import { spatialGarden, type Garden3D } from './pond3d/scene.ts';

type Brush = CanvasRenderingContext2D;
type Paint = (ctx: Brush) => void;

// Phaser supplies camera transforms, input, and clipping. Each pass paints
// the projected models in one coordinate system with no sprite atlas uploads.
class Pass extends Phaser.GameObjects.Graphics {
  constructor(scene: PondScene, private paint: Paint) { super(scene); }

  renderCanvas(renderer: Phaser.Renderer.Canvas.CanvasRenderer, src: Pass, camera: Phaser.Cameras.Scene2D.Camera): void {
    const ctx = renderer.currentContext;
    if (!Phaser.Renderer.Canvas.SetTransform(renderer, ctx, src, camera)) return;
    this.paint(ctx);
    ctx.restore();
  }
}

function place(ctx: Brush, p: Point, scale = 1): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
}

function contact(ctx: Brush, width: number): void {
  ctx.save();
  ctx.rotate(-.16);
  ctx.scale(width, width * .23);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, '#381d32a6');
  g.addColorStop(.55, '#542b435e');
  g.addColorStop(1, '#57376100');
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

type Swimmer = { mirror: Mirror; wake: Wake };
const byDepth = (a: Point, b: Point) => a.y - b.y;

export class GardenRenderer extends Motion {
  hand: Point = DOCK_POSITION;
  private world!: PondSimulation;
  private fish: Animal[] = [];
  private birds: Animal[] = [];
  private swimmers = new WeakMap<Animal, Swimmer>();
  private glints?: Glints;
  readonly volume?: Garden3D | null;
  private still = false;

  constructor(private pond: PondScene, mask: Phaser.Display.Masks.GeometryMask) {
    super();
    const layer = (name: string, depth: number, draw: Paint, water = false) => {
      const pass = new Pass(pond, draw).setName(name).setDepth(depth);
      if (water) pass.setMask(mask);
      pond.add.existing(pass);
      return pass;
    };
    const art = (name: string) => pond.textures.get(name).getSourceImage() as HTMLImageElement;
    if (pond.surface) this.volume = spatialGarden(art, pond.game.canvas, pond.surface);
    if (this.volume) {
      pond.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.volume?.dispose());
      layer('garden-3d', 10, c => {
        this.hand = this.volume!.paint(c.canvas,this.world,this.still,pond.debugMode,this);
      });
      layer('garden-details', 40, c => {
        this.pouring(c);
        place(c,DOCK_POSITION);
        this.drawHandful(c,{ x: this.hand.x - DOCK_POSITION.x, y: this.hand.y - DOCK_POSITION.y });
        c.restore();
      });
      layer('animal-boost-meters', 47, c => this.meters(c));
      this.advance(0);
      return;
    }
    const garden = art('summer-pond');
    pond.add.image(600, 400, 'summer-pond').setDisplaySize(1200, 800);
    layer('fish-layer', 10, c => this.submerged(c, false), true);
    layer('water-surface', 20, c => paintSurface(c, garden, this.world.wind.current, this.still), true).setAlpha(.22);
    this.glints = new Glints(pond, pond.world.wind.seed).setName('water-shimmer').setDepth(20.1).setMask(mask);
    pond.add.existing(this.glints);
    layer('fish-mouths', 25, c => this.submerged(c, true), true);
    layer('bird-shadows', 25.5, c => this.shadows(c), true);
    layer('bird-wakes', 26, c => this.wakes(c), true);
    layer('bird-layer', 30, c => this.flock(c, false));
    layer('garden-path', 40, c => this.path(c));
    layer('flight-layer', 46, c => this.flock(c, true));
    layer('animal-boost-meters', 47, c => this.meters(c));
    this.advance(0);
  }

  advance(seconds: number): void {
    if (this.world !== this.pond.world) {
      this.world = this.pond.world;
      this.world.spatial = !!this.volume;
      this.glints?.reset(this.world.wind.seed);
    }
    const world = this.world;
    this.still = this.pond.reducedMotion.matches;
    this.updatePoses(world, seconds);
    if (this.volume) {
      this.volume.advance(world,seconds);
      return;
    }
    this.glints!.advance(seconds, world.wind.current, this.still);
    this.fish.length = this.birds.length = 0;
    for (const a of world.animals) {
      if (a.profile.kind !== 'bird') {
        this.fish.push(a);
        continue;
      }
      this.birds.push(a);
      if (a.flight) continue;
      let model = this.swimmers.get(a);
      if (!model) {
        model = { mirror: new Mirror(a), wake: new Wake() };
        this.swimmers.set(a, model);
      }
      model.wake.advance(this.getPose(a), world.elapsed);
    }
    this.fish.sort(byDepth);
    this.birds.sort(byDepth);
  }

  private submerged(c: Brush, surface: boolean): void {
    for (const a of this.fish) {
      const turtle = a.profile.kind === 'turtle';
      const visible = turtle ? turtleSurfaceAmount(a) : 1;
      if (surface && !turtle && !a.meal) continue;
      if (!visible && (surface || !this.pond.debugMode)) continue;
      const p = this.getPose(a);
      place(c, p, p.scale);
      if (surface) {
        c.globalAlpha = visible;
        drawSnout(c, a, this.world.elapsed, p.heading, p.phase, this.still);
      } else {
        c.globalAlpha = (this.pond.debugMode ? 1 : visible) * (.86 + a.id % 4 * .04);
        drawFish(c, a, this.world.elapsed, p.heading, p.phase, this.still);
      }
      c.restore();
    }
  }

  private shadows(c: Brush): void {
    for (const a of this.birds) {
      if (!a.flight) continue;
      const p = this.getPose(a);
      place(c, a, p.scale);
      c.translate(-a.altitude * .19, a.altitude * .12);
      c.globalAlpha = .45 - .002 * a.altitude;
      contact(c, a.profile.size * .67);
      c.restore();
    }
    for (const f of this.world.food) {
      if (this.world.elapsed < f.releaseAt || f.phase !== 'air') continue;
      c.beginPath();
      c.ellipse(f.x, f.y + f.height, 3.2, 1.4, 0, 0, Math.PI * 2);
      c.fillStyle = '#0b344972';
      c.fill();
    }
  }

  private wakes(c: Brush): void {
    const time = this.world.elapsed;
    for (const a of this.birds) {
      if (a.flight) continue;
      const { mirror, wake } = this.swimmers.get(a)!;
      const p = this.getPose(a);
      const size = a.profile.size * (a.profile.id === 'swan' ? 1.77 : 1.37);
      mirror.clear();
      drawBird(mirror.ctx, a, time, p.heading, this.still, p.phase);
      place(c, p, p.scale);
      mirror.reflection(c, this.still ? 0 : time + a.phase, size * .82);
      c.restore();
      wake.paint(c, p, size * p.scale, time, this.still);
    }
  }

  private flock(c: Brush, flight: boolean): void {
    for (const a of this.birds) {
      if (!!a.flight !== flight) continue;
      const p = this.getPose(a);
      place(c, p, p.scale);
      if (flight) drawBird(c, a, this.world.elapsed, p.heading, this.still, p.phase);
      else this.swimmers.get(a)!.mirror.paint(c);
      c.restore();
    }
  }

  private path(c: Brush): void {
    const world = this.world;
    const staff = world.employee;
    place(c, DOCK_POSITION);
    contact(c, 42);
    const palm = drawChild(c, world, this.still);
    this.hand = { x: DOCK_POSITION.x + palm.x, y: DOCK_POSITION.y + palm.y };
    this.drawHandful(c, palm);
    c.restore();

    // Sort feet rather than heads so a child can pass in front of an adult.
    const path: (typeof world.crowd.people[number] | Point)[] = [...world.crowd.people, MACHINE_POSITION];
    if (staff.visible) path.push(staff);
    for (const actor of path.sort(byDepth)) {
      place(c, actor);
      if (!('age' in actor)) contact(c, 36);
      if ('age' in actor) {
        drawVisitor(c, actor, world.elapsed, this.visitorYaw(actor), this.still);
      } else if (actor === staff) {
        drawEmployee(c, staff, world.elapsed, this.employeeYaw, this.still);
      } else {
        drawDispenser(c, world);
      }
      c.restore();
    }
    this.pouring(c);
  }

  private pouring(c: Brush) {
    const staff = this.world.employee;
    if (staff.pouring) {
      const x = staff.x + EMPLOYEE_POUR_OFFSET.x * EMPLOYEE_HEIGHT;
      const y = staff.y + EMPLOYEE_POUR_OFFSET.y * EMPLOYEE_HEIGHT;
      for (let i = 0; i < 13; i++) {
        const t = (staff.phaseTime * 2.4 + i / 13) % 1;
        c.fillStyle = i % 2 ? '#f5ae45' : '#9a592e';
        c.beginPath();
        c.arc(x + Math.sin(i * 2.3) * 2.5, y + 20 * t * t, 1.5, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  private drawHandful(c: Brush, palm: Point): void {
    const w = this.world;
    const action = w.currentThrow;
    const holding = action ? w.elapsed - action.startedAt < THROW_MOTIONS[action.animation].releaseDelay
      : w.handfuls > 0 && !w.machine.busy;
    if (!this.volume && holding && Math.abs(palm.x) > 21) {
      for (let i = 0; i < 5; i++) {
        c.fillStyle = i % 2 ? '#b76522' : '#f1aa4b';
        c.beginPath();
        c.arc(palm.x + Math.cos(i * 2.4) * 3, palm.y - 2 + Math.sin(i * 2.4) * 2, 1.7, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (!(action ? action.lucky : holding && w.nextThrow?.lucky)) return;
    const offset = this.volume ? 67 : 0;
    c.font = 'bold 11px Georgia, serif';
    c.textAlign = 'center';
    c.fillStyle = '#144638';
    c.beginPath(); c.roundRect(-54, -194 + offset, 108, 21, 8); c.fill();
    c.fillStyle = '#ffe597';
    c.fillText(holding ? 'LUCKY PELLET' : 'LUCKY THROW', 0, -180 + offset);
    if (holding && (this.volume || Math.abs(palm.x) > 21)) {
      c.font = 'bold 17px Georgia, serif';
      c.shadowColor = '#e29b1f'; c.shadowBlur = 6;
      c.fillText('★', palm.x, palm.y + 2);
    }
  }

  private meters(c: Brush): void {
    if (!this.pond.debugMode) return;
    for (const a of this.world.animals) {
      if (a.profile.kind === 'turtle') continue;
      const p = this.getPose(a);
      const h = a.profile.kind === 'fish' ? .5 : a.profile.id === 'swan' ? .98 : .64;
      const top = p.y - a.profile.size * p.scale * h - 6;
      c.fillStyle = '#18372fde';
      c.fillRect(p.x - 9, top, 18, 5);
      c.fillStyle = a.boosting ? '#ffcc53' : hasEatenRecently(a, this.world.elapsed) ? '#91b5ca' : '#afed91';
      c.fillRect(p.x - 8, top + 1, 16 * a.boostCharge, 3);
    }
  }
}

// The guide and header share the same models as the live scene.
export function portrait(a: Animal): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 240;
  const c = canvas.getContext('2d')!;
  const bird = a.profile.kind === 'bird';
  c.translate(bird ? 119 : 145, bird ? 164 : 121);
  const scale = (bird ? 148 : 154) / a.profile.size;
  c.scale(scale, scale);
  if (bird) drawBird(c, a, 0, .13, true);
  else drawFish(c, a, 0, .15, 1.9, true);
  return canvas.toDataURL();
}
