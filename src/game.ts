import Phaser from 'phaser';
import { configureDisplay } from './display.ts';
import type { spatialCanvas } from './pond3d/scene.ts';
import { GardenRenderer } from './garden.ts';
import { setSwanArt } from './painted-swan.ts';
import { setBirdArt } from './birds.ts';
import { setFishArt } from './fish.ts';
import { setPeopleArt } from './people.ts';
import { setKeeperArt } from './keeper.ts';
import { setDispenserArt } from './dispenser.ts';
import { setChildArt } from './child.ts';
import { PondSimulation, POND, inPond, type Point } from './simulation.ts';
import type { VendingPhase } from './vending.ts';
import { MACHINE_POSITION, type EmployeePhase } from './restocking.ts';
import { THROW_MOTIONS, type ThrowEvent } from './throws.ts';
import type { WindState } from './wind.ts';
import { debugMetrics, type DebugMetrics } from './debug-metrics.ts';

const paintings = import.meta.glob<string>('./art/*.png', { eager: true, import: 'default' });

export interface PondState {
  handfuls: number; fish: number; fishFood: number; birdFood: number; turtleFood: number; share: number;
  paused: boolean; score: number; moneyUsed: number; coinsUsed: number; servings: number;
  machinePhase: VendingPhase;
  machineStock: number; machineFill: number; machineRestocking: boolean; employeePhase: EmployeePhase;
  luckyBonus: number; luckyInHand: boolean;
  handPreviewId: number; nextHandLucky: boolean;
  wind: WindState;
  debug: (DebugMetrics & { fps: number }) | null;
}

export class PondScene extends Phaser.Scene {
  private params = new URLSearchParams(location.search);
  readonly walkReview = ['walkReview', 'walkCompare'].some(key => this.params.get(key) === '1');
  readonly surface: ReturnType<typeof spatialCanvas>;
  get spatial() { return !!this.surface; }
  private opening = !this.walkReview && this.params.get('visit') !== 'quiet';
  timeScale = 1;
  private singleFrame = false;
  world = new PondSimulation();
  debugMode = false;
  renderer2d!: GardenRenderer;
  private pellets = new Map<number, Phaser.GameObjects.Container>();
  private rings!: Phaser.GameObjects.Graphics;
  private ripples: { splash: boolean; x: number; y: number; color: number; alpha: number; radius: number; start: number }[] = [];
  reducedMotion!: MediaQueryList;
  private cursor!: Phaser.GameObjects.Arc;
  private effects!: Phaser.GameObjects.Group;
  private lastRelease = -1;
  private lastPoint: Point = { x: 600, y: 389 };
  private lastHud = 0;
  private lastServings = 0;
  ready = false;

  constructor(surface: ReturnType<typeof spatialCanvas>) {
    super('pond');
    this.surface = surface;
  }

  preload(): void {
    for (const [path, url] of Object.entries(paintings)) {
      this.load.image(path.slice('./art/'.length, -4), url);
    }
    this.load.on('loaderror', () => {
      document.querySelector('#loading p')!.textContent = 'The artwork could not load. Please refresh to try again.';
    });
  }

