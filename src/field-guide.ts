import { animalAtlas, animalFrame, directionForHeading } from './appearance.ts';
import { animationFrameData, SWIM_CYCLE } from './animation-frames.ts';
import { drawBird } from './birds.ts';
import { drawFish } from './fish.ts';
import type { PondScene } from './game.ts';
import type { PixelScene } from './pixel-game.ts';
import { GuideModels } from './pond3d/guide.ts';
import { TAU } from './pond3d/movement.ts';
import { spatialCanvas } from './pond3d/scene.ts';
import { createAnimal, MUSK_TURTLE, POND, SPECIES, type Animal, type PondSimulation } from './simulation.ts';
import { SWAN, SWAN_ATLAS } from './swan.ts';

const hidden = [MUSK_TURTLE, SWAN];
const key = (id: string) => 'feed-the-fish-seen-' + id;

type Card = { animal: Animal; brush: CanvasRenderingContext2D; heading: number };

function pixelPortrait(scene: PixelScene, { animal, brush, heading }: Card, time: number) {
  const { profile } = animal;
  const swan = profile === SWAN;
  const atlas = swan ? SWAN_ATLAS : animalAtlas(profile.kind);
  const stroke = SWIM_CYCLE[Math.floor(time * 3 + animal.phase) % SWIM_CYCLE.length];
  const frame = scene.textures.getFrame(atlas, animalFrame(profile.texture, directionForHeading(heading), stroke))!;
  const { width, height } = brush.canvas;
  // Respect the original atlas's common pivot and scale across all eight
  // views, even when a frame is tightly trimmed or lives on another page.
  const span = height * (swan || profile === MUSK_TURTLE ? 1.07 : 1.3);
  const scale = span / animationFrameData(frame).referenceHeight;
  const base = swan ? .18 : profile.kind === 'bird' ? .06 : 0;
  brush.clearRect(0, 0, width, height);
  brush.imageSmoothingEnabled = false;
  brush.drawImage(frame.source.image as HTMLImageElement, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
    width / 2 + (frame.x - frame.realWidth / 2) * scale,
    height / 2 + span * base + (frame.y - frame.realHeight / 2) * scale,
    frame.cutWidth * scale, frame.cutHeight * scale);
}

// The intermediate painted review mode has its own canvas rigs.
function paintedPortrait({ animal, brush, heading }: Card, time: number) {
  const { width, height } = brush.canvas;
  const bird = animal.profile.kind === 'bird';
  const swan = animal.profile === SWAN;
  brush.clearRect(0, 0, width, height);
  brush.save();
  brush.translate(width / 2, height * (swan ? .86 : bird ? .76 : .5));
  const scale = height / (swan ? 142 : animal.profile.size * (bird ? 1.3 : animal.profile === MUSK_TURTLE ? 1.1 : 1.5));
  brush.scale(scale, scale);
  if (bird) drawBird(brush, animal, time, heading, false);
  else drawFish(brush, animal, time, heading, time * 1.8 + animal.phase, false);
  brush.restore();
}

export class FieldGuide {
  private seen = new Set<string>();
  private grid = document.getElementById('species-grid')!;
  private rotation = document.getElementById('guide-rotation')!;
  private models?: GuideModels;
  private frame = 0;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    try {
      for (const { id } of hidden) if (localStorage.getItem(key(id)) === 'yes') this.seen.add(id);
    } catch { /* The guide also works with storage disabled. */ }
  }

  private discover(id: string) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    try { localStorage.setItem(key(id), 'yes'); } catch { /* Keep this page's sightings. */ }
  }

  observe(world: PondSimulation) {
    if (world.turtleFood > 0) this.discover(MUSK_TURTLE.id);
    // A scheduled visit and the off-screen part of the flight are still a surprise.
    if (!this.seen.has(SWAN.id) && world.swan.animalId !== null) {
      const swan = world.animals.find(a => a.id === world.swan.animalId);
      if (swan && Math.abs(swan.x - POND.x) <= POND.rx) this.discover(SWAN.id);
    }
  }

  open(scene: PondScene | PixelScene) {
    this.observe(scene.world);
    const profiles = [...SPECIES, ...hidden.filter(p => this.seen.has(p.id))];
    this.grid.innerHTML = profiles.map(p => `
      <article class="species-card">
        <canvas class="species-art" width="300" height="240" data-species="${p.id}" aria-hidden="true"></canvas>
        <div class="species-kind">${p.kind === 'turtle' ? 'FINDS SUNKEN PELLETS' : p.kind === 'fish' ? 'LISTENS FOR THE SPLASH' : 'WATCHES THE THROW'}</div>
        <h3>${p.name}</h3><p>${p.description}</p>
        <div class="species-traits">
          <span>PACE <strong>${p.speed < 40 ? 'Unhurried' : p.speed > 70 ? 'Very quick' : 'Steady'}</strong></span>
          <span>CHEW <strong>${p.chew}s</strong></span>
        </div>
      </article>`).join('');
    const cards = [...this.grid.querySelectorAll('canvas')].map((canvas, i) => {
      const animal = createAnimal(profiles[i], i, { x: 0, y: 400 });
      animal.phase = i * 1.7;
      return { animal, brush: canvas.getContext('2d')!, heading: 0 };
    });
    if ('renderer2d' in scene && scene.renderer2d.volume && !this.models) {
      const surface = spatialCanvas();
      if (surface) {
        this.models = new GuideModels(name => scene.textures.get(name).getSourceImage() as HTMLImageElement, surface.context);
        scene.events.once('shutdown', () => {
          this.close();
          this.models?.dispose();
          this.models = undefined;
        });
      }
    }

    // Only the book's clock advances. The pond stays frozen even if it was
    // mid-flight or mid-meal when opened. Stagger turns to keep profiles visible.
    let time = 0;
    let last = 0;
    const paint = () => {
      cards.forEach((card, i) => {
        const start = i % 2 ? Math.PI - .36 : .24;
        card.heading = start + .4 * Math.sin(card.animal.phase) + time * TAU / (16 + i % 5);
      });
      if (this.models) this.models.draw(cards, time);
      else if ('renderer2d' in scene) cards.forEach(card => paintedPortrait(card, time));
      else cards.forEach(card => pixelPortrait(scene, card, time));
    };
    const animate = (now: number) => {
      if (now - last >= 1000 / 32) {
        time += Math.min(.1, (now - last) / 1000);
        last = now;
        paint();
      }
      this.frame = requestAnimationFrame(animate);
    };
    const rotate = (on: boolean) => {
      cancelAnimationFrame(this.frame);
      this.rotation.textContent = on ? 'Pause rotation' : 'Rotate animals';
      last = performance.now();
      this.frame = on ? requestAnimationFrame(animate) : 0;
    };
    this.rotation.onclick = () => rotate(!this.frame);
    this.reduced.onchange = () => rotate(!this.reduced.matches);
    paint();
    rotate(!this.reduced.matches);
  }

  close() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.rotation.onclick = null;
    this.reduced.onchange = null;
  }
}
