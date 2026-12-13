import type Phaser from 'phaser';
import { CanvasPass } from './canvas-pass.ts';
import type { PondSimulation } from './simulation.ts';

type Brush = CanvasRenderingContext2D;
type Scene = Phaser.Scene & { world: PondSimulation };

// Two overlapping petals, with a pale rim catching the light on the left.
const petals = new Path2D('M0 4.5 C-1.6 2 -6 .3 -5 -2.7 Q-3.1 -6.5 0 -2 Q3.3 -6.9 5 -3 C6 -.4 2 2 0 4.5Z');
const blush = new Path2D('M0 4 Q-.9 -.5 1 -2.1 Q3 -4.7 4.4 -2.6 C5.3 -.5 1 2.8 0 4');
const catchlight = new Path2D('M-4 -.9 Q-4.8 -4.2 -1.6 -3 Q-3.2 -2.8 -4 -.9');
function heart(c: Brush) {
  c.rotate(-.16);
  c.strokeStyle = '#294e41a6';
  c.lineWidth = 1.5;
  c.stroke(petals);
  c.fillStyle = '#ffe4a0'; c.fill(petals);
  c.fillStyle = '#f9aa76'; c.fill(blush);
  c.fillStyle = '#fffde2'; c.fill(catchlight);
}

const rays = new Path2D('M0 -8 Q.7 -1 5.5 0 Q.8 .4 0 7 Q-.8 .8 -6 0 Q-.9 -.7 0 -8');
function glint(c: Brush, x: number, y: number, strength: number) {
  if (strength < .02) return;
  c.save();
  c.translate(x, y);
  c.scale(strength, strength);
  c.rotate(.18);
  c.fillStyle = '#ffcb5666';
  c.scale(1.55, 1.35); c.fill(rays);
  c.scale(.64, .74);
  c.fillStyle = '#fffce1'; c.fill(rays);
  c.restore();
}

// Stagger the two reflections. There is a quiet interval between flashes.
function pulse(t: number) {
  return Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 2;
}

export function luckyLight(c: Brush, time: number, still: boolean) {
  const phase = time % 1.8;
  c.fillStyle = '#ffc65045';
  c.beginPath(); c.ellipse(0, 0, 8, 6, 0, 0, 2 * Math.PI); c.fill();
  glint(c, 2, -3, still ? .74 : .33 + .76 * pulse(phase / .95));
  if (!still) glint(c, -5, -6, .61 * pulse((phase - .52) / .77));
}

export function luckyPellet(scene: Scene, motion: MediaQueryList) {
  return new CanvasPass(scene, c => {
    c.fillStyle = '#b97731';
    c.beginPath(); c.ellipse(0, 0, 3.6, 3, -.35, 0, 2 * Math.PI); c.fill();
    c.fillStyle = '#ffe588';
    c.beginPath(); c.ellipse(-.3, -.65, 3, 2.1, -.35, 0, 2 * Math.PI); c.fill();
    luckyLight(c, scene.world.elapsed, motion.matches);
  });
}

export function fishMark(scene: Scene, effects: Phaser.GameObjects.Group, x: number, y: number, bonus: number, still: boolean) {
  const mark = new CanvasPass(scene, c => {
    const t = 1 - mark.alpha;
    if (!still) c.translate(0, -18 * t);
    if (!bonus) return heart(c);
    c.font = 'italic bold 16px Georgia, serif';
    c.textAlign = 'center';
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    c.strokeStyle = '#24483fbe'; c.strokeText('+' + bonus, 0, -6);
    c.fillStyle = '#fff1b1'; c.fillText('+' + bonus, 0, -6);
    glint(c, -21, -11, still ? .65 : pulse(t * 2.4 + .25));
    glint(c, 19, -17, still ? .5 : .85 * pulse(t * 2.4 - .18));
    if (!still) glint(c, 12, 1, .71 * pulse(t * 2.4 - .65));
  }).setName(bonus ? 'lucky-celebration' : 'fish-heart').setDepth(60).setPosition(x, y - 12);
  scene.add.existing(mark);
  effects.add(mark);
  scene.tweens.add({ targets: mark, alpha: 0, duration: bonus ? 1800 : 1600, onComplete: () => mark.destroy() });
  if (bonus) document.dispatchEvent(new CustomEvent('pond:lucky', { detail: bonus }));
}
