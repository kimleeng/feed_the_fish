import test from 'node:test';
import assert from 'node:assert/strict';
import { Motion } from '../src/motion.ts';
import { observerHeight } from '../src/observer-art.ts';
import { OBSERVER_DESIGNS } from '../src/observer-looks.ts';
import { ObserverCrowd } from '../src/observers.ts';
import { PondSimulation } from '../src/simulation.ts';
import { TILT } from '../src/pond3d/movement.ts';
import { pathHeading, shoePoint, walkingPose } from '../src/pond3d/walk.ts';
import { swanNeck, swanPose } from '../src/pond3d/swan.ts';
import { spline, type Loom, type Vec } from '../src/pond3d/mesh.ts';

function distance(a: Vec,b: Vec) {
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
}

test('the spline has the same tangent on either side of every interior control point',()=>{
  const { rings } = swanPose(0,0,0,0,0);
  const h = 1e-6;
  for (let i=1;i<rings.length-1;i++) {
    const t = i/(rings.length-1);
    const a = spline(rings,t-h), b = spline(rings,t), c = spline(rings,t+h);
    for (let k=0;k<b.length;k++) {
      assert.ok(Math.abs((b[k]-a[k])/h - (c[k]-b[k])/h)<.01);
    }
  }
});

test('the swan has one continuous neck through both vertical bends, feeding and flight',()=>{
  // Capture the same vertices as the live mesh. Corresponding points on
  // adjacent rings must not swap sides when a tangent passes vertical.
  const rings: Vec[][] = [];
  const sink = {
    surface(n: number,m: number,vertex: (t:number,s:number,i:number,j:number)=>void) {
      if (rings.length) return;
      for(let i=0;i<=n;i++) {
        rings.push([]);
        for(let j=0;j<=m;j++) vertex(i/n,j/m,i,j);
      }
    },
    point(x: number,y: number,z: number) { rings.at(-1)!.push([x,y,z]); },
    oval() {},
  } as unknown as Loom;
  for (const look of [-.67,0,.67]) for (let i=-16;i<=16;i++) {
    rings.length = 0;
    swanNeck(sink,0,Math.max(0,i/16),Math.max(0,-i/16),.2,look,0);
    assert.ok(rings.length>30);
    for(let k=1;k<rings.length;k++) {
      const row = rings[k];
      assert.ok(distance(row[0],row.at(-1)!)<1e-6);
      for (let j=0;j<row.length;j++) {
        const d = distance(row[j],rings[k-1][j]);
        assert.ok(d<5, 'fold at ring '+k+' in pose '+i+' ('+d+')');
      }
    }
  }
  const tip = (stretch:number,dip:number)=>swanPose(stretch,dip,0,0,0).head(21.55,-2.92,0);
  assert.ok(tip(0,0)[1]>40);
  assert.ok(tip(0,1)[1]<0);
  assert.ok(tip(1,0)[0]>100);
});

test('each 3D outfit keeps both leg lengths and plants its shoes through heel and toe roll',()=>{
  for (const {age,look,name} of OBSERVER_DESIGNS) for(const fps of [30,60,120]) {
    const crowd = new ObserverCrowd(22);
    crowd.startWalkReview();
    crowd.people = crowd.people.filter(p=>p.age===age);
    for (const person of crowd.people) person.look = look;
    const planted = new Map<string,Vec>();
    let checks = 0;
    for(let i=0;i<3*fps;i++) {
      crowd.step(1/fps,true);
      for (const p of crowd.people) {
        const height = observerHeight(p)*(p.age==='kid'?1.055:1.092);
        const pose = walkingPose(p,p.direction===1 ? 0 : -Math.PI,height,0);
        const scale = height/100;
        for(const leg of pose.legs) {
          const {hip,knee,ankle,pitch,sign,lift} = leg;
          assert.ok(Math.abs(distance(hip,knee)-pose.length*.505)<1e-5,name);
          assert.ok(Math.abs(distance(knee,ankle)-pose.length*.495)<1e-5,name);
          const key = p.id+'/'+sign;
          if(lift>0) { planted.delete(key); continue; }
          const pivot = pitch>0 ? 8.95 : -3.1;
          const [x,y,z] = shoePoint(ankle,pitch,pivot,-pose.ankleHeight,0);
          assert.ok(Math.abs(y)<1e-6);
          const ground: Vec = [p.x+(x-pivot)*p.direction*scale,y,p.y+z*p.direction*scale*TILT];
          const prev = planted.get(key);
          if(prev) {
            assert.ok(distance(ground,prev)<.01, name+' slipped on the paving');
            checks++;
          }
          planted.set(key,ground);
        }
      }
    }
    assert.ok(checks>fps*4,name);
  }
});

test('walkers keep their feet on separate sides when turning at the rail and stepping away',()=>{
  const world = new PondSimulation(359);
  world.spatial=true;
  world.crowd.openPromenade();
  const motion = new Motion();
  const states = new Set<string>();
  for (let i=0;i<900;i++) {
    world.step(1/60);
    motion.updatePoses(world,1/60);
    for (const p of world.crowd.people) {
      states.add(p.state);
      const yaw = pathHeading(p,motion.visitorYaw(p));
      const pose = walkingPose(p,yaw,observerHeight(p),0);
      assert.ok(pose.legs[1].ankle[2]-pose.legs[0].ankle[2]>6);
      if (p.state==='watching') for (const leg of pose.legs) {
        assert.equal(leg.lift,0);
        assert.equal(Math.abs(leg.pitch),0);
      }
    }
  }
  assert.deepEqual(states,new Set(['approaching','leaving','walking','watching']));
});