  create(): void {
    configureDisplay(this);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (this.walkReview) this.world.crowd.startWalkReview();
    const art = (name: string) => this.textures.get(name).getSourceImage() as HTMLImageElement;
    setChildArt(art('child'));
    setDispenserArt(art('dispenser'));
    setFishArt(art('fish-carp'), art('fish-turtle'));
    setBirdArt(art('birds-swim'), art('birds-flight'), art('birds-meals'));
    setSwanArt(art('swan'), art('swan-flight'));
    setKeeperArt(art('people4'));
    setPeopleArt(art('heads-adult'), art('heads-kid'),
      [art('visitors-adult-0'), art('visitors-adult-1'), art('visitors-kid-0'), art('visitors-kid-1')]);
    this.effects = this.add.group();
    const bounds = this.add.graphics().setVisible(false);
    bounds.fillStyle(0xffffff).fillEllipse(POND.x, POND.y, POND.rx * 2, POND.ry * 2, 128);
    const mask = bounds.createGeometryMask();
    this.rings = this.add.graphics().setName('impact-rings').setDepth(22).setMask(mask);
    this.renderer2d = new GardenRenderer(this, mask);
    if (this.renderer2d.volume && this.opening) {
      this.world = new PondSimulation(359);
      this.world.crowd.openPromenade();
      this.world.swan.invite(.35);
      this.renderer2d.advance(0);
    }
    this.createPelletMachine();
    this.cursor = this.add.circle(600, 390, 16).setStrokeStyle(1, 0xfff7d4, 0.6).setDepth(80).setVisible(false);
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.lastPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.cursor.setPosition(this.lastPoint.x, this.lastPoint.y).setVisible(inPond(this.lastPoint));
    });
    this.input.on('pointerout', () => this.cursor.setVisible(false));
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.scatter(this.cameras.main.getWorldPoint(pointer.x, pointer.y)));
    this.ready = true;
    document.querySelector('#loading')!.setAttribute('hidden', '');
    this.publishHud();
    document.dispatchEvent(new CustomEvent('pond:ready', { detail: this }));
  }

  private createPelletMachine(): void {
    // The full pedestal remains tappable even at the smallest phone crop.
    const image = this.add.zone(MACHINE_POSITION.x, MACHINE_POSITION.y, 100, 175)
      .setOrigin(.5, 1).setName('garden-pellet-machine').setInteractive({ useHandCursor: true });
    image.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
    });
    image.on('pointerup', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      document.dispatchEvent(new CustomEvent('pond:machine'));
    });
  }

  private isLuckyInHand(): boolean {
    const action = this.world.currentThrow;
    if (action) return action.lucky && this.world.elapsed - action.startedAt < THROW_MOTIONS[action.animation].releaseDelay;
    return !this.world.machine.busy && this.world.handfuls > 0 && !!this.world.nextThrow?.lucky;
  }

  scatter(point = this.lastPoint): void {
    if (!this.ready || this.world.paused) return;
    if (!inPond(point)) { this.message('Choose a spot inside the pond.'); return; }
    if (!this.world.scatter(point)) {
      if (this.world.handfuls === 0 && !this.world.machine.busy) document.dispatchEvent(new CustomEvent('pond:needs-food'));
      return;
    }
    this.publishHud();
  }

  buyPellets(): boolean {
    if (!this.ready || !this.world.buyPellets()) return false;
    this.publishHud();
    document.dispatchEvent(new CustomEvent('pond:coin'));
    return true;
  }

  togglePause(): void {
    this.world.paused = !this.world.paused;
    this.publishHud();
  }

  nextFrame(): void {
    if (this.world.paused && !this.world.machine.busy) this.singleFrame = true;
  }

  setDebugMode(enabled: boolean): void {
    this.debugMode = enabled;
    if (!this.ready) return;
    this.publishHud();
  }

  restart(): void {
    this.pellets.forEach(pellet => pellet.destroy());
    this.pellets.clear();
    this.ripples.length = 0; this.rings.clear();
    this.tweens.killAll(); this.effects.clear(true, true);
    this.world = new PondSimulation();
    this.singleFrame = false;
    if (this.renderer2d.volume && this.opening) this.world.swan.invite(.35);
    if (this.walkReview) this.world.crowd.startWalkReview();
    this.renderer2d.advance(0);
    this.lastServings = 0;
    this.lastRelease = -1;
    this.publishHud();
  }

  private ripple(x: number, y: number, color: number, alpha = 0.3, radius = 23, splash = false): void {
    this.ripples.push({ splash, x, y, color, alpha, radius, start: this.world.elapsed });
  }

  private paintRipples(): void {
    this.rings.clear();
    while (this.ripples.length && this.world.elapsed - this.ripples[0].start >= 1.5) this.ripples.shift();
    for (const ring of this.ripples) {
      const t = (this.world.elapsed - ring.start) / 1.5;
      const radius = this.reducedMotion.matches ? 9 : 3 + (ring.radius - 3) * t * (2 - t);
      const opacity = ring.alpha * (1 - t) ** 2;
      this.rings.lineStyle(1.6, 0x134949, opacity * .7).strokeEllipse(ring.x, ring.y + 1, radius * 2, radius);
      this.rings.lineStyle(1.4 - t, ring.color, opacity).strokeEllipse(ring.x, ring.y, radius * 2, radius);
      if (this.reducedMotion.matches) continue;
      if (ring.splash && t < .24) {
        const u = t / .24;
        for (let i = 0; i < 4; i++) {
          const angle = ring.x + i * Math.PI / 2;
          const x = ring.x + Math.cos(angle) * u * ring.radius * .55;
          const y = ring.y + Math.sin(angle) * u * 6 - u * (1 - u) * (26 + i * 7);
          this.rings.fillStyle(0xfffce4, .9 * (1 - u)).fillEllipse(x, y, 2, 3.2, 8);
        }
      }
      if (t > .12) {
        this.rings.lineStyle(.95, ring.color, opacity * .7).strokeEllipse(ring.x, ring.y, radius * 1.4, radius * .7);
      }
    }
  }

  private celebrateLucky(x: number, y: number, bonus: number): void {
    this.ripple(x, y, 0xffd575, 0.65, 44);
    this.ripple(x, y, 0xffefb9, 0.4, 62);
    const celebration = this.add.container(x, y).setName('lucky-celebration').setDepth(65);
    const label = this.add.text(0, -26, `+${bonus} lucky`, {
      resolution: 2, fontFamily: 'Georgia', fontSize: '15px', color: '#fff0b0',
      stroke: '#527462', strokeThickness: 2,
    }).setOrigin(0.5);
    celebration.add(label);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const star = this.add.star(0, -5, 4, 1.8, 4, i % 2 ? 0xffd27a : 0xfff1bf);
      celebration.add(star);
      this.tweens.add({ targets: star, x: Math.cos(angle) * 32, y: Math.sin(angle) * 20 - 12, alpha: 0, duration: 1100, ease: 'Sine.easeOut' });
    }
    this.effects.add(celebration);
    this.tweens.add({ targets: celebration, y: y - 20, alpha: 0, duration: 1800, onComplete: () => celebration.destroy() });
    document.dispatchEvent(new CustomEvent('pond:lucky', { detail: bonus }));
  }

  private message(text: string): void {
    document.querySelector('#instruction-text')!.textContent = text;
    this.time.delayedCall(2500, () => { document.querySelector('#instruction-text')!.textContent = 'Click the water or press Space to throw.'; });
  }

  private publishHud(): void {
    const detail: PondState = {
      handfuls: this.world.handfuls, fish: this.world.fedFish.size,
      fishFood: this.world.fishFood, birdFood: this.world.birdFood, turtleFood: this.world.turtleFood,
      share: this.world.fishShare, paused: this.world.paused, score: this.world.score,
      moneyUsed: this.world.machine.moneyUsed, coinsUsed: this.world.machine.coinsUsed,
      servings: this.world.machine.servings, machinePhase: this.world.machine.phase,
      machineStock: this.world.machine.stock, machineFill: this.world.machine.fillFraction,
      machineRestocking: this.world.machine.restocking, employeePhase: this.world.employee.phase,
      luckyBonus: this.world.luckyBonus, luckyInHand: this.isLuckyInHand(),
      handPreviewId: (this.world.lastThrow?.id ?? -1) + 1,
      nextHandLucky: this.world.handfuls > 0 && !!this.world.nextThrow?.lucky,
      wind: this.world.wind.current,
      debug: this.debugMode ? { ...debugMetrics(this.world), fps: this.game.loop.actualFps } : null,
    };
    document.dispatchEvent(new CustomEvent('pond:state', { detail }));
  }

  update(time: number, delta: number): void {
    if (!this.ready) return;
    // Bound the integration interval even on a missed frame. All rigs and
    // visual effects use the same unpaused simulation time.
    const stepping = this.singleFrame && this.world.paused;
    this.singleFrame = false;
    if (stepping) this.world.paused = false;
    const seconds = stepping ? 1/60 : Phaser.Math.Clamp(delta / 1000, 0, .1) * this.timeScale;
    const steps = Math.max(1, Math.ceil(seconds * 60));
    const before = this.world.elapsed;
    for (let i = 0; i < steps; i++) this.world.step(seconds / steps);
    if (stepping) this.world.paused = true;
    this.renderer2d.advance(this.world.elapsed - before);
    this.tweens.timeScale = this.world.paused ? 0 : this.timeScale;
    const action = this.world.currentThrow;
    if (action && action.id !== this.lastRelease && this.world.elapsed - action.startedAt >= THROW_MOTIONS[action.animation].releaseDelay) {
      this.lastRelease = action.id;
      document.dispatchEvent(new CustomEvent<ThrowEvent>('pond:toss', { detail: action }));
    }
    const foodIds = new Set(this.world.food.map(food => food.id));
    this.pellets.forEach((pellet, id) => { if (!foodIds.has(id)) { pellet.destroy(); this.pellets.delete(id); } });
    for (const food of this.world.food) {
      let pellet = this.pellets.get(food.id);
      if (!pellet) {
        const body = food.lucky
          ? this.add.star(0, 0, 5, 2.1, 4.5, 0xffdf83).setStrokeStyle(0.7, 0xba8d3e)
          : this.add.ellipse(0, 0, 5.4, 4.3, 0xe9ad5d).setStrokeStyle(.8, 0x704627).setRotation(food.id * 2.3);
        pellet = this.add.container(food.x, food.y).setName('pellet-' + food.id);
        if (food.lucky) pellet.add(this.add.ellipse(0, 0, 14, 10, 0xffd77c, 0.22));
        pellet.add(body);
        if (!food.lucky) pellet.add(this.add.ellipse(-.7, -.85, 2.6, 1.2, 0xffefb5));
        this.pellets.set(food.id, pellet);
      }
      const airborne = food.phase === 'air';
      const pulse = food.lucky ? 1 + Math.sin(this.world.elapsed * 5 + food.id) * 0.06 : 1;
      pellet.setPosition(food.x, food.y).setDepth(airborne ? 45 : 21).setVisible(this.world.elapsed >= food.releaseAt)
        .setScale((airborne ? 1.1 : Math.max(0.5, food.amount)) * pulse)
        .setAlpha(airborne || food.age <= 1.7 ? 1 : food.lucky ? 0.65 : 0.4);
    }
    for (const splash of this.world.splashes.splice(0)) this.ripple(splash.x, splash.y, 0xe4efcc, 0.55, 35, true);
    for (const splash of this.world.birdSplashes.splice(0)) {
      this.ripple(splash.x, splash.y, 0xd5e7d2, splash.phase === 'landing' ? 0.45 : 0.3, splash.phase === 'landing' ? 40 : 24, true);
    }
    for (const bite of this.world.bites.splice(0)) {
      if (bite.phase === 'water') this.ripple(bite.x, bite.y, bite.kind === 'bird' ? 0xf7c187 : 0xe4f5ba);
      if (bite.kind === 'fish') {
        if (bite.bonus > 0) this.celebrateLucky(bite.x, bite.y, bite.bonus);
        else {
          const heart = this.add.text(bite.x, bite.y - 15, '♥', { resolution: 2, fontFamily: 'Georgia', fontSize: '10px', color: '#fff2b9' }).setDepth(60);
          this.effects.add(heart);
          this.tweens.add({ targets: heart, y: heart.y - 20, alpha: 0, duration: 1600, onComplete: () => heart.destroy() });
        }
      }
      document.dispatchEvent(new CustomEvent('pond:bite', { detail: bite.kind }));
    }
    this.paintRipples();
    if (time - this.lastHud > 80) { this.publishHud(); this.lastHud = time; }
    if (this.world.machine.servings > this.lastServings) {
      this.lastServings = this.world.machine.servings;
      this.publishHud();
      document.dispatchEvent(new CustomEvent('pond:dispensed'));
    }
  }
}
export function createPond(surface: ReturnType<typeof spatialCanvas>): PondScene {
  const scene = new PondScene(surface);
  new Phaser.Game({
    type: Phaser.CANVAS, width: 1200, height: 800, parent: 'pond', scene: [scene], transparent: scene.spatial,
    roundPixels: false, antialias: true, banner: false, audio: { noAudio: true },
    scale: { mode: Phaser.Scale.ENVELOP, autoCenter: Phaser.Scale.CENTER_BOTH },
    backgroundColor: '#316e65',
  });
  return scene;
}
