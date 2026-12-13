import type { Observer } from '../observers.ts';
import type { gesture } from '../observer-idles.ts';
import type { Loom } from './mesh.ts';
import { mix, smooth, TILT } from './movement.ts';
import { pathHeading, type walkingPose } from './walk.ts';
import { companion, noticeThrow, type Promenade } from './sunday.ts';
const { sin, cos, abs, sqrt, tanh } = Math;

// The walkers stop obliquely to the railing. Turn from the hips,
// leaving the feet open along the path and the eyes on the water.
export function stance(p:Observer,gaze:number) {
  const along = p.direction===1 ? 0 : -Math.PI;
  const arc = p.look===1 && p.age==='adult' ? 1.15 : .61;
  return along+arc*tanh((pathHeading(p,gaze)-along)/arc);
}

// Project a single painting across the upper body, including clothing,
// from the pond camera. Coordinates are in the original plate. Follow
// the actual hem around a skirt or an open coat so the legs can move
// independently underneath it. No joint crosses the painted face.
interface Figure {
  plate: 'stroll'|'sunlight'|'sunday-outing';
  left: number; right: number; top: number; sole: number;
  hip: number;
  neck: [number,number];
  hem: number[];
  sleeve?: [number,number,number,number]; // shoulder and wrist
}

export const figures: Figure[] = [
  {plate:'stroll', left:35,right:390,top:0,sole:872,hip:240,neck:[265,130],
    hem:[35,565,146,570,170,488,193,461,258,469,311,457,320,530,390,535]},
  {plate:'stroll', left:848,right:1260,top:8,sole:869,hip:1062,neck:[1053,164],
    hem:[848,858,982,836,1009,797,1066,795,1098,813,1260,822]},
  {plate:'sunlight', left:1268,right:1768,top:25,sole:868,hip:1510,neck:[1525,177],
    hem:[1268,746,1356,744,1401,777,1519,810,1620,785,1706,756,1768,745],sleeve:[1469,253,1453,526]},
  {plate:'sunday-outing',left:35,right:316,top:9,sole:623,hip:181,neck:[151,115],
    hem:[35,416,107,398,136,331,172,349,219,332,236,374,316,385]},
  {plate:'sunday-outing',left:317,right:567,top:8,sole:618,hip:456,neck:[470,108],
    hem:[317,301,378,298,413,323,454,353,495,345,526,318,567,302]},
  {plate:'sunlight',left:1,right:455,top:0,sole:866,hip:265,neck:[263,157],
    hem:[1,766,66,789,119,767,176,809,249,833,322,810,388,765,455,748]},
  {plate:'sunday-outing',left:937,right:1246,top:88,sole:623,hip:1072,neck:[1058,212],
    hem:[937,422,998,423,1033,377,1076,383,1123,371,1246,373],sleeve:[998,252,976,399]},
  {plate:'stroll',left:443,right:820,top:147,sole:861,hip:629,neck:[635,305],
    hem:[443,671,520,686,562,694,612,705,686,699,739,684,820,663],sleeve:[599,358,597,554]},
  {plate:'sunday-outing',left:26,right:257,top:667,sole:1229,hip:155,neck:[155,798],
    hem:[26,1037,76,1018,114,991,197,987,221,1000,257,1000],sleeve:[170,857,222,979]},
  {plate:'sunday-outing',left:290,right:599,top:648,sole:1225,hip:450,neck:[458,789],
    hem:[290,1061,344,1080,415,1063,490,1055,599,1050],sleeve:[485,837,445,968]},
  {plate:'sunlight',left:470,right:916,top:146,sole:856,hip:670,neck:[670,314],
    hem:[470,674,533,686,579,671,654,694,712,695,754,664,916,662]},
  {plate:'sunlight',left:958,right:1183,top:89,sole:859,hip:1063,neck:[1074,247],
    hem:[958,521,1032,525,1096,522,1183,512]},
];

function edge(line:number[],x:number) {
  for (let i=2;i<line.length;i+=2) {
    if (x<=line[i]) return mix(line[i-1],line[i+1],(x-line[i-2])/(line[i]-line[i-2]));
  }
  return line[line.length-1];
}

