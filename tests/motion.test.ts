import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motion, turn } from '../src/motion.ts';
import { PondSimulation } from '../src/simulation.ts';
import { BOOST_SPEED_MULTIPLIER } from '../src/animal-energy.ts';
import { ObserverCrowd, WATCH_SPOTS } from '../src/observers.ts';
import { visitorStep } from '../src/visitor-gait.ts';
import { OBSERVER_DESIGNS } from '../src/observer-looks.ts';

test('rotation follows the short arc across the signed angle boundary at any frame rate', () => {
  for (const sign of [-1, 1]) {
    const start = sign * (Math.PI - .08), target = -start;
    const oneStep = turn(start, target, .07, 14);
    assert.ok(oneStep * sign > Math.PI && oneStep * sign < Math.PI + .08);
    for (const steps of [2, 4, 8]) {
      let yaw = start;
      for (let frame = 0; frame < steps; frame++) yaw = turn(yaw, target, .07 / steps, 14);
      assert.ok(Math.abs(yaw - oneStep) < 1e-10);
    }
    assert.equal(turn(start, target, 0, 14), start);
  }
});

test('boost adds stroke time continuously and a paused pond holds the pose', () => {
  const pond = new PondSimulation(801);
  const motion = new Motion();
  const fish = pond.animals.find(a => a.profile.kind === 'fish')!;
  fish.moving = true;
  const pose = motion.getPose(fish);
  const initial = pose.phase;
  motion.updatePoses(pond, 1 / 60);
  const steady = pose.phase;
  fish.boosting = true;
  motion.updatePoses(pond, 1 / 60);
  assert.ok(Math.abs((pose.phase - steady) / (steady - initial) - BOOST_SPEED_MULTIPLIER) < 1e-10);
  const frozen = { ...pose };
  motion.updatePoses(pond, 0);
  assert.deepEqual(pose, frozen);
  assert.equal(motion.getPose({ ...fish }).phase, initial);
});

test('stroke rate follows distance covered, independent of frame rate and capped for collision corrections', () => {
  const pond = new PondSimulation(801);
  const fish = pond.animals.find(a => a.profile.kind === 'fish')!;
  pond.animals = [fish];
  fish.moving = true;
  const strokes = (distance: number, frames = 1) => {
    const motion = new Motion();
    const pose = motion.getPose(fish);
    for (let i = 0; i < frames; i++) {
      fish.x += distance / frames;
      motion.updatePoses(pond, .1 / frames);
    }
    return pose.phase - fish.phase;
  };
  const full = fish.profile.speed * .1;
  const rest = strokes(0), slow = strokes(full / 2), fast = strokes(full);
  assert.ok(rest > 0 && rest < slow && slow < fast);
  assert.ok(Math.abs(strokes(full, 6) - fast) < 1e-10);
  assert.ok(Math.abs(strokes(full * 10) - fast) < 1e-10);
});

test('altitude, depth and perspective affect painting without moving collision coordinates', () => {
  const pond = new PondSimulation(801);
  const motion = new Motion();
  const bird = pond.animals.find(a => a.profile.kind === 'bird')!;
  bird.x = 630;
  bird.y = 389;
  motion.updatePoses(pond, 0);
  const pose = motion.getPose(bird);
  assert.equal(pose.scale, 1);
  bird.altitude = 40;
  motion.updatePoses(pond, 1 / 60);
  assert.ok(pose.scale > 1);
  assert.deepEqual([pose.x, pose.y, bird.x, bird.y], [630, 349, 630, 389]);
  bird.altitude = 0;
  bird.y = 215;
  motion.updatePoses(pond, 1 / 60);
  assert.ok(pose.scale < 1);
  assert.equal(pose.y, 215);
});

test('all twelve visitors alternate planted feet without skating at different frame rates', () => {
  for (const fps of [30, 60, 120]) for (const { age, look, name } of OBSERVER_DESIGNS) {
    const crowd = new ObserverCrowd(22);
    crowd.startWalkReview();
    crowd.people = crowd.people.filter(p => p.age === age);
    for (const p of crowd.people) p.look = look;
    const landed = crowd.people.map(() => ({ near: 0, far: 0 }));
    const planted = (p: typeof crowd.people[number], foot: 'near' | 'far') => {
      const step = visitorStep(p);
      const { dx, dy, pitch, lift } = step[foot];
      if (pitch !== 0 || lift !== 0) return null;
      return { x: p.x + p.direction * dx * step.scale, y: p.y + dy * step.scale };
    };
    for (let i = 0; i < fps * 3; i++) {
      const before = crowd.people.map(p => ({ near: planted(p, 'near'), far: planted(p, 'far') }));
      crowd.step(1 / fps);
      crowd.people.forEach((p, index) => {
        for (const foot of ['near', 'far'] as const) {
          const a = before[index][foot], b = planted(p, foot);
          if (!a && b) landed[index][foot]++;
          if (a && b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < .01, name);
        }
      });
    }
    for (const { near, far } of landed) {
      assert.ok(near + far >= (age === 'kid' ? 4 : 3), name);
      assert.ok(Math.abs(near - far) <= 1, name);
    }
  }
});

test('the last step turns smoothly toward the rail and both soles settle before the first step away', () => {
  for (const direction of [-1, 1] as const) {
    const world = new PondSimulation(114);
    const motion = new Motion();
    const stop = WATCH_SPOTS[4];
    const person = world.crowd.people[0];
    Object.assign(person, { stop, direction, x: stop.x - direction * 80, lane: 773, speed: 40,
      velocity: 40, state: 'approaching', watchRemaining: 3, stopRoll: 0, nextIdleAt: Infinity });
    world.crowd.people = [person];
    let angle = motion.visitorYaw(person);
    const views = new Set<number>();
    for (let frame = 0; frame < 60 * 3; frame++) {
      world.crowd.step(1 / 60);
      motion.updatePoses(world, 1 / 60);
      const next = motion.visitorYaw(person);
      assert.ok((angle - next) * direction >= -1e-8 && Math.abs(next - angle) < .04);
      views.add(Math.round(next * 180 / Math.PI));
      angle = next;
    }
    assert.ok(views.size > 50);
    assert.ok(Math.abs(angle + Math.PI / 2) < .001);
    const rest = visitorStep(person);
    assert.equal(rest.effort, 0);
    for (const foot of [rest.near, rest.far]) {
      assert.ok(!foot.dx && !foot.dy && !foot.lift && !foot.pitch);
    }
    person.watchRemaining = 0;
    world.crowd.step(1 / 60);
    assert.equal(person.state, 'leaving');
    assert.equal(visitorStep(person).effort, 0);
  }
});
