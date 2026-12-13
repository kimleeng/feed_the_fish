import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { pathY } from '../src/observers.ts';
import { paintedHeight } from '../src/pond3d/cel.ts';
import { PondSimulation } from '../src/simulation.ts';
import { THROW_MOTIONS } from '../src/throws.ts';
import { Loom } from '../src/pond3d/mesh.ts';
import { Tailor } from '../src/pond3d/tailor.ts';
import { promenadePlates, promenadeFigure, promenadeFrame } from '../src/pond3d/promenade.ts';
import { toddler } from '../src/pond3d/boy.ts';
import { feederHeight, feederPose } from '../src/pond3d/feeder-poses.ts';
import { DOCK_POSITION } from '../src/thrower-art.ts';

const noCanvas = () => { throw new Error('Unloaded painting'); };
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

test('the bench back reaches the hips of a painted adult and sits just below the feeder’s crown', () => {
  const w = new PondSimulation(359);
  w.crowd.openPromenade();
  const bench = 95;
  assert.ok(feederHeight > bench && feederHeight < bench * 1.2);
  for (const p of w.crowd.people) {
    const height = paintedHeight(p);
    if (p.age === 'adult') assert.ok(height > bench * 1.8 && height < bench * 2.2);
    else assert.ok(height > feederHeight && height < bench * 1.65);
  }
});

test('a passerby stays in profile until the turn, then watches and steps back into the walk', ()=>{
  for (const age of ['adult','kid'] as const) {
    for (const [look,plate] of promenadePlates[age].entries()) for(const direction of [-1,1] as const) {
      const w = new PondSimulation(359);
      w.spatial = true;
      w.crowd.openPromenade();
      const p = w.crowd.people[0];
      Object.assign(p,{age,look,direction,x:750-direction*300,stop:{x:750,y:738},state:'approaching',
        watchDuration:4,watchRemaining:4,nextIdleAt:Infinity,stopRoll:0});
      p.y = pathY(p.x, p.lane);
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

test('the painted boy holds whole poses, with the right hand opening at each actual release',()=>{
  for (const animation of ['toss','overhand','spread'] as const) for (const facing of [-1,1] as const) {
    const w = new PondSimulation(359);
    w.elapsed = 12.234;
    w.spatial = true;
    w.handfuls = 2;
    w.nextThrow = {animation,lucky:false};
    w.scatter({x:600+facing*170,y:321});
    const action = w.currentThrow!;
    const start = action.startedAt, launch = w.food[0].releaseAt;
    const pose = (t:number) => {
      w.elapsed = t;
      const m = new Probe();
      const hand = toddler(m,new Probe(),new Tailor(noCanvas),w,t,1,true);
      return {hand,points:m.points};
    };
    assert.notEqual(feederPose(action,start,1,start),feederPose(null,start,1,start));
    assert.deepEqual(pose(start),pose(start+.035));
    assert.ok(pose(launch-.001).points.length>4,'the handful stays on the palm during the wind-up');
    const released = pose(launch);
    assert.equal(released.points.length,4,'a single intact painting with no extra pellets');
    for (const pellet of w.food) assert.deepEqual(released.hand,pellet.origin);
    assert.deepEqual(released,pose(launch+.04));
    assert.notDeepEqual(released.hand,pose(launch+.15).hand);
    const samples = new Set();
    for(let i=0;i<120*THROW_MOTIONS[animation].duration;i++) samples.add(feederPose(action,start+i/120,1,0));
    assert.ok(samples.size>=10 && samples.size<=14);
    const follow = feederPose(action,launch+.21,1,0);
    assert.equal(follow.plate==='dock-left',facing<0);
  }
});

test('dock paintings keep the boot baseline, transparent borders and real hand contacts',async()=>{
  for(const name of ['rest','toss','high','sweep','left']){
    const sheet = sharp(fileURLToPath(new URL('../src/art/dock-'+name+'.png',import.meta.url)));
    const {info,data} = await sheet.ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[1760,1024]);
    const alpha = (x:number,y:number) => data[(y*info.width+x)*4+3];
    for(let i=0;i<10;i++){
      const left = (i%5)*352, top = Math.floor(i/5)*512;
      for(let y=top;y<top+512;y++) assert.ok(!alpha(left,y) && !alpha(left+351,y));
      for(let x=left;x<left+352;x++) assert.ok(!alpha(x,top) && !alpha(x,top+511));
      for (const dx of [-45,45]) assert.ok(alpha(left+160+dx,top+494)>128,name+' boot '+i);
    }
    for (const animation of ['toss','overhand','spread'] as const) {
      const action = {animation,id:0,startedAt:0,facing:1 as const,lucky:false};
      const {releaseDelay} = THROW_MOTIONS[animation];
      const cel = feederPose(action,releaseDelay,1,releaseDelay);
      if (cel.plate!=='dock-'+name) continue;
      const x = Math.round(cel.axis+(cel.palm.x-DOCK_POSITION.x)*cel.stature/feederHeight);
      const y = Math.round(cel.sole+(cel.palm.y-DOCK_POSITION.y)*cel.stature/feederHeight);
      assert.ok(alpha(x,y)>128 && data[(y*info.width+x)*4]>175,'release should be on the painted hand');
    }
  }
});
