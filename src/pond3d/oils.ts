import * as THREE from 'three';

// A small repeatable relief plate. Each stroke has one load of pigment,
// a raised leading edge and finer parallel grooves left by the bristles.
// Build it once for the cast. Mipmaps filter the grooves at playing size.
export function bristlePlate() {
  const size = 256;
  const pixels = new Uint8Array(size*size*4).fill(128);
  let seed = 1935;
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for (let i=0;i<750;i++) {
    const x = Math.floor(random()*size), y = Math.floor(random()*size);
    const length = 9+random()*20, width = 2+random()*6;
    const bend = (random()-.5)*width;
    const direction = -.44+(random()-.5)*1.13;
    const dx = Math.cos(direction), dy = Math.sin(direction);
    const value = random(), hue = random(), phase = random()*6.28;
    const radius = Math.ceil(length+width);
    for (let j=-radius;j<=radius;j++) for (let k=-radius;k<=radius;k++) {
      const t = (j*dx+k*dy)/length;
      if (Math.abs(t)>1) continue;
      const across = k*dx-j*dy+bend*t*t;
      const s = across/width;
      if (Math.abs(s)>1) continue;
      const groove = Math.sin(across*2.35+phase);
      const pressure = 1-s*s-t**4+.13*groove;
      if (pressure<.03) continue;
      const a = Math.min(1,pressure*5)*.88;
      const offset = (((y+j) & (size-1))*size+((x+k) & (size-1)))*4;
      const ridge = .5+.21*groove+.27*s;
      pixels[offset] += (value*255-pixels[offset])*a;
      pixels[offset+1] += (hue*255-pixels[offset+1])*a;
      pixels[offset+2] += (ridge*255-pixels[offset+2])*a;
      pixels[offset+3] += (pressure*220-pixels[offset+3])*a;
    }
  }
  const plate = new THREE.DataTexture(pixels,size,size);
  plate.wrapS = plate.wrapT = THREE.RepeatWrapping;
  plate.minFilter = THREE.LinearMipmapLinearFilter;
  plate.magFilter = THREE.LinearFilter;
  plate.generateMipmaps = plate.needsUpdate = true;
  return plate;
}

// Sample both colour plates in their own coordinates during a turn. In
// particular, interpolating the UVs would drag paint across the whole atlas.
// The light stays in the garden, the dabs travel with their patch of cloth.
export const oilLight = `
uniform sampler2D bristles;
uniform vec2 frequency;
uniform bool portrait;
vec4 strokes(vec2 uv) {
  vec2 p = uv*frequency;
  p.x += .048*sin(6.7*p.y+3.1*p.x);
  return texture2D(bristles,p)*2.-1.;
}
vec3 paintLight(vec3 c, vec3 n, float rim) {
  vec4 mark = strokes(paint);
  if (back.z>.001) mark = mix(mark,strokes(back.xy),back.z);
  float relief = mark.r+.49*mark.b+.17*mark.a;
  float value = dot(c,vec3(.29,.57,.14));
  float skin = smoothstep(.08,.26,c.r-c.b)*smoothstep(.42,.64,value);
  float strength = paint.x<0. ? 0. : mix(1.,.4,skin)*(portrait ? .76 : 1.);
  float light = dot(n,normalize(vec3(-.72,.74,-.17)));
  float broken = light+strength*(relief*.31+mark.g*.18);
  float skylight = smoothstep(-.57,.35,broken);
  float glint = smoothstep(.47,.95,broken)*(.47+rim*1.52);
  // Warm edges of the sunlit strokes against blue-violet half shadows.
  vec3 shade = c*vec3(.78,.78,.88)+vec3(.065,.049,.112);
  vec3 sun = c*vec3(1.13,1.055,.94)+vec3(.032,.016,.009);
  vec3 colour = mix(shade,sun,skylight);
  if(portrait) colour = mix(colour,c, .22+skin*.29);
  colour += strength*(relief*vec3(.083,.068,.043)+mark.g*vec3(.034,.009,-.043));
  colour += vec3(.34,.227,.082)*glint*(1.-value*.69);
  colour += vec3(.0,.046,.054)*max(0.,-n.y);
  return colour;
}
`;
