import * as THREE from 'three';
import type { PondSimulation } from '../simulation.ts';
import { bird } from './birds.ts';
import { carp, turtle } from './fish.ts';
import { Loom, type Art } from './mesh.ts';
import { clamp, Swimming, TILT, UP } from './movement.ts';
import { Water, ripples, shadow } from './water.ts';
import { toddler } from './boy.ts';
import { promenadeFigure } from './promenade.ts';
import { visitor } from './visitors.ts';
import { Tailor } from './tailor.ts';
import type { Motion } from '../motion.ts';
import { drawDispenser } from '../dispenser.ts';
import { drawEmployee } from '../keeper.ts';
import { MACHINE_POSITION } from '../restocking.ts';
import { THROW_MOTIONS } from '../throws.ts';

export class Garden3D {
  paintStudy = true;
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.OrthographicCamera(-600,600,400,-400,.1,4800);
  private swimming = new Swimming();
  private fish: Loom;
  private flock: Loom;
  private surface: Loom;
  private people: Loom;
  private tailor: Tailor;
  private stand = document.createElement('canvas');
  private staff = document.createElement('canvas');
  private stock = '';
  private frozen = '';
  private palm = {x:600,y:684};
  private ready = 0;
  private releases: number[] = [];
  private world?: PondSimulation;
  private water: Water;

  constructor(art: Art, canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
    this.renderer.autoClear = false;
    this.camera.position.set(600,TILT*2300,UP*2300);
    this.camera.lookAt(600,0,0);
    this.fish = new Loom(art,-10000,false,true);
    this.flock = new Loom(art,0);
    this.people = new Loom(art,-10000,false,false,.35);
    this.tailor = new Tailor(art);
    this.stand.width = this.staff.width = 400;
    this.stand.height = this.staff.height = 480;
    this.surface = new Loom(art,-10000,true);
    this.water = new Water(art('summer-pond'));
  }

  advance(world: PondSimulation, dt: number) {
    if (world !== this.world) {
      this.world = world;
      this.ready = 0;
      this.releases.length = 0;
      this.frozen = '';
    }
    for (const a of world.animals) this.swimming.advance(a,dt);
    const action = world.currentThrow;
    if (action) {
      const release = action.startedAt+THROW_MOTIONS[action.animation].releaseDelay;
      if (world.elapsed>=release && this.releases.at(-1)!==release) this.releases.push(release);
    }
    if (world.elapsed-this.releases[0]>3) this.releases.shift();
    const up = world.currentThrow || (world.handfuls > 0 && !world.machine.busy);
    this.ready = clamp(this.ready + (up ? 1 : -1)*dt*2.85);
  }

  private props(w: PondSimulation, motion: Motion, still: boolean) {
    // Keep the existing machine and restock choreography on depth-tested
    // planes, so people can walk in front of the hopper or behind the keeper.
    const m = this.people;
    const prop = (x: number,y: number,name: string,canvas: HTMLCanvasElement,
      refresh: boolean,draw: (c: CanvasRenderingContext2D)=>void) => {
      if (refresh) {
        const c = canvas.getContext('2d')!;
        c.setTransform(2,0,0,2,200,440);
        c.clearRect(-100,-220,200,240);
        draw(c);
      }
      m.use(name,1,1,refresh ? canvas : undefined);
      m.place(x,y,1,0);
      m.surface(1,1,(t,s)=>m.point(t*200-100,220-240*s,0,t,s,0xffffff,1.08));
    };
    const staff = w.employee;
    const key = w.machine.fillFraction + '/' + staff.lidOpen;
    prop(MACHINE_POSITION.x,MACHINE_POSITION.y,'stand',this.stand,key!==this.stock,c=>drawDispenser(c,w));
    this.stock = key;
    if (staff.visible) prop(staff.x,staff.y,'staff',this.staff,true,
      c=>drawEmployee(c,staff,w.elapsed,motion.employeeYaw,still));
  }

  get canvas() { return this.renderer.domElement; }

  paint(overlay: HTMLCanvasElement, w: PondSimulation, still: boolean, debug: boolean, motion: Motion) {
    const { camera, renderer, fish, flock, surface, people } = this;
    const width = overlay.width;
    const frozen = w.paused ? [w.elapsed,w.machine.fillFraction,width,still,debug,this.paintStudy].join('/') : '';
    if (frozen && frozen === this.frozen && !renderer.getContext().isContextLost()) return this.palm;
    this.frozen = frozen;
    if (renderer.domElement.width !== width) renderer.setSize(width,overlay.height,false);
    const time = still ? 0 : w.elapsed;
    fish.reset(); flock.reset(); surface.reset(); people.reset();
    surface.use('summer-pond',1200,800);
    shadow(surface,MACHINE_POSITION.x-7,MACHINE_POSITION.y,43,17,.75);
    for (const a of w.animals) {
      const pose = this.swimming.get(a);
      if (a.profile.kind === 'bird') {
        bird(flock,a,pose,time,still);
        ripples(surface,a,pose,time);
      } else {
        const rise = a.profile.kind === 'turtle' ? turtle(fish,a,pose,time,debug) : carp(fish,a,pose,time);
        if (rise) ripples(surface,a,pose,time,rise);
      }
    }
    this.palm = toddler(people,surface,this.tailor,w,time,this.ready,this.paintStudy);
    for (const p of w.crowd.people) {
      if (this.paintStudy) promenadeFigure(people,surface,p,time,still,this.releases);
      else visitor(people,surface,this.tailor,p,motion.visitorYaw(p),time,still);
    }
    this.props(w,motion,still);
    fish.commit(); flock.commit(); surface.commit(); people.commit();
    this.water.paint(renderer,camera,w,fish.scene,flock.scene,still);
    renderer.render(surface.scene,camera);
    renderer.render(flock.scene,camera);
    renderer.render(people.scene,camera);
    return this.palm;
  }

  dispose() {
    this.water.dispose(); this.fish.dispose(); this.flock.dispose(); this.surface.dispose(); this.people.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

export function spatialCanvas() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' });
  return context ? { canvas, context } : null;
}

export function spatialGarden(art: Art, overlay: HTMLCanvasElement, { canvas, context }: NonNullable<ReturnType<typeof spatialCanvas>>) {
  // Let the browser composite the two GPU surfaces. Copying the entire
  // WebGL frame to a 2D context stalls the GPU on many integrated chips.
  const scene = new Garden3D(art,canvas,context);
  canvas.className = 'painted-garden';
  canvas.setAttribute('aria-hidden','true');
  overlay.before(canvas);
  return scene;
}
