import { BOOST_SPEED_MULTIPLIER } from './animal-energy.ts';
import type { Animal, Point, PondSimulation } from './simulation.ts';
import type { Observer } from './observers.ts';
import { pathBlend } from './walking.ts';

export interface Pose extends Point {
  heading: number;
  phase: number;
  scale: number;
}

// Rotate over the shortest arc, including turns across the -π / π boundary.
// Exponential settling is independent of the display refresh rate.
export function turn(yaw: number, target: number, dt: number, response: number): number {
  const delta = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
  return yaw + delta * -Math.expm1(-dt * response);
}

function facing(p: Observer): number {
  if (p.state === 'watching') return -Math.PI / 2;
  const forward = p.direction === 1 ? 0 : -Math.PI;
  if (!p.stop || p.state === 'walking') return forward;
  const remaining = Math.abs(p.x - p.stop.x);
  const radius = p.state === 'approaching' ? 61 : 34;
  return forward - p.direction * pathBlend(1 - remaining / radius) * Math.PI / 2;
}

export class Motion {
  // Object identity keeps the phase of a departing animal out of its successor.
  private poses = new WeakMap<Animal, Pose>();
  private visitors = new WeakMap<Observer, number>();
  employeeYaw = 0;

  visitorYaw(p: Observer): number { return this.visitors.get(p) ?? facing(p); }

  getPose(a: Animal): Pose {
    let pose = this.poses.get(a);
    if (!pose) {
      pose = { x: a.x, y: a.y - a.altitude, heading: a.heading, phase: a.phase, scale: 1 };
      this.poses.set(a, pose);
    }
    return pose;
  }

  updatePoses(world: PondSimulation, dt: number): void {
    for (const a of world.animals) {
      const pose = this.getPose(a);
      pose.heading = turn(pose.heading, a.heading, dt, a.flight ? 14 : 18);
      // Add strokes for ground covered, keeping a gentle rhythm at rest.
      // Collision corrections and flight should never wind up the stroke.
      const effort = dt * (a.boosting ? BOOST_SPEED_MULTIPLIER : 1);
      const swim = a.moving && !a.flight
        ? Math.min(Math.hypot(a.x - pose.x, a.y - pose.y), a.profile.speed * effort) : 0;
      pose.phase += Math.PI * 2 * (.42 * effort + swim / 42);
      pose.x = a.x;
      pose.y = a.y - a.altitude;
      // The bank is farther from the eye. Keep gameplay positions unchanged
      // while projecting the apparent dimensions and altitude of each model.
      pose.scale = 1 + (a.y - 389) * .00068 + a.altitude * .0014;
    }
    for (const person of world.crowd.people) {
      this.visitors.set(person, turn(this.visitorYaw(person), facing(person), dt, 8));
    }
    this.employeeYaw = world.employee.visible
      ? turn(this.employeeYaw, world.employee.direction === 1 ? 0 : -Math.PI, dt, 9) : 0;
  }
}
