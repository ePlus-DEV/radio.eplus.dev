/**
 * Original low-poly 3D road snowplow, orthographically projected into Canvas.
 * Coordinates: +x forward, +y towards the visible side, +z upwards.
 */
export const PLOW_MODEL_WIDTH = 76;
export const PLOW_MODEL_HEIGHT = 48;
export const PLOW_MODEL_FRAMES = 8;
const view = [.321, .883, .342];
const light = [-.28, .48, .83];
const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const sub = (a, b) => a.map((n, i) => n - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = v => { const d = Math.hypot(...v) || 1; return v.map(n => n / d); };
const eye = unit(view);
const right = unit([view[1], -view[0], 0]);
const up = unit(cross(right, eye));
const project = p => [dot(p, right) - 5, -dot(p, up) - 4];
const paint = (rgb, normal) => {
  const intensity = .59 + .41 * Math.max(0, dot(normal, light));
  return 'rgb(' + rgb.map(n => Math.min(255, Math.round(n * intensity))).join(',') + ')';
};

export function projectSnowPlow(frame = 0) {
  const faces = [];
  function face(points, color) {
    const n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    if (dot(n, eye) <= .001) return;
    faces.push({
      points: points.map(project),
      depth: points.reduce((s,p) => s + dot(p,eye),0) / points.length,
      color: paint(color,n),
    });
  }
  const orange = [244,145,27], yellow = [255,190,57], amber = [255,214,96];
  const steel = [145,163,181], dark = [48,59,69], black = [32,39,47];
  const glass = [91,143,169], glassFront = [52,89,111], pale = [207,222,229];
  function prism(x0,x1,y0,y1,z0,z1, tx0=x0,tx1=x1,ty0=y0,ty1=y1, color=orange) {
    const p = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],
      [tx0,ty0,z1],[tx1,ty0,z1],[tx1,ty1,z1],[tx0,ty1,z1]];
    for(const indices of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]]) {
      face(indices.map(i => p[i]),color);
    }
  }
  const box=(x0,x1,y0,y1,z0,z1,color)=>prism(x0,x1,y0,y1,z0,z1,x0,x1,y0,y1,color);
  function wheel(x, y, side) {
    const z=6.4, radius=6.4, segments=16, angle=frame*2*Math.PI/PLOW_MODEL_FRAMES;
    const ring=(r,yy)=>Array.from({length:segments},(_,i)=>{
      const a=i*2*Math.PI/segments+angle;
      return [x+r*Math.cos(a),yy,z+r*Math.sin(a)];
    });
    const inner=ring(radius,y-side*3.6), outer=ring(radius,y);
    for(let i=0;i<segments;i++){
      const j=(i+1)%segments;
      const quad=[inner[i],outer[i],outer[j],inner[j]];
      face(side>0?quad:quad.reverse(),i%2 ? black : [41,48,57]);
    }
    const disk = (r, yy, color) => {
      const pts=ring(r,yy); face(side>0?pts.reverse():pts,color);
    };
    disk(radius,y,black);
    disk(3.8,y+side*.07,steel);
    disk(2.6,y+side*.14,dark);
    for(let i=0;i<5;i++){
      const a=angle+i*Math.PI*2/5;
      const point=(r,b)=>[x+r*Math.cos(b),y+side*.22,z+r*Math.sin(b)];
      const pts=[point(1.25,a-.24),point(3.35,a-.16),point(3.35,a+.16),point(1.25,a+.24)];
      face(side>0?pts.reverse():pts,pale);
    }
    disk(1.15,y+side*.28,steel);
  }
  // Axles, suspension, near/far wheels.
  box(-58,-10,-6.4,6.4,5.8,9.2,dark);
  for(const x of [-49,-18]){
    box(x-1.2,x+1.2,-10,10,5.2,7.6,steel);
    wheel(x,-11,-1); wheel(x,11,1);
  }
  box(-60,-8,-8.2,8.2,9.2,12.1,dark);
  box(-30,-11,-11,11,8.8,10.5,steel);
  box(-10,-7,-9,9,8,11,steel);
  // Tapered grit hopper, contrasting top, side ribs.
  prism(-58,-33,-8.8,8.8,12,23.5,-59,-32,-10,10,orange);
  box(-59,-32,-10.3,10.3,22.8,24.2,yellow);
  prism(-57,-34,-8.8,8.8,24.2,26,-55,-36,-7.8,7.8,dark);
  box(-58,-56,-10.55,10.55,13,22.6,yellow);
  box(-36,-34,-10.55,10.55,13,22.6,yellow);
  // Cab, hood and grille.
  box(-32,-12,-8.6,8.6,11.5,20,orange);
  prism(-14,-8,-8.4,8.4,11.5,17.5,-14,-9,-8,8,yellow);
  box(-8,-7.6,-5,5,11.7,15.7,dark);
  for(const y of [-7,7]) box(-8,-7.2,y-1.2,y+1.2,15.3,17,amber);
  prism(-30.8,-12.8,-8.5,8.5,20,30.7,-30.2,-17.4,-8.2,8.2,glass);
  face([[-12.65,-7.3,20.4],[-12.65,7.3,20.4],[-17.15,7.1,30],[-17.15,-7.1,30]],glassFront);
  box(-31.5,-29.8,-8.9,8.9,20,30.8,orange);
  box(-24.2,-23.1,-8.75,8.75,20,30.6,orange);
  box(-31.8,-16.4,-9.1,9.1,30.7,32.1,yellow);
  box(-31.5,-12.6,-8.9,8.9,19.6,20.7,yellow);
  box(-14,-11.6,8.5,10.8,24.1,25.8,dark);
  box(-14,-11.6,-10.8,-8.5,24.1,25.8,dark);
  box(-26,-20,-3.4,3.4,32.1,33,dark);
  box(-25.7,-20.3,-3,3,33,35,frame%4<2?amber:orange);
  // Hydraulic mount and curved angled moldboard.
  box(-10,-4,-4.7,4.7,3.8,6.5,dark);
  box(-9,-4,-2.6,2.6,6.5,8.2,steel);
  const ys=[-13,-6.5,0,6.5,13];
  const blade=(y,z)=>[-.13*(y+13)+(z<=6?-(z-1)*.4:-2-(z-6)*.3667),y,z];
  for(let i=0;i<ys.length-1;i++){
    const l=ys[i], h=ys[i+1];
    for(const [low,high,color] of [[1,3,pale],[3,7,orange],[7,12,yellow]]){
      face([blade(l,low),blade(h,low),blade(h,high),blade(l,high)],color);
    }
    const a=blade(l,12), b=blade(h,12);
    face([a,b,[b[0]-.85,b[1],b[2]+.5],[a[0]-.85,a[1],a[2]+.5]],steel);
  }
  face([[-3.38,13,1],[-7.58,13,12],[-8.6,13,12],[-4.4,13,1]],orange);
  faces.sort((a,b)=>a.depth-b.depth);
  return faces;
}
