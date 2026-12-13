import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PondSimulation } from '../src/simulation.ts';
import { THROW_MOTIONS } from '../src/throws.ts';
import { Loom } from '../src/pond3d/mesh.ts';
import { Tailor } from '../src/pond3d/tailor.ts';
import { figures, promenadeFigure, stance } from '../src/pond3d/promenade.ts';
import { TILT } from '../src/pond3d/movement.ts';
import { walkingPose } from '../src/pond3d/walk.ts';
import { toddler } from '../src/pond3d/boy.ts';

// Use the real pattern contours in Node. Only the canvas readback and GPU
// upload are unnecessary when measuring vertices in the character's frame.
const noCanvas = () => { throw new Error('Unloaded painting'); };
async function patterns(...names: string[]) {
  const tailor = new Tailor(noCanvas);
  for (const name of names) {
    const sheet = sharp(fileURLToPath(new URL('../src/art/'+name+'.png',import.meta.url)));
    const { data, info } = await sheet.ensureAlpha().raw().toBuffer({resolveWithObject:true});
    tailor['plates'].set(name,{width:info.width,height:info.height,data:new Uint8ClampedArray(data),colorSpace:'srgb'});
  }
  return tailor;
}

class Probe extends Loom {
  points: Parameters<Loom['point']>[] = [];
  constructor(){ super(noCanvas); }
  override use() {}
  override get painted(){ return true; }
  override surface(n:number,m:number,vertex:Parameters<Loom['surface']>[2]) {
    for(let i=0;i<=n;i++) for(let j=0;j<=m;j++) vertex(i/n,j/m,i,j);
  }
  override point(...p:Parameters<Loom['point']>){ this.points.push(p); }
}

function figureAt(design:number, direction:1|-1, t:number, watch:number) {
  const w = new PondSimulation(10);
  w.crowd.openPromenade();
  const p = w.crowd.people[design>=6 ? 1 : 0];
  p.look=design%6;
  p.direction=direction;
  p.x=600-100*direction;
  p.stride=t*3;
  if(watch===1){p.state='watching';p.velocity=0;}
  const gaze = (direction===1 ? 0 : -Math.PI)-direction*watch*Math.PI/2;
  const heading = stance(p,gaze);
  const m = new Probe();
  const walk = walkingPose(p,heading,225,0,watch);
  promenadeFigure(m,p,design,2.25,t,false,walk,watch,{people:[p],releases:[0]},
    {point:0,stretch:0,adjust:0,shift:0,lean:0,look:0,t:0});
  return m.points;
}

test('all twelve paintings keep their texture coordinates through steps, turns and reactions',()=>{
  assert.equal(figures.length,12);
  for(let design=0;design<12;design++) {
    const rest=figureAt(design,1,0,0);
    for (const dir of [-1,1] as const) for(const t of [.1,.45,.72,1]) {
      const vertices=figureAt(design,dir,t,t);
      assert.equal(vertices.length,rest.length);
      assert.ok(vertices.every(([x,y,z,u,v],i)=>
        Number.isFinite(x+y+z) && u===rest[i][3] && v===rest[i][4]));
    }
  }
});

test('the yellow dress and the blue dress keep the head above the collar in both directions',()=>{
  // Measure from the collar to the ear, using landmarks in the painting.
  for(const [design,earX,earY] of [[5,266,108],[10,665,260]]) {
    const [cx,cy]=figures[design].neck;
    for(const dir of [-1,1] as const) for(let j=0;j<=16;j++) {
      const pose=figureAt(design,dir,j/4,j/16);
      function landmark(u:number,v:number) {
        let min=Infinity, px=0, py=0;
        for(const [x,y,z,a,b] of pose){
          const d=(u-a!)**2+(v-b!)**2;
          if(d<min){min=d;px=x;py=y-z*TILT;}
        }
        return {x:px,y:py};
      }
      const collar=landmark(cx,cy),ear=landmark(earX,earY);
      assert.ok(ear.y-collar.y>3);
      assert.ok(Math.abs(ear.x-collar.x)<(ear.y-collar.y)*.65);
    }
  }
});

test('both boots stay on the boards as the back heel lifts and settles',async()=>{
  const tailor = await patterns('handful');
  const {duration,releaseDelay} = THROW_MOTIONS.overhand;
  for(const facing of [-1,1] as const) {
    const w = new PondSimulation(10);
    w.spatial = true;
    w.handfuls = 1;
    w.nextThrow = {animation:'overhand',lucky:false};
    assert.ok(w.scatter({x:600+facing*171,y:320}));
    for(const elapsed of [0,releaseDelay*.8,releaseDelay,duration*.66,duration]){
      w.elapsed = elapsed;
      const m = new Probe();
      toddler(m,new Probe(),tailor,w,elapsed,1,true);
      assert.ok(m.points.every(([,y])=>y>=-1e-6));
      const contact = m.points.filter(([,y])=>y<1e-6);
      for (const sign of [-1,1]){
        const sole = contact.filter(([,,z])=>z*sign>0).map(([x])=>x);
        assert.ok(Math.abs(Math.max(...sole)-(sign*3.2+5.2))<1e-6);
        if(sign===-1 && elapsed===releaseDelay) assert.ok(Math.min(...sole)>0);
        if(elapsed===duration) assert.ok(Math.min(...sole)<sign*3.2);
      }
    }
  }
});
