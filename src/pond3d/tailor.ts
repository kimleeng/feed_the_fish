import { Loom, type Art, type Crop, type Vec } from './mesh.ts';
import { mix, TAU, TILT } from './movement.ts';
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
  centre: (t: number) => Vec, sidePin = .5, backPin = .5, twist = 0, pleats = 0, oblique?: Pattern) {
  const count = profile.rows.length - 1;
  const back = Math.abs(sin(heading));
  const blend = back ** 2 * (3 - 2*back);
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
    const angle = twist*(1-t);
    const px = x*cos(angle)-z*sin(angle), pz = x*sin(angle)+z*cos(angle);
    const relief = (px*sin(heading)+pz*cos(heading))*TILT*.75;
    const sideU = a.x+u*a.radius*.95, rearU = b.x+v*b.radius*.95;
    if (oblique) {
      const mid = oblique.rows[i];
      const r = Math.asin(back)*4/Math.PI;
      const q = Math.abs(r-1);
      const midU = mid.x+.67*(u+v*Math.sign(cos(heading)))*mid.radius;
      m.point(base[0]+px,base[1]-height*t+relief,base[2]+pz,
        midU,mid.y,0xffffff,1,1,r<1 ? sideU : rearU,r<1 ? a.y : b.y,q*q*(3-2*q));
    } else m.point(base[0]+px,base[1] - height*t + relief,base[2]+pz,
      sideU,a.y,0xffffff,1,1,rearU,b.y,blend);
  });
}

// Skin a sleeve or trouser continuously across both bones. The rings stay
// normal to the centre line, including through the flexed knee and elbow.
export function limb(m: Loom, cloth: Pattern, start: Vec, joint: Vec, end: Vec,
  thickness: number, seam: number, heading: number, shade: number, stop = 1, startAt = 0) {
  const count = cloth.rows.length - 1;
  const lo = Math.round(startAt*count), hi = Math.round(stop*count);
  let angle = 0, x = 0, y = 0, z = 0;
  m.surface(hi-lo,10,(t,s,i,j) => {
    const row = cloth.rows[lo+i];
    if (!j) {
      const first = t < seam, a = first ? start : joint, b = first ? joint : end;
      const r = first ? t/seam : (t-seam)/(1-seam);
      x = mix(a[0],b[0],r); y = mix(a[1],b[1],r); z = mix(a[2],b[2],r);
      angle = Math.atan2(b[0]-a[0],a[1]-b[1]);
    }
    const u = cos(TAU*s), v = sin(TAU*s);
    const cap = (i === 0 || (stop===1 && i===hi-lo)) ? .14 : 1;
    const r = thickness*row.radius/cloth.width*cap;
    const rise = .26*(u*cos(angle)*sin(heading) + v*cos(heading));
    m.point(x + r*u*cos(angle), y + r*(u*sin(angle)+rise), z + r*v*.94,
      row.x + row.radius*.92*(u*cos(heading) - v*sin(heading)) * (cos(heading)<0?-1:1),row.y,
      0xffffff,shade);
  });
}
