import test from 'node:test';
import assert from 'node:assert/strict';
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
