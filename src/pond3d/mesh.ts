import * as THREE from 'three';
import { TILT, UP, TAU, mix } from './movement.ts';
import { bristlePlate, oilLight } from './oils.ts';

export type Art = (name: string) => HTMLImageElement;
export type Vec = [number, number, number];
export type Crop = [number, number, number, number];
const { cos, sin } = Math;
const STRIDE = 12;

// The colour plates contain the brushwork. Light is applied in the same
// display colour space as the painting, keeping the values of the midtones.
const vertexShader = `
attribute vec4 pigment;
attribute vec3 second;
varying vec3 world;
varying vec4 tint;
varying vec2 paint;
varying float textured;
varying vec3 back;
void main(){
  world = position;
  tint = pigment;
  // Negative U marks solid geometry. Under MSAA a covered pixel's centre
  // can lie just outside a painted edge, so classify before interpolation.
  textured = step(0., uv.x);
  paint = uv;
  back = second;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;
const fragmentShader = `
uniform sampler2D sheet;
uniform float waterline;
uniform bool unlit;
uniform bool submerged;
uniform float textureLight;
varying vec3 world;
varying vec4 tint;
varying vec2 paint;
varying float textured;
varying vec3 back;
#ifdef OIL
${oilLight}
#endif
void main(){
  if (world.y < waterline) discard;
  vec4 ink = vec4(1.);
  if(textured > .5){
    ink = texture2D(sheet,paint);
    if(back.z > .001) ink = mix(ink, texture2D(sheet,back.xy),back.z);
    if(ink.a < .28) discard;
  }
  vec3 c = ink.rgb * tint.rgb;
  if (!unlit) {
    vec3 base = c;
    vec3 n = normalize(cross(dFdx(world),dFdy(world)));
    vec3 eye = normalize(vec3(0.,.49,1.));
    float l = dot(n, normalize(vec3(.58,.8,-.25)));
    float rim = pow(1.-clamp(dot(n,eye),0.,1.),2.);
    #ifdef OIL
    c = paintLight(base,n,rim);
    #else
    float sun = smoothstep(.18,.92,l);
    c *= mix(vec3(.79,.80,.89), vec3(1.09,1.045,1.01), smoothstep(-.8,.7,l));
    c += vec3(.13,.084,.03)*sun*(.35+rim*3.);
    c += vec3(.021,.055,.076)*max(0.,-n.y);
    c = mix(base,c,textureLight);
    c += vec3(.046,.018,-.012)*sun;
    #endif
  }
  float light = clamp(1.0 + world.y * .022,.03,1.);
  gl_FragColor = submerged ? vec4(c*light,light) : vec4(c,tint.a);
}`;

// Each atlas is submitted once per pass. The rings and feather strips write
// directly into reusable indexed buffers. Only their active ranges are sent.
class Batch {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  count = 0;
  triangles = 0;
  private verts!: THREE.InterleavedBuffer;
  private indices!: THREE.BufferAttribute;
  private capacity = 0;
  texture: THREE.Texture;
  constructor(texture: THREE.Texture, unlit: boolean, waterline: number, submerged: boolean, textureLight: number,
    oils?: { plate: THREE.DataTexture; frequency: THREE.Vector2; portrait: boolean }) {
    this.texture = texture;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      vertexShader, fragmentShader, side: THREE.DoubleSide,
      defines: oils ? { OIL: 1 } : {},
      uniforms: { sheet: { value: texture }, unlit: { value: unlit }, waterline: { value: waterline },
        ...(oils && { bristles:{value:oils.plate}, frequency:{value:oils.frequency}, portrait:{value:oils.portrait} }),
        submerged: { value: submerged }, textureLight: { value: textureLight } },
      transparent: unlit, depthWrite: !unlit, forceSinglePass: true,
    }));
    this.mesh.frustumCulled = false;
    this.grow(2048);
  }
  private grow(capacity: number) {
    const verts = new THREE.InterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage);
    const indices = new THREE.BufferAttribute(new Uint32Array(capacity * 6), 1).setUsage(THREE.DynamicDrawUsage);
    if (this.capacity) {
      verts.array.set(this.verts.array);
      indices.array.set(this.indices.array);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(verts, 3, 0));
    geo.setAttribute('uv', new THREE.InterleavedBufferAttribute(verts, 2, 3));
    geo.setAttribute('pigment', new THREE.InterleavedBufferAttribute(verts, 4, 5));
    geo.setAttribute('second', new THREE.InterleavedBufferAttribute(verts, 3, 9));
    geo.setIndex(indices);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.verts = verts;
    this.indices = indices;
    this.capacity = capacity;
  }
  grid(n: number, m: number) {
    const required = this.count + (n + 1) * (m + 1);
    if (required > this.capacity) this.grow(Math.max(required, this.capacity * 2));
    const a = this.indices.array;
    let i = this.triangles;
    for (let r = 0; r < n; r++) {
      let v = this.count + r * (m + 1);
      for (let s = 0; s < m; s++, v++) {
        const w = v + m + 1;
        a[i++] = v; a[i++] = w; a[i++] = v + 1;
        a[i++] = v + 1; a[i++] = w; a[i++] = w + 1;
      }
    }
    this.triangles = i;
    return this.verts.array;
  }
  commit() {
    this.mesh.visible = !!this.count;
    if (!this.count) return;
    this.mesh.geometry.setDrawRange(0, this.triangles);
    this.verts.clearUpdateRanges();
    this.verts.addUpdateRange(0, this.count * STRIDE);
    this.indices.clearUpdateRanges();
    this.indices.addUpdateRange(0, this.triangles);
    this.verts.needsUpdate = this.indices.needsUpdate = true;
  }
}

export function paintTexture(image: HTMLImageElement | HTMLCanvasElement) {
  const texture = new THREE.Texture(image);
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export class Loom {
  scene = new THREE.Scene();
  private bristles?: THREE.DataTexture;
  private textures = new Map<string, THREE.Texture>();
  private batches = new Map<string, Batch>();
  private batch!: Batch;
  private data!: THREE.TypedArray;
  private x = 0; private y = 0; private z = 0;
  private scale = 1; private cs = 1; private sn = 0;
  private u = 1; private v = 1;
  private art: Art;
  private waterline: number;
  private unlit: boolean;
  private submerged: boolean;
  private textureLight: number;
  constructor(art: Art, waterline = -10000, unlit = false, submerged = false, textureLight = .72) {
    this.art = art;
    this.waterline = waterline;
    this.unlit = unlit;
    this.submerged = submerged;
    this.textureLight = textureLight;
  }
  reset() {
    for (const b of this.batches.values()) b.triangles = b.count = 0;
  }
  commit() {
    for (const b of this.batches.values()) b.commit();
  }
  dispose() {
    for (const b of this.batches.values()) {
      b.mesh.geometry.dispose(); b.mesh.material.dispose();
    }
    for (const texture of this.textures.values()) texture.dispose();
    this.bristles?.dispose();
  }
  oils(name: string, width: number, height: number) {
    this.use(name,width,height,undefined,'oils');
  }
  get painted() { return this.batch.mesh.material.defines.OIL===1; }
  use(name: string, width: number, height: number, source?: HTMLCanvasElement, finish: 'lit' | 'oils' | 'cel' = 'lit') {
    const key = finish === 'lit' ? name : finish+'/'+name;
    let b = this.batches.get(key);
    if (!b) {
      let texture = this.textures.get(name);
      if (!texture) {
        texture = paintTexture(source ?? this.art(name));
        this.textures.set(name,texture);
      }
      const portrait = name==='handful';
      const oils = finish === 'oils' ? {
        plate: this.bristles ??= bristlePlate(), portrait,
        frequency: new THREE.Vector2(width,height).divideScalar(portrait ? 248 : 164),
      } : undefined;
      b = new Batch(texture,this.unlit,this.waterline,this.submerged,this.textureLight,oils);
      // A painted cel already contains its light and shadow. It still writes
      // depth like the other figures, including where they cross on the path.
      if (finish === 'cel') b.mesh.material.uniforms.unlit.value = true;
      this.batches.set(key, b);
      this.scene.add(b.mesh);
    }
    if (source) b.texture.needsUpdate = true;
    this.batch = b;
    this.u = 1 / width; this.v = 1 / height;
  }
  // X is along the animal's spine toward the nose. Y is height above
  // the ground. Z is to its right. All headings are continuous radians.
  place(x: number, y: number, scale: number, angle: number, height = 0) {
    this.x = x; this.y = height / UP; this.z = (y - 400) / TILT;
    this.scale = scale; this.cs = cos(angle); this.sn = sin(angle);
  }
  point(x: number, y: number, z: number, u = -1, v = 0, color = 0xffffff, shade = 1, alpha = 1,
    u2 = 0, v2 = 0, blend = 0) {
    const d = this.data;
    let i = this.batch.count++ * STRIDE;
    d[i++] = this.x + (this.cs * x - this.sn * z) * this.scale;
    d[i++] = this.y + y * this.scale / UP;
    d[i++] = this.z + (this.sn * x + this.cs * z) * this.scale;
    d[i++] = u * this.u; d[i++] = v * this.v;
    d[i++] = (color >> 16) * shade / 255;
    d[i++] = ((color >> 8) & 255) * shade / 255;
    d[i++] = (color & 255) * shade / 255;
    d[i++] = alpha;
    d[i++] = u2 * this.u; d[i++] = v2 * this.v; d[i] = blend;
  }
  surface(n: number, m: number, vertex: (t: number, s: number, i: number, j: number) => void) {
    this.data = this.batch.grid(n, m);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) vertex(i / n, j / m, i, j);
  }
  oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number,
    crop?: Crop, density = 6, shade = 1) {
    this.surface(density, density * 2, (t, s) => {
      const a = Math.PI * t, b = TAU * s;
      const dx = -cos(a), dy = sin(a) * cos(b), dz = sin(a) * sin(b);
      this.point(x + dx * rx, y + dy * ry, z + dz * rz,
        crop ? crop[0] + (.5 + dx * .5) * crop[2] : -1,
        crop ? crop[1] + (.5 - dy * .5) * crop[3] : 0, color, shade);
    });
  }
}

// Catmull-Rom interpolation through the artist's section centres, radii
// and texture pins. The end tangents follow the first and last segments.
export function spline(rows: number[][], t: number) {
  const x = t * (rows.length - 1), i = Math.floor(x), f = x - i;
  const a = rows[Math.max(0, i - 1)], b = rows[i];
  const c = rows[Math.min(i + 1, rows.length - 1)], d = rows[Math.min(i + 2, rows.length - 1)];
  return b.map((v, k) => mix(v, c[k], f) + .5 * f * (1 - f) *
    ((v * 2 - a[k] - c[k]) * (1 - f) - (v + d[k] - 2 * c[k]) * f));
}
