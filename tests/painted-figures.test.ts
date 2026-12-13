import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PondSimulation } from '../src/simulation.ts';
import { THROW_MOTIONS } from '../src/throws.ts';
import { Loom } from '../src/pond3d/mesh.ts';
import { Tailor } from '../src/pond3d/tailor.ts';
import { promenadePlates, promenadeFigure, promenadeFrame } from '../src/pond3d/promenade.ts';
import { toddler, paintedThrowTime } from '../src/pond3d/boy.ts';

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

test('a passerby stays in profile until the turn, then watches and steps back into the walk', ()=>{
  for (const age of ['adult','kid'] as const) {
    for (const [look,plate] of promenadePlates[age].entries()) for(const direction of [-1,1] as const) {
      const w = new PondSimulation(359);
      w.spatial = true;
      w.crowd.openPromenade();
      const p = w.crowd.people[0];
      Object.assign(p,{age,look,direction,x:750-direction*300,stop:{x:750,y:738},state:'approaching',
        watchDuration:4,watchRemaining:4,nextIdleAt:Infinity,stopRoll:0});
      w.crowd.people = [p];
      const steps = new Set<number>(), arrival:number[] = [], departure:number[] = [];
      const acting:number[] = [];
      let prev=-Infinity;
      for(let i=0;i<60*13;i++){
        const {index,offset} = promenadeFrame(p,false);
        assert.ok(plate.cells[index] && Number.isFinite(offset));
        const x=(p.x+offset)*direction;
        assert.ok(x>=prev-.01 && (prev===-Infinity || x-prev<12),plate.name);
        prev=x;
        if(p.state==='watching'){
          if(acting.at(-1)!==index)acting.push(index);
          assert.equal(promenadeFrame(p,true,1).index,11);
        } else {
          assert.deepEqual(promenadeFrame(p,false,1),{index,offset});
          if(index<8)steps.add(index);
          else {
            assert.notEqual(p.state,'walking');
            const turn=p.state==='leaving'?departure:arrival;
            if(index!==turn.at(-1))turn.push(index);
          }
        }
        w.crowd.step(1/60,true);
      }
      assert.equal(steps.size,8,plate.name);
      assert.deepEqual(arrival,[8,9,10,11],plate.name);
      assert.deepEqual(departure,[11,10,9,8],plate.name);
      const poses=plate.name==='sage'?plate.look:plate.gesture;
      assert.deepEqual(acting,[11,...poses,...poses.slice(0,-1).reverse(),11],plate.name);
      assert.equal(p.state,'walking');
    }
  }
});

test('each registered painting has a clear border and the feet stay on the path',async()=>{
  for (const plate of [...promenadePlates.adult,...promenadePlates.kid]) {
    const image=sharp(fileURLToPath(new URL('../src/art/walk-'+plate.name+'.png',import.meta.url)));
    const {info,data}=await image.extractChannel(3).raw().toBuffer({resolveWithObject:true});
    const alpha=(x:number,y:number)=>data[info.width*y+x];
    assert.equal(plate.cells.length,16);
    for(const cel of plate.cells){
      assert.deepEqual([cel.width,cel.height],[info.width,info.height]);
      for(let y=cel.top;y<cel.bottom;y++){
        assert.ok(!alpha(cel.start,y) && !alpha(cel.end-1,y),plate.name);
      }
      for(let x=cel.start;x<cel.end;x++){
        assert.ok(!alpha(x,cel.top) && !alpha(x,cel.bottom-1),plate.name);
      }
      assert.ok(data.subarray(info.width*cel.sole+cel.start,info.width*cel.sole+cel.end).some(a=>a>120));
    }
  }
});

test('the full painting mirrors around the body without bending the head or separating the limbs',()=>{
  const w=new PondSimulation(359);
  w.crowd.openPromenade();
  const [adult,kid]=w.crowd.people;
  for (const p of [adult,kid]) for(let look=0;look<6;look++) for(const direction of [-1,1] as const){
    Object.assign(p,{look,direction,state:'walking',stop:null});
    for(let i=0;i<24;i++){
      const m=new Probe();
      p.stride=i/5;
      promenadeFigure(m,new Probe(),p,i/5,false,[0]);
      assert.equal(m.points.length,4);
      const [a,b,c,d]=m.points;
      assert.deepEqual(a.slice(0,2),[b[0],c[1]]);
      assert.deepEqual(d.slice(0,2),[c[0],b[1]]);
      assert.equal((c[0]-a[0])*direction,c[3]!-a[3]!);
      assert.equal(a[1]-b[1],b[4]!-a[4]!);
      assert.ok(m.points.every(v=>v[2]===0));
    }
  }
});

test('all painted throws respond immediately, hold the entire pose and release on the physics clock',async()=>{
  const tailor=await patterns('handful');
  for(const animation of ['toss','overhand','spread'] as const) for(const facing of [-1,1] as const) {
    const w=new PondSimulation(359);
    w.elapsed=12.234;
    w.spatial=true;
    w.handfuls=2;
    w.nextThrow={animation,lucky:false};
    w.scatter({x:600+facing*170,y:321});
    const action=w.currentThrow!;
    const start=action.startedAt,launch=w.food[0].releaseAt;
    const pose=(t:number)=>{
      w.elapsed=t;
      const m=new Probe();
      const hand=toddler(m,new Probe(),tailor,w,t,.9,true);
      return {hand,points:m.points};
    };
    assert.ok(paintedThrowTime(action,start)>start);
    assert.deepEqual(pose(start),pose(start+.035));
    assert.ok(paintedThrowTime(action,launch-.001)<launch);
    assert.equal(paintedThrowTime(action,launch),launch);
    const released=pose(launch);
    assert.deepEqual(released.hand,w.food[0].origin);
    assert.deepEqual(released,pose(launch+.04));
    assert.notDeepEqual(released.hand,pose(launch+.15).hand);
    const samples=new Set<number>();
    for(let i=0;i<120*THROW_MOTIONS[animation].duration;i++)samples.add(paintedThrowTime(action,start+i/120));
    assert.ok(samples.size>=10 && samples.size<=14);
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
