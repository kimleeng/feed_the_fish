import * as THREE from 'three';
import type { Animal } from '../simulation.ts';
import { bird } from './birds.ts';
import { carp, turtle } from './fish.ts';
import { Loom, type Art } from './mesh.ts';
import { LENGTHS, perspective, TILT, UP } from './movement.ts';

// A single transparent strip holds all the portraits. Keep it separate from
// the paused pond so opening the book never replaces its last WebGL frame.
export class GuideModels {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 2400);
  private mesh: Loom;
  private sheet = document.createElement('canvas').getContext('2d')!;

  constructor(art: Art, context: WebGL2RenderingContext) {
    this.renderer = new THREE.WebGLRenderer({ canvas: context.canvas, context, alpha: true, antialias: true });
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    this.camera.position.set(0, TILT * 1000, UP * 1000);
    this.camera.lookAt(0, 0, 0);
    // Show the entire animal in daylight, including the submerged parts.
    this.mesh = new Loom(art);
  }

  draw(cards: { animal: Animal; brush: CanvasRenderingContext2D; heading: number }[], time: number) {
    const { renderer, camera, mesh, sheet } = this;
    const { width, height } = cards[0].brush.canvas;
    const strip = renderer.domElement;
    if (strip.width !== width * cards.length || strip.height !== height) {
      renderer.setSize(width * cards.length, height, false);
      sheet.canvas.width = strip.width;
      sheet.canvas.height = height;
      sheet.globalCompositeOperation = 'copy';
    }
    renderer.clear();
    cards.forEach(({ animal, heading }, i) => {
      const { id, kind } = animal.profile;
      const pose = { heading, phase: time * 1.8 + animal.phase, power: .32, bend: 0 };
      mesh.reset();
      if (kind === 'bird') bird(mesh, animal, pose, time, false);
      else if (kind === 'turtle') turtle(mesh, animal, pose, time, true);
      else carp(mesh, animal, pose, time);
      mesh.commit();

      // Frame the resting silhouette with a fixed lens through the full turn.
      // Centre the neck above the bird's waterline and leave room for the bill.
      const size = LENGTHS[id] * perspective(animal.y);
      const centre = size * (id === 'swan' ? .36 : kind === 'bird' ? .22 : kind === 'turtle' ? -.07 : 0);
      // The turtle's diagonal reach is longest with a hind foot extended.
      const half = size * (id === 'swan' ? .59 : kind === 'turtle' ? .54 : kind === 'bird' ? .5 : .48);
      camera.top = centre + half;
      camera.bottom = centre - half;
      camera.right = half * width / height;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      renderer.setViewport(i * width, 0, width, height);
      renderer.render(mesh.scene, camera);
    });
    // Transfer the WebGL surface once, even on a software renderer.
    sheet.drawImage(strip, 0, 0);
    cards.forEach(({ brush }, i) => {
      brush.clearRect(0, 0, width, height);
      brush.drawImage(sheet.canvas, i * width, 0, width, height, 0, 0, width, height);
    });
  }

  dispose() {
    this.mesh.dispose();
    this.renderer.dispose();
  }
}
