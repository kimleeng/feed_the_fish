import * as THREE from 'three';
import type { Animal, PondSimulation } from '../simulation.ts';
import { Loom, paintTexture } from './mesh.ts';
import { LENGTHS, perspective, smooth, TAU, type Stroke } from './movement.ts';
import { glideDistance, type Glide } from './landing.ts';
const { sin, cos } = Math;

const water = `
uniform sampler2D garden;
uniform sampler2D below;
uniform sampler2D mirror;
uniform float time;
uniform vec2 wind;
varying vec2 point;

void main(){
  vec2 p = point * vec2(1200.,800.);
  vec2 centre = (p - vec2(600.,389.)) / vec2(498.,230.);
  float pond = 1.-smoothstep(.97,1.04,dot(centre,centre));
  if(pond < .0001) {
    gl_FragColor = texture2D(garden, point);
    return;
  }
  // Two crossing ripples move the reflected paint. The short waves
  // interrupt the long gold strokes from the pavilion and lanterns.
  vec2 uv = vec2(point.x,1.-point.y);
  vec2 texel = vec2(1./1200.,1./800.);
  float drift = sin(.063*p.y + .017*p.x + time*.32);
  float a = sin(p.y*.38 + p.x*.057 + time*1.72 + sin(p.x*.081 - time*.64 + drift)*1.8);
  float b = sin(p.y*.68 - p.x*.079 - time*1.34 + sin(.037*p.x + time*.44)*2. + drift*3.);
  float c = sin(p.y*1.43 + p.x*.13 + time*2.7 + 2.4*a);
  float wave = (.58*a + .28*b + .14*c);
  vec2 shift = texel * vec2(wave*2.7 + .64*c, b*.47 + .44*a) * (1.+length(wind)*.42);
  vec3 colour = texture2D(garden, point + shift * pond * .59).rgb;
  vec3 glaze = texture2D(garden, point - shift * pond * .92).rgb;
  colour = mix(colour,glaze,.26);
  float shimmer = smoothstep(.67,.94,wave + .085*c);
  // A fragment's alpha in the fish pass records height through the water.
  // Shallow noses stay sharp, deeper scales recede into reflected colour.
  vec4 fish = texture2D(below,uv+shift*.36);
  if (fish.a>.001) {
    float depth = 1.-fish.a;
    vec3 caustic = vec3(.23,.175,.094)*smoothstep(.33,.9,wave - .13*c);
    // Undo premultiplication after filtering. Empty water samples must
    // soften the fins without drawing dark fringes around them.
    vec3 scales = fish.rgb / max(.035,fish.a);
    vec3 pigment = scales * mix(vec3(1.09,1.,.98),vec3(.79,.89,.97),depth) + caustic;
    float air = smoothstep(.93,1.,fish.a);
    float amount = mix(.14,.81,fish.a) + .17*air;
    amount *= 1.-.49*shimmer*(1.-air);
    colour = mix(colour, pigment, amount * smoothstep(0.,.33,fish.a));
  }
  vec4 reflection = texture2D(mirror,uv+shift*vec2(1.7,2.4));
  float fragment = smoothstep(-.75,.55,.44*a+.52*c+.34*b);
  colour = mix(colour,reflection.rgb*vec3(.93,.95,.93), reflection.a*pond*(.12+.39*fragment));
  colour += pond * ((wave*.024) + vec3(.26,.205,.135)*shimmer*(.53 + .6*glaze.r));
  gl_FragColor = vec4(colour,1.);
}`;

