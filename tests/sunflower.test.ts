import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PondSimulation } from '../src/simulation.ts';
import { pathY } from '../src/observers.ts';
import { promenadeFigure } from '../src/pond3d/promenade.ts';
import { sunflowerCels, sunflowerFrame } from '../src/pond3d/sunflower.ts';
import { Loom } from '../src/pond3d/mesh.ts';

function opening() {
  const pond = new PondSimulation(359);
  pond.spatial = true;
  pond.crowd.openPromenade();
  const lady = pond.crowd.people.find(p => p.age === 'adult' && p.look === 5)!;
  assert.ok(lady?.stop);
  return {pond,lady};
}

test('the quieter skirt approach, three watching poses and departure work on both sides of the path', ()=>{
  for (const direction of [-1,1] as const) for (const fps of [30,60,120]) {
    const {pond,lady} = opening();
    if (lady.direction !== direction) {
      lady.direction = direction;
      lady.x = 2*lady.stop!.x-lady.x;
      lady.y = pathY(lady.x,lady.lane);
    }
    const exposures:string[] = [];
    let lastX = -Infinity;
    for (let frame=0;frame<14*fps;frame++) {
      const {pose,offset} = sunflowerFrame(lady,false);
      if (pose !== exposures.at(-1)) exposures.push(pose);
      const x = direction*(lady.x+offset);
      assert.ok(x>=lastX-.01 && x-lastX<12 || lastX===-Infinity,
        'unexpected movement entering '+pose);
      lastX = x;
      pond.step(1/fps);
    }
    assert.deepEqual(exposures.slice(0,24), [
      'land','roll','pass','lift','reach','gather','pivot','turn','settle',
      'upright','watch','lean','watch','upright',
      'release','depart','resume','pass','lift','reach','gather','cross','extend','land',
    ]);
    assert.equal(lady.state,'walking');
    assert.equal(lady.stop,null);
  }
});

test('quiet holds are interrupted by feeding or an idle and suppressed for reduced motion', ()=>{
  const {lady} = opening();
  lady.state = 'watching';
  lady.watchDuration = 10;
  const poses=[.4,.95,1,1.55,1.6,2.2,2.4,3,4].map(t=>{
    lady.watchRemaining = 10-t;
    return sunflowerFrame(lady,false).pose;
  });
  assert.deepEqual(poses,['upright','upright','watch','watch','lean','lean','watch','upright','upright']);
  assert.equal(sunflowerFrame(lady,false,.45).pose,'watch');
  assert.equal(sunflowerFrame(lady,false,1).pose,'lean');
  lady.idle = {habit:'lean-watch',duration:3,elapsed:1.5};
  assert.equal(sunflowerFrame(lady,false).pose,'lean');
  lady.idle.habit='weight-shift';
  assert.ok(Math.abs(sunflowerFrame(lady,false).offset)>1);
  assert.deepEqual(sunflowerFrame(lady,true,1),{pose:'upright',offset:0});
  lady.state='walking';
  lady.stride=1;
  assert.equal(sunflowerFrame(lady,false,1).pose,'land');
  assert.equal(sunflowerFrame(lady,true,1).pose,'land');
});

test('every exposure stays on its plate with two contact shadows and one intact painting',async ()=>{
  for (const plate of ['sunflower-step','sunflower-turn']) {
    const image=sharp(fileURLToPath(new URL('../src/art/'+plate+'.png',import.meta.url)));
    const {info,data}=await image.raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height,info.channels],[1536,1024,4]);
    for (const cel of Object.values(sunflowerCels).filter(c=>c.plate===plate)) {
      assert.ok(cel.crown>4 && cel.sole+5<info.height);
      assert.ok(cel.start<cel.axis && cel.axis<cel.end);
      for (const [x,y] of cel.contacts) {
        assert.ok(x>cel.start && x<cel.end && y<=cel.sole);
        assert.ok(data[4*((y-9)*info.width+x)+3]>64,'missing boot at '+x+','+y);
      }
    }
  }
  const {lady} = opening();
  const art=()=>({} as HTMLImageElement);
  const people=new Loom(art),ground=new Loom(art,-10000,true);
  ground.use('summer-pond',1200,800);
  promenadeFigure(people,ground,lady,0,false,[]);
  people.commit(); ground.commit();
  assert.equal(people.scene.children.length,1);
  const figure = people.scene.children[0] as import('three').Mesh;
  assert.equal(figure.geometry.drawRange.count,6);
  assert.equal((figure.material as import('three').ShaderMaterial).depthWrite,true);
  assert.equal((ground.scene.children[0] as import('three').Mesh).geometry.drawRange.count,4*3*20*6);
  people.dispose(); ground.dispose();
});
