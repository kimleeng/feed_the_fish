import type { Animal } from './simulation.ts';
import { drawSwan } from './painted-swan.ts';
import { setWaterfowlArt, paddle } from './waterfowl.ts';
import { setActionArt, peck, wing, fly } from './bird-actions.ts';

type Brush = CanvasRenderingContext2D;

export function setBirdArt(swimSheet: HTMLImageElement, flightSheet: HTMLImageElement, mealSheet: HTMLImageElement): void {
  setWaterfowlArt(swimSheet);
  setActionArt(flightSheet, mealSheet, swimSheet);
}

const TAU = Math.PI * 2;
const smooth = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

export function drawBird(c: Brush, a: Animal, time: number, heading: number, reduced: boolean, stroke = a.phase): void {
  if (a.profile.id === 'swan') return drawSwan(c, a, time, heading, reduced);
  const index = a.profile.id === 'duck' ? 0 : a.profile.id === 'coot' ? 1 : 2;
  const direction = Math.cos(heading) < 0 ? -1 : 1;
  const yaw = Math.asin(Math.sin(heading));
  const size = a.profile.size * 1.35;
  const idle = reduced ? null : a.idle;
  const progress = idle ? idle.elapsed / idle.duration : 0;
  const envelope = Math.sin(progress * Math.PI) ** 2;
  const gesture = (name: string) => idle?.habit === name ? envelope : 0;
  const chewing = a.meal && a.chewLeft > 0 ? 1 - a.chewLeft / a.meal.duration : 0;
  const bite = smooth(chewing / .13) * smooth((.75 - chewing) / .31);
  const pecking = bite * (.9 + .1 * Math.cos(chewing * TAU * 3)) + gesture('dip') + gesture('dabble');
  const swallow = Math.sin(Math.PI * smooth((chewing - .67) / .32));
  const preen = gesture('preen') + gesture('scratch');
  const sway = reduced ? 0 : Math.sin(time * 2.1 + a.phase);
  const row = reduced ? 0 : Math.sin(stroke);
  const nod = row * .046 + gesture('double-nod') * Math.sin(progress * TAU * 3) * .38;
  const look = gesture('look-around') * .17 * a.habitSide;
  const bob = sway * .01 + gesture('bob') * Math.sin(progress * TAU * 2) * .055;
  const roll = row * .014 + (gesture('shimmy') + gesture('foot-paddle')) * Math.sin(progress * TAU * 3) * .08;
  const f = a.flight;
  const lift = !f ? 0 : (f.passage === 'arrival' ? 1 : smooth(f.elapsed / .19))
    * (f.passage === 'departure' ? 1 : smooth((f.duration - f.elapsed) / .26));
  const beat = !f || reduced ? .7 : (f.elapsed + .5 * Math.min(f.elapsed, .28)) * Math.PI * a.profile.flight!.flapRate + a.phase;
  c.save();
  c.scale(size * direction, size);
  c.translate(0, .018 + bob + pecking * .025 - swallow * .04 - lift * (.18 - Math.sin(beat - 1.4) * .018));
  c.rotate((roll - .07 * swallow) * Math.cos(yaw));
  if (lift < .68) {
    c.save();
    c.globalAlpha *= 1 - smooth((lift - .25) / .43);
    const stretch = gesture('wing-stretch');
    if (stretch) {
      c.save();
      c.translate(0, -.2);
      wing(c, index, yaw, -1, 1.45 + .22 * Math.sin(progress * TAU), stretch);
      c.restore();
    }
    if (pecking > .6 || preen > .53) {
      peck(c, index, yaw, preen || pecking, preen > 0);
    } else {
      paddle(c, index, yaw, nod - swallow * .14, pecking + preen * .35, look);
    }
    if (stretch) {
      c.translate(0, -.2);
      wing(c, index, yaw, 1, 1.45 + .22 * Math.sin(progress * TAU), stretch);
    }
    c.restore();
  }
  if (lift > .25) {
    c.globalAlpha *= smooth((lift - .25) / .43);
    fly(c, index, yaw, beat, lift);
  }
  c.restore();
}
