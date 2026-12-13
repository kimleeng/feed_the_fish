import { Loom, type Art, type Crop, type Vec } from './mesh.ts';
import { mix, smooth, TAU, TILT } from './movement.ts';
const { sin, cos } = Math;

interface Section { x: number; y: number; radius: number }
export interface Pattern {
  rows: Section[]; left: number; width: number; top: number; height: number;
}

// The paintings are also garment patterns. Measure both silhouettes at
// loading time and loft the cross sections around the moving skeleton.
export class Tailor {
  private patterns = new Map<string, Pattern>();
  private art: Art;
  private plates = new Map<string, ImageData>();

  private plate(name: string) {
    const cached = this.plates.get(name);
    if (cached) return cached;
    // Read each source once at its native resolution. Repeatedly resizing
    // and reading the same 2D context can lose a crop on software WebGL.
    const image = this.art(name);
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const c = canvas.getContext('2d',{willReadFrequently:true})!;
    c.drawImage(image,0,0);
    const data = c.getImageData(0,0,canvas.width,canvas.height);
    this.plates.set(name,data);
    return data;
  }
  constructor(art: Art) { this.art = art; }
  cut(name: string, crop: Crop, count = 30): Pattern {
    const key = name + ':' + crop.join(',') + ':' + count;
    const known = this.patterns.get(key);
    if (known) return known;
    const [left,top,width,height] = crop;
    const plate = this.plate(name);
    const bands: Section[] = [];
    for (let y=0;y<height;y++) {
      let lo = width, hi = -1;
      for (let x=0;x<width;x++) {
        if (plate.data[((top+y)*plate.width+left+x)*4+3] < 153) continue;
        lo = Math.min(lo,x); hi = x;
      }
      if (hi - lo > width * .035) {
        bands.push({x:left+(lo+hi+1)/2,y:top+y+.5,radius:(hi-lo+1)/2});
      }
    }
    if (bands.length < 2) {
      // Keep playing if a browser withholds the alpha channel. A tapered
      // section is preferable to dropping the entire cast and game loop.
      console.error('Missing silhouette',key,plate.width,plate.height);
      for (let i=0;i<=count;i++) {
        const t = i/count;
        bands.push({x:left+width*.5, y:top+(height-1)*t,
          radius:width*(.32+.17*Math.sin(Math.PI*t))});
      }
    }
    const rows = Array.from({length:count+1},(_,i) => {
      // The contours include individual brush bristles. Low-pass the shape
      // independently of the colour so one bristle cannot tilt a whole ring.
      const k = Math.round((bands.length-1)*i/count);
      const r = Math.min(k,bands.length-1-k,Math.ceil(bands.length/count));
      let x = 0, radius = 0, weight = 0;
      for (let j=k-r;j<=k+r;j++) {
        const w = r+1-Math.abs(j-k);
        x += bands[j].x*w; radius += bands[j].radius*w; weight += w;
      }
      return { x:x/weight, y:bands[k].y, radius:radius/weight };
    });
    const pattern = {rows,left,width,top:rows[0].y,height:rows[count].y-rows[0].y};
    this.patterns.set(key,pattern);
    return pattern;
  }
}

