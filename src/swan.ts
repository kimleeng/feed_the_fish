import type { AnimalProfile, Point } from './simulation.ts';

export const SWAN_ATLAS = 'swan';
// A visitor, separate from the pond's permanent residents.
export const SWAN: AnimalProfile = {
  id: 'swan', name: 'Mute swan', kind: 'bird', texture: 'swan',
  speed: 42, vision: 320, bite: 1, chew: 2.6, turnRate: 1.3,
  size: 92, count: 1, tint: 0xffffff, movement: 'glide',
  // Passage flights bring it into and out of the garden; it paddles to food.
  flight: { minDistance: Infinity, maxDistance: 320, speed: 390, height: 70, flapRate: 5 },
  description: 'A white visitor with a long curved neck, drawn to a quietly generous pond.',
};

export type SwanPhase = 'away' | 'waiting' | 'arriving' | 'visiting' | 'departing';
export type SwanPassage = 'arrival' | 'departure';
// An arriving swan is already airborne. Only the water end of either
// passage needs time to brake or build up speed.
export const SWAN_RAMP_SECONDS = { arrival: .5, departure: .56 };

// Distance in seconds of full-speed flight, measured from the water end.
// Integrate a smoothstep velocity so the ramp covers half as much ground
// as cruising for the same time, independent of the frame rate.
export function swanCruiseTime(secondsFromWater: number, ramp: number): number {
  if (secondsFromWater >= ramp) return secondsFromWater - ramp / 2;
  const u = secondsFromWater / ramp;
  return secondsFromWater * u * u * (1 - u / 2);
}

interface PondBounds extends Point { rx: number; ry: number }

/** A turtle meal or a debug call can start one visit at a time. */
export class SwanVisit {
  phase: SwanPhase = 'away';
  arrivesAt: number | null = null;
  animalId: number | null = null;
  meals = 0;
  private exitSide = 1;
  private random: () => number;

  constructor(random: () => number) { this.random = random; }

  invite(arrivesAt: number): void {
    // A debug call can bring a pending arrival forward without queuing a second bird.
    if (this.phase === 'waiting' && this.arrivesAt !== null) {
      this.arrivesAt = Math.min(this.arrivesAt, arrivesAt);
      return;
    }
    if (this.phase !== 'away') return;
    this.phase = 'waiting';
    this.arrivesAt = arrivesAt;
  }

  noticeTurtleMeal(elapsed: number): void {
    if (this.phase !== 'away') return;
    this.invite(elapsed + 10 + this.random() * 5);
  }

  beginArrival(elapsed: number, pond: PondBounds): { origin: Point; destination: Point } | null {
    if (this.phase !== 'waiting' || this.arrivesAt === null || elapsed < this.arrivesAt) return null;
    const side = this.random() < .5 ? -1 : 1;
    this.exitSide = -side;
    this.phase = 'arriving'; this.arrivesAt = null; this.meals = 0;
    return {
      origin: { x: pond.x + side * (pond.rx + 300), y: pond.y - 110 + this.random() * 100 },
      destination: { x: pond.x + (this.random() - .5) * pond.rx * .8,
        y: pond.y + (this.random() - .5) * pond.ry * .7 },
    };
  }

  land(): void { this.phase = 'visiting'; }

  noticeMeal(animalId: number): void {
    if (this.phase === 'visiting' && animalId === this.animalId) this.meals = Math.min(2, this.meals + 1);
  }

  readyToLeave(animalId: number): boolean {
    return this.phase === 'visiting' && animalId === this.animalId && this.meals >= 2;
  }

  beginDeparture(pond: PondBounds): Point {
    this.phase = 'departing';
    return { x: pond.x + this.exitSide * (pond.rx + 300), y: pond.y - 110 + this.random() * 100 };
  }

  finishDeparture(): void {
    this.phase = 'away'; this.animalId = null;
  }
}