export class Water {
  fish = new THREE.WebGLRenderTarget(1200,800);
  reflection = new THREE.WebGLRenderTarget(720,480);
  private garden: THREE.Texture;
  private plane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  constructor(painting: HTMLImageElement) {
    this.garden = paintTexture(painting);
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        time: { value: 0 }, wind: { value: new THREE.Vector2() }, garden: { value: this.garden },
        below: { value: this.fish.texture }, mirror: { value: this.reflection.texture },
      },
      vertexShader: `varying vec2 point;
        void main(){point=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: water,
    }));
    this.plane.frustumCulled = false;
  }
  paint(r: THREE.WebGLRenderer, camera: THREE.Camera, w: PondSimulation,
    below: THREE.Scene, flock: THREE.Scene, reduced: boolean) {
    const u = this.plane.material.uniforms;
    u.time.value = reduced ? 0 : w.elapsed;
    const wind = w.wind.current;
    u.wind.value.set(reduced ? 0 : wind.x,reduced ? 0 : wind.y);
    const height = Math.min(1200,r.domElement.height);
    this.fish.setSize(Math.round(height*1.5),height);
    r.setRenderTarget(this.fish);
    // The alpha channel stores depth. The very first draw also needs
    // transparent black in empty texels, before Three sets scene defaults.
    r.setClearColor(0,0);
    r.clear();
    r.render(below,camera);
    // Reflect the same animated meshes about the pond plane. The reflected
    // neck and tips therefore follow the live silhouette through every turn.
    r.setRenderTarget(this.reflection);
    r.clear();
    flock.scale.y = -1;
    r.render(flock,camera);
    flock.scale.y = 1;
    r.setRenderTarget(null);
    r.clear();
    r.render(this.plane,camera);
  }
  dispose() {
    this.fish.dispose(); this.reflection.dispose(); this.garden.dispose();
    this.plane.geometry.dispose(); this.plane.material.dispose();
  }
}

export function shadow(m: Loom, x: number, y: number, width: number, depth: number, alpha: number, land = true) {
  m.place(x,y,1,0);
  m.surface(3,20,(t,s) => {
    const dx = cos(s*TAU) * t * width;
    m.point(dx,.2,sin(s*TAU)*t*depth - dx*.26, -1,0,land ? 0x401d34 : 0x022c3a,1,alpha*(1-t)**1.45);
  });
}

// A pair of broken brush strokes travels out from the keel. Grow the
// trail from the splash instead of drawing a full swimming wake at impact.
function landingWake(m: Loom, g: Glide, scale: number) {
  const age = g.elapsed/g.duration;
  const length = glideDistance(g, g.elapsed)/scale;
  const foam = smooth(age/.1) * (1-smooth((age-.34)/.66));
  for (const sign of [-1,1]) for (let i=0;i<3;i++) {
    m.surface(28,1,(t,s) => {
      const wave = sin(17*t + i*2.7 + sign - age*4);
      const width = 14 + t*(21+27*age) + i*4 + wave*1.6;
      const alpha = foam * sin(t*Math.PI)**.55 * (.64 + .32*wave) * (1-i*.25);
      m.point(10-t*(42+length),.3,sign*(width+s*(6-i)), -1,0,i===1 ? 0xffecba : 0xc3ebdf,1,alpha);
    });
  }
}

export function ripples(m: Loom, a: Animal, p: Stroke, time: number, strength = 1) {
  const scale = LENGTHS[a.profile.id] * perspective(a.y) / 100;
  const flying = smooth(a.altitude / 22);
  const swimming = a.profile.kind === 'bird';
  if (swimming) shadow(m, a.x - a.altitude*.27,a.y+2,scale*74,scale*41,.79 - .55*flying,false);
  if (flying > .99 || strength === 0 || (a.flight?.landing && a.state==='landing')) return;
  m.place(a.x,a.y,scale,p.heading);
  if (a.glide) landingWake(m,a.glide,scale);
  const speed = a.glide ? a.glide.exit/a.profile.speed * smooth(a.glide.elapsed/a.glide.duration)
    : (a.forwardSpeed ?? 0) / a.profile.speed;
  const glint = swimming ? 0xffe8a7 : 0xffd791;
  for (let i=0;i<3;i++) {
    const life = (i / 3 + (time * .65 + a.phase) % 1) % 1;
    const radius = (swimming ? 28 : 11) + life * 36;
    const glow = sin(life*Math.PI) * strength * (1-flying);
    m.surface(48,1,(t,s) => {
      const angle = TAU*t;
      const r = radius + s * (swimming ? 1.65 : 2) + 1.2*sin(7*angle+time*2);
      const flash = .5 + .4*sin(angle*5 + a.id + time) + .1*cos(angle*8-time*.5);
      m.point((swimming ? -life*speed*44 : 37) + r*cos(angle),.1,r*sin(angle)*.77,-1,0,glint,1,glow*flash*.8);
    });
  }
  if (!swimming || speed < .04) return;
  for (const sign of [-1,1]) for (let i=0;i<2;i++) {
    m.surface(24,1,(t,s) => {
      const x = t * (62 + speed * 110);
      const z = 13 + Math.sqrt(x)*2 + i*8 + x*.16 + sin(t*18-time*4)*1.3;
      const alpha = smooth(t*8) * (1-t) * (1-flying) * (.65 + .3*sin(t*21-time*4+sign*3));
      m.point(21-x,.2,sign*(z + s*2.8) + p.bend*x*t*.44,-1,0,glint,1,alpha*(1-i*.42));
    });
  }
}