// Sculpt the crown, jaw, shoulders, waist and hem from corresponding rings
// of the two prints. Adjust the projected UVs at grazing incidence to keep
// the line of buttons and the face on the curved surface.
export function garment(m: Loom, profile: Pattern, rear: Pattern,
  height: number, width: number, breadth: number, heading: number,
  centre: (t: number) => Vec, sidePin = .5, backPin = .5, twist = 0, pleats = 0, oblique?: Pattern, hemTurn = 0) {
  const count = profile.rows.length - 1;
  const back = Math.max(0,-sin(heading));
  const blend = back ** 2 * (3 - 2*back);
  const painted = m.painted;
  const side = cos(heading);
  let base: Vec;
  m.surface(count,20,(t,s,i,j) => {
    if (!j) base = centre(t);
    const a = profile.rows[i], b = rear.rows[i];
    const u = cos(TAU*s), v = sin(TAU*s);
    const fluting = 1 + pleats*t*t*cos(10*TAU*s);
    const cap = i === 0 || i === count ? .03 : 1;
    const dx = (a.x-profile.left)/profile.width - sidePin;
    const dz = (b.x-rear.left)/rear.width - backPin;
    const x = width * (dx + cap*u*a.radius/profile.width*fluting);
    const z = breadth * (dz + cap*v*b.radius/rear.width*fluting);
    const angle = mix(twist,hemTurn,t);
    const px = x*cos(angle)-z*sin(angle), pz = x*sin(angle)+z*cos(angle);
    const relief = (px*sin(heading)+pz*cos(heading))*TILT*.75;
    // At oblique angles keep the side artwork on the side of the
    // garment. Blend across the fold that rotates into view instead
    // of fading one entire print through the other.
    const across = u*side+v*back;
    const edge = painted ? smooth((back-.42-u*.28*Math.abs(side))/.54) : blend;
    const sideU = a.x+(painted ? mix(u,across*Math.sign(side),.65*back) : u)*a.radius*.95;
    const rearU = b.x+(painted ? mix(v,across,.8*Math.abs(side)) : v)*b.radius*.95;
    if (oblique) {
      const mid = oblique.rows[i];
      const r = Math.asin(back)*4/Math.PI;
      const q = Math.abs(r-1);
      const midU = mid.x+.67*(u+v*Math.sign(cos(heading)))*mid.radius;
      m.point(base[0]+px,base[1]-height*t+relief,base[2]+pz,
        midU,mid.y,0xffffff,1,1,r<1 ? sideU : rearU,r<1 ? a.y : b.y,q*q*(3-2*q));
    } else m.point(base[0]+px,base[1] - height*t + relief,base[2]+pz,
      sideU,a.y,0xffffff,1,1,rearU,b.y,edge);
  });
}

// Sweep cloth along the bones. Across the short bend at the elbow or
// knee, integrate a linear blend of the two tangents (a quadratic fillet).
// This keeps the fabric continuous on both the inside and outside of a joint.
export function limb(m: Loom, cloth: Pattern, start: Vec, joint: Vec, end: Vec,
  thickness: number, seam: number, heading: number, shade: number, stop = 1,
  cuff?: (u: number, v: number) => Vec) {
  const count = Math.round(stop*(cloth.rows.length-1));
  const angle = m.painted ? Math.asin(sin(heading)) : .72*sin(heading);
  const cu = cos(angle), su = sin(angle);
  let warp = cu, weft = su;
  const ax = (joint[0]-start[0])/seam, ay = (joint[1]-start[1])/seam, az = (joint[2]-start[2])/seam;
  const bx = (end[0]-joint[0])/(1-seam), by = (end[1]-joint[1])/(1-seam), bz = (end[2]-joint[2])/(1-seam);
  let x = 0, y = 0, z = 0, ca = 0, sa = 0, cb = 0, sb = 0;
  m.surface(count,14,(t,s,i,j) => {
    const row = cloth.rows[i];
    if (!j) {
      const w = .107;
      const q = Math.max(0,Math.min(1,(t-seam+w)/(2*w)));
      const b = t>seam+w ? t-seam : w*q*q;
      const a = t-b;
      x = start[0]+ax*a+bx*b; y = start[1]+ay*a+by*b; z = start[2]+az*a+bz*b;
      const dx = mix(ax,bx,q), dy = mix(ay,by,q), dz = mix(az,bz,q);
      const planar = Math.max(.001,Math.hypot(dx,dy)), length = Math.hypot(planar,dz);
      ca = -dy/planar; sa = dx/planar; cb = planar/length; sb = dz/length;
      if (m.painted) {
        // Project the cloth across this section of the bent arm. Ease
        // back to the original weave if we're looking straight up a cuff.
        const a = su*ca+TILT*sa, b = cu*cb+sb*(TILT*ca-su*sa);
        const len = Math.hypot(a,b);
        const weight = smooth((len-.08)/.45);
        warp = mix(cu,b/Math.max(.08,len),weight);
        weft = mix(su,a/Math.max(.08,len),weight);
      }
    }
    const u = cos(TAU*s), v = sin(TAU*s);
    const cap = (i === 0 || (!cuff && i===count)) ? .14 : 1;
    const r = thickness*row.radius/cloth.width*cap;
    let px = x+r*(u*ca-v*sa*sb), py = y+r*(u*sa+v*ca*sb), pz = z+r*v*cb;
    if (cuff && t>.91) {
      const target = cuff(u,v), pin = smooth((t-.91)/.09);
      px = mix(px,target[0],pin); py = mix(py,target[1],pin); pz = mix(pz,target[2],pin);
    }
    m.point(px,py,pz,row.x + row.radius*.94*(u*warp-v*weft),row.y,0xffffff,shade);
  });
}
