import test from 'node:test';
import assert from 'node:assert/strict';
import { PondSimulation, type Animal } from '../src/simulation.ts';
import { DOCK_POSITION } from '../src/thrower-art.ts';
import { THROW_MOTIONS, type ThrowAnimation } from '../src/throws.ts';
import { bearing, delta, LENGTHS, project, steer, Swimming } from '../src/pond3d/movement.ts';
import { gestureAt } from '../src/pond3d/boy.ts';
import { flightPose } from '../src/pond3d/birds.ts';
import { noticeThrow } from '../src/pond3d/sunday.ts';

const near = (a: number,b: number,tolerance = 1e-6) => assert.ok(Math.abs(a-b)<tolerance, a+' and '+b);
const dt = 1/60;

test('only a visitor at the rail follows successive throws',()=>{
  const pond = new PondSimulation(359);
  pond.crowd.openPromenade();
  const [man] = pond.crowd.people;
  const near = {...man,x:DOCK_POSITION.x-180};
  assert.equal(noticeThrow(near,1,[0]),0);
  assert.equal(noticeThrow({...near,state:'approaching'},1,[0]),0);
  const close = {...near,state:'watching' as const};
  assert.equal(noticeThrow(close,0,[0]),0);
  assert.equal(noticeThrow(close,.86,[0]),1);
  assert.equal(noticeThrow(close,.86,[0,.86]),1);
  assert.equal(noticeThrow(close,1.98,[0,.86]),1);
  assert.equal(noticeThrow(close,4,[0,.86]),0);
  assert.equal(noticeThrow({...close,direction:-1},1,[0]),1);
});

function visit() {
  const pond = new PondSimulation(359);
  pond.spatial = true;
  pond.swan.invite(0);
  pond.step(dt);
  const swan = pond.animals.find(a=>a.profile.id==='swan')!;
  return {pond,swan};
}

test('world headings round-trip through the same pond camera at every bearing',()=>{
  for (let i=-180;i<=180;i++) {
    const yaw = i*Math.PI/180;
    near(delta(yaw,bearing(project(yaw))),0);
  }
  assert.ok(LENGTHS.swan > 2*LENGTHS.duck && LENGTHS.duck > LENGTHS.carp && LENGTHS.carp > LENGTHS['musk-turtle']);
  assert.ok(LENGTHS['musk-turtle'] > LENGTHS.minnow);
});

test('a hard reversal decelerates and takes a continuous arc across the angle seam',()=>{
  function reverse(fps: number) {
    const {swan} = visit();
    swan.heading = project(3.12);
    swan.forwardSpeed = 30;
    for (let i=0;i<fps*3;i++) {
      const was = bearing(swan.heading);
      steer(swan,0,30,1.8,1/fps);
      assert.ok(Math.abs(delta(was,bearing(swan.heading))) <= 1.8/fps+1e-8);
      if (i===Math.floor(fps*.5)) assert.ok(swan.forwardSpeed!<15);
    }
    assert.ok(swan.forwardSpeed!>26);
    return bearing(swan.heading);
  }
  near(reverse(30),reverse(120),.01);
});

test('a swan flares, slides forward as its wings fold, then lines up with the opposite bank before climbing',()=>{
  const {pond,swan} = visit();
  assert.equal(flightPose(swan,false).open,1);
  while (swan.flight) pond.step(dt);
  assert.equal(pond.swan.phase,'visiting');
  assert.ok(swan.glide && swan.forwardSpeed!>160 && flightPose(swan,false).open>.99);
  const {x,y,heading} = swan;
  assert.equal(swan.altitude,0);
  while (swan.glide) {
    const speed = swan.forwardSpeed!, open = flightPose(swan,false).open;
    pond.step(dt);
    assert.ok(swan.forwardSpeed!<speed && flightPose(swan,false).open<=open);
    near(swan.heading,heading);
  }
  assert.ok((swan.x-x)*Math.cos(heading)+(swan.y-y)*Math.sin(heading)>45);
  near(swan.forwardSpeed!,swan.profile.speed*.48);
  assert.equal(pond.birdSplashes.filter(s=>s.animal===swan.id && s.phase==='landing').length,1);
  assert.equal(flightPose(swan,false).open,0);
  assert.equal(swan.altitude,0);
  swan.heading = 0;
  swan.nextIdleAt = Infinity;
  pond.swan.meals = 2;
  for(let i=0;i<600 && pond.swan.phase!=='away';i++){
    const prev = bearing(swan.heading);
    pond.step(dt);
    const step = Math.abs(delta(prev,bearing(swan.heading)));
    assert.ok(step < .05,'heading jumped by '+step);
    if (swan.altitude>10) assert.ok(Math.cos(swan.heading)<0);
  }
  assert.equal(pond.swan.phase,'away');
  assert.equal(pond.birdSplashes.filter(s=>s.animal===swan.id && s.phase==='takeoff').length,1);
});

test('carp kicks settle to a glide and stop during meals, including while paused',()=>{
  const swimmer = new Swimming();
  const a = new PondSimulation(81).animals[0];
  a.moving = true; a.forwardSpeed = a.profile.speed;
  const samples = [];
  for(let i=0;i<120;i++) {
    swimmer.advance(a,dt);
    if (i>12) samples.push(swimmer.get(a).power);
  }
  assert.ok(Math.max(...samples)>.8 && Math.min(...samples)<.28);
  a.moving = false;
  for(let i=0;i<60;i++) swimmer.advance(a,dt);
  const atRest = {...swimmer.get(a)};
  assert.ok(atRest.power<.001);
  swimmer.advance(a,0);
  assert.deepEqual(swimmer.get(a),atRest);
});

test('wrist and actual pellet launch position coincide for every throw to either side',()=>{
  for(const name of Object.keys(THROW_MOTIONS)) for(const direction of [1,-1]){
    const animation = name as ThrowAnimation;
    const pond = new PondSimulation(10);
    pond.spatial = true;
    pond.handfuls = 1;
    pond.nextThrow = {animation,lucky:false};
    assert.ok(pond.scatter({x:600+direction*171,y:320}));
    const event = pond.currentThrow!;
    const release = event.startedAt + THROW_MOTIONS[animation].releaseDelay;
    const [,x,h] = gestureAt(event,release);
    assert.ok(x>=20 || (animation==='overhand' && x>12 && h>100),'release must clear the hair or reach above it');
    if(direction<0) {
      const after = release + (THROW_MOTIONS[animation].duration-THROW_MOTIONS[animation].releaseDelay)*.22;
      assert.ok(gestureAt(event,after)[1]<x-10,'leftward follow-through crosses the chest');
    }
    for(const pellet of pond.food){
      near(pellet.origin.x,DOCK_POSITION.x+x);
      near(pellet.origin.y,DOCK_POSITION.y-h);
      near(pellet.launchHeight,h);
    }
  }
});

test('the 3D visit retains the normal hidden turtle and feeding rules',()=>{
  const pond = new PondSimulation(455);
  pond.spatial = true;
  const turtle = pond.animals.find((a: Animal)=>a.profile.kind==='turtle')!;
  assert.equal(pond.swan.phase,'away');
  pond.buyPellets();
  for(let i=0;i<200;i++) pond.step(dt);
  assert.equal(pond.handfuls,10);
  pond.scatter(turtle);
  for(let i=0;i<1200;i++) pond.step(dt);
  assert.equal(pond.handfuls,9);
  assert.ok(pond.eatenFood>0);
  assert.equal(pond.pendingThrows,0);
});