export function promenadeFigure(m:Loom,p:Observer,design:number,scale:number,time:number,still:boolean,
  walk:ReturnType<typeof walkingPose>,watch:number,crowd:Promenade,g:ReturnType<typeof gesture>) {
  const fig=figures[design], {plate,top,sole,hip,neck,sleeve}=fig;
  const unit=100/(sole-top), dir=p.direction;
  const { phase,effort,weight,drop }=walk;
  const beat=still ? 0 : time*p.habitTempo+p.id*2.39;
  const sway=still ? 0 : sin(beat*1.23);
  const breath=still ? 0 : sin(beat*2.23);
  const close=still ? 0 : companion(p,crowd.people);
  const notice=still ? 0 : noticeThrow(p,time,crowd.releases);
  const response=close*(.5+.5*sin(time*2.17))*effort;
  const hipY=p.age==='kid'?41:49;
  const neckX=(neck[0]-hip)*unit, neckY=100-(neck[1]-top)*unit;
  // The head leads the turn. Keep the collar and shoulders with it.
  const incline=.049*sway+.031*effort*sin(phase-.54)+.093*response+.09*g.lean-.086*notice+.094*watch;
  const lean=.018*effort*sin(phase*2-.45)+.067*g.lean+.026*notice+.014*sway+.025*watch;
  const swivel=.106*effort*cos(phase-.32)-watch*.47-.13*notice+.081*g.look;
  const lag=effort*cos(phase-.83);
  const bounce=.27*breath+.55*g.stretch;
  const armMotion=-.121*lag-.033*sway+.078*g.adjust;
  const point=design===6 || design===10;
  const blue=design===10;
  const joint=blue ? 746 : 1110;
  const socket=blue ? 332 : 219;
  const reach=blue ? 907 : 1231;
  const look=still ? 0 : smooth((sin(.84*beat)-.19)/.7);
  const raise=Math.max(look,notice,g.point);
  const sweep=1.94*(1-raise)+.12*lag+.055*sway;
  const size=plate==='sunday-outing' ? 1254 : 1774;
  m.use(plate,size,size===1254 ? size : 887);
  m.place(p.x,p.y,scale,0);
  // Depth varies around the hips and ribs. Both the front and back
  // of the skirt swing with the passing knees, trailing the step.
  function vertex(u:number,v:number,pointing=false) {
    let x=(u-hip)*unit, y=100-(v-top)*unit;
    const rib=smooth((y-hipY)/26);
    const head=pointing ? 0 : smooth((y-neckY+4)/6);
    const hem=smooth((hipY+4-y)/35);
    // The taffeta train sits behind the forward knee. Let it gather
    // around the boots as the last step slows to a stop.
    if(design===5) {
      const train=hem*smooth(-x/26);
      x+=train*(6.8-4.7*effort+1.57*lag);
      y+=train*(.9*lag+1.7*effort);
      if(u<44) x+=smooth((44-u)/44)*Math.abs(v-646)*.024;
    }
    const radius=11+10*hem;
    let z=8.7+sqrt(Math.max(0,radius*radius-x*x))*.49;
    if (pointing) {
      // The distant sleeve swings behind the chest. Its angle follows
      // the child's interest, so the finger comes down between throws.
      const dx=(u-joint)*unit, dy=(v-socket)*unit;
      x+=dx*(cos(sweep)-1)-dy*sin(sweep);
      y-=dy*(cos(sweep)-1)+dx*sin(sweep);
      z-=smooth((u-joint+18)/44)*7;
    }
    if (sleeve) {
      // The visible hand and its prop share the shoulder pivot. For a
      // pointing arm the weight runs along the arm, away from the head.
      const [ax,ay,bx,by]=sleeve, dx=bx-ax, dy=by-ay;
      const along=((u-ax)*dx+(v-ay)*dy)/(dx*dx+dy*dy);
      const side=abs((u-ax)*dy-(v-ay)*dx)*unit/Math.hypot(dx,dy);
      const a=armMotion*smooth(along/.68)*smooth((17-side)/11);
      x+=unit*((u-ax)*(cos(a)-1)-(v-ay)*sin(a));
      y-=unit*((v-ay)*(cos(a)-1)+(u-ax)*sin(a));
    }
    const nod=head*(incline+(point ? (1-raise)*.14-.035 : 0));
    const dx=x-neckX, dy=y-neckY;
    x+=dx*(cos(nod)-1)+dy*sin(nod);
    y+=dy*(cos(nod)-1)-dx*sin(nod);
    const turn=swivel*(.36+.64*rib)+head*(.105*g.look-.11*notice);
    const x0=x*cos(turn)-(z-9)*sin(turn);
    const depth=9+(z-9)*cos(turn)+x*sin(turn);
    const tilt=lean*rib;
    const bend=hem*(.82*lag+.34*sway-.6*effort);
    const px=x0*cos(tilt)+(y-hipY)*sin(tilt)+bend;
    const py=hipY+(y-hipY)*cos(tilt)-x0*sin(tilt)-drop+rib*bounce+
      hem*(.82*effort*cos(2*phase-.91)+.58*lag*x/16);
    m.point(dir*px+weight*.39,py+TILT*depth,depth,u,v);
  }
  m.surface(46,40,(t,s)=>{
    const u=mix(fig.left,point ? joint : fig.right,s);
    vertex(u,mix(top,edge(fig.hem,u),t));
  });
  if(point) {
    // Keep the front of the skirt below the armhole, even while the
    // extended sleeve moves separately from the bodice.
    m.surface(22,12,(t,s)=>{
      const u=mix(joint-1,blue ? 842 : 1142,s);
      vertex(u,mix(blue ? 364 : 253,edge(fig.hem,u),t));
    });
    m.surface(12,20,(t,s)=>{
      const u=mix(joint-10,reach,s);
      const middle=socket-(u-joint)*(blue ? .665 : .72);
      vertex(u,middle+(t-.5)*(blue ? 68 : 70),true);
    });
  }
}
