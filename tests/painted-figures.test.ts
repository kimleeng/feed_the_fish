import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PondSimulation } from '../src/simulation.ts';
import { THROW_MOTIONS } from '../src/throws.ts';
import { Loom } from '../src/pond3d/mesh.ts';
import { Tailor } from '../src/pond3d/tailor.ts';
import { portrait } from '../src/pond3d/sunday.ts';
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

test('turning keeps the same skull outline in local space and the paint attached to each vertex',async()=>{
  const tailor = await patterns('sunday-faces');
  for(const row of [0,1,2]){
    const head = (yaw:number)=>{
      const m = new Probe();
      portrait(m,tailor,row,[0,0,0],18,0,yaw,.12,.08);
      return m.points.map(([x,,z,...paint])=>[Math.round(1e6*Math.hypot(x,z)),...paint]);
    };
    const profile = head(0);
    for(let i=1;i<=8;i++) assert.deepEqual(head(-i*Math.PI/8),profile);
  }
});

test('both boots stay on the boards as the back heel lifts and settles',async()=>{
  const tailor = await patterns('child','sunday-faces');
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
