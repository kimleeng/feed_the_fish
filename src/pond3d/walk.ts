import { watchPathY, type Observer } from '../observers.ts';
import { visitorStep } from '../visitor-gait.ts';
import type { Vec } from './mesh.ts';
import { clamp, mix, smooth, TAU, TILT } from './movement.ts';
const { sin, cos, sqrt, hypot } = Math;

// Follow the bend in the path with the body. The last few paces turn
// toward the water. Going back out, turn through profile as the feet gather.
export function pathHeading(p: Observer, gaze: number) {
  if (!p.stop || p.state === 'walking' || p.state === 'watching') return gaze;
  const d = Math.abs(p.x-p.stop.x);
  const grade = (watchPathY(p.x+5,p.lane,p.stop) - watchPathY(p.x-5,p.lane,p.stop))/10;
  const path = (p.direction === 1 ? 0 : -Math.PI) + Math.atan(grade/TILT);
  const yaw = clamp(path, -Math.PI-.46, .46);
  return mix(gaze,yaw,smooth(d/36)*smooth((80-d)/15));
}

// Height is normalised to 100. X points along the path, Y up, Z to the
// walker's right. Solve the feet in ground space before posing the pelvis.
export function walkingPose(p: Observer, heading: number, height: number, shift: number, watching = 0, strideScale = 1) {
  const gait = visitorStep(p,height,strideScale);
  const start = smooth(p.velocity/(p.speed*.85));
  const { cycle } = gait, stride = gait.stride*start, effort = gait.effort*start;
  const phase = cycle*TAU;
  const child = p.age === 'kid', elderly = !child && p.look === 2;
  const length = child ? 36.5 : 44.9;
  const ankleHeight = child ? 5.2 : 4.8;
  const base = length + ankleHeight - .22;
  const transfer = sin(phase-.24)*effort;
  const weight = shift + (child ? 1.35 : 1.03)*transfer;
  const pelvis = -.138*stride;
  const counter = .112*cos(phase-.32)*effort;
  const stance = child ? 4.95 : 4.7;
  const heightChange = (.5+.5*cos(2*phase-.54))*effort;
  let hipHeight = base - heightChange*(child ? 1.63 : 1.22);

  function plant(sign: number) {
    const t = (cycle + (sign < 0 ? .5 : 0)) % 1;
    const foot = sign > 0 ? gait.near : gait.far;
    // Rotate about the heel at impact, the ball at push-off. The toe
    // clears the path as the knee comes through, then the heel reaches out.
    const toe = smooth((t-.415)/.23)*(1-smooth((t-.645)/.21));
    const heel = 1-smooth(t/.095)+smooth((t-.835)/.125);
    const pitch = (toe*(elderly ? .31 : .44)-heel*.145)*effort;
    const lift = smooth((t-.58)/.115)*(1-smooth((t-.695)/.305))*effort*(child ? 3.35 : elderly ? 1.44 : 2.45);
    const pivot = pitch > 0 ? 8.95 : -3.1;
    // The path is defined on the screen. Undo the camera and torso turn
    // to put the supporting shoe at the same paving stone on every frame.
    const dx = p.direction*foot.dx*start, dz = foot.dy*start/TILT;
    const forward = dx*cos(heading)+dz*sin(heading);
    const lateral = dz*cos(heading)-dx*sin(heading);
    // At a tight turn take a shorter step and keep each foot on its
    // own side of the centre line, even on the steep path by the bench.
    // At the rail settle with one shoe forward, keeping the other leg
    // free to push off when the walk resumes.
    const x = clamp(forward,-14,14)+sign*3.1*watching*(1-effort);
    const z = clamp(lateral,-1.65,1.65);
    const side = sign*stance;
    const ankle: Vec = [x+pivot*(1-cos(pitch))+ankleHeight*sin(pitch),
      lift+pivot*sin(pitch)+ankleHeight*cos(pitch),side+z];
    const hipX = -side*sin(pelvis), hipZ = weight+side*cos(pelvis);
    const roll = sign*transfer*.33;
    const across = (ankle[0]-hipX)**2 + (ankle[2]-hipZ)**2;
    const limit = ankle[1] + sqrt(Math.max(0,(length-.12)**2 - across)) - roll;
    // A soft reach limit prevents the knee snapping straight on a slope.
    hipHeight = (hipHeight + limit - hypot(hipHeight-limit,.21))*.5;
    return { sign, pitch, lift, ankle, hipX, hipZ, roll };
  }
  const plants = [plant(-1),plant(1)];
  const legs = plants.map(foot=>{
    const { ankle, hipX, hipZ, roll } = foot;
    const hip: Vec = [hipX, hipHeight+roll, hipZ];
    const dx = ankle[0]-hip[0], dy = ankle[1]-hip[1], dz = ankle[2]-hip[2];
    const d = hypot(dx,dy,dz);
    // Intersect two spheres and choose the point nearest a forward pole.
    // The knee follows the ankle even during a sideways step to the rail.
    const thigh = length*.505, shin = length-thigh;
    const along = (thigh**2 - shin**2 + d*d)/(2*d);
    const flex = sqrt(Math.max(0,thigh**2-along**2));
    const project = dx/(d*d);
    const nx = 1-project*dx, ny = -project*dy, nz = -project*dz;
    const bend = flex/hypot(nx,ny,nz);
    const knee: Vec = [hipX+dx*along/d+nx*bend,hip[1]+dy*along/d+ny*bend,hipZ+dz*along/d+nz*bend];
    return { ...foot, hip, knee };
  });
  return { legs, length, ankleHeight, phase, stride, effort, hipHeight, weight,
    transfer, pelvis, counter, drop: base-hipHeight };
}

// Points in the sole's frame share the ankle pivot with the lower leg.
export function shoePoint(ankle: Vec, pitch: number, x: number, y: number, z: number): Vec {
  return [ankle[0]+x*cos(pitch)+y*sin(pitch),ankle[1]+y*cos(pitch)-x*sin(pitch),ankle[2]+z];
}
