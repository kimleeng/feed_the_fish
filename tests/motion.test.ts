import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motion, turn } from '../src/motion.ts';
import { PondSimulation } from '../src/simulation.ts';
import { BOOST_SPEED_MULTIPLIER } from '../src/animal-energy.ts';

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
