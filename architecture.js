import * as THREE from './vendor/three.module.js';

const colors = {
  wood: 0x865c3c, aged: 0x634735, chestnut: 0x996946, paleWood: 0xb58d60,
  charcoal: 0x443d34, plaster: 0xe7d6ae, paper: 0xf5e8c4, lowerWall: 0xbcb09a,
  stone: 0xa8a18b, lightStone: 0xc4b99d, shade: 0x756c58,
  roof: 0x44565b, ridge: 0x607071, roofEdge: 0x34464b,
  blueRoof: 0x515d69, blueRidge: 0x738087, darkRoof: 0x414b4d,
  straw: 0xb49358, strawEdge: 0x866d47, strawLight: 0xc5aa71,
  ochre: 0xc59857, sage: 0x687d64, moss: 0x506657, madder: 0x9d5448,
  jar: 0x795746, jarRim: 0x564333, brass: 0xc7ab6e, sack: 0xb49a70
};
const materials = new Map();
const cube = new THREE.BoxGeometry(1, 1, 1);
const up = new THREE.Vector3(0, 1, 0);
const cylinders = new Map();

function material(color) {
  if (!materials.has(color)) {
    materials.set(color, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  }
  return materials.get(color);
}


function add(group, geo, color, x=0, y=0, z=0) {
  const part = new THREE.Mesh(geo, material(color));
  part.position.set(x,y,z);
  group.add(part);
  return part;
}
function box(g, x,y,z, w,h,d, color) {
  const mesh = add(g,cube,color,x,y,z);
  mesh.scale.set(w,h,d);
  return mesh;
}
function turn(g,x,y,z,top,bottom,height,color,segments=8) {
  const ratio=top/bottom;
  const key=segments+':'+ratio.toFixed(2);
  if (!cylinders.has(key)) cylinders.set(key,new THREE.CylinderGeometry(ratio,1,1,segments));
  const mesh=add(g,cylinders.get(key),color,x,y,z);
  mesh.scale.set(bottom,height,bottom);
  return mesh;
}
function strut(g, a, b, width, color) {
  const dir=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  const beam=box(g,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,dir.length(),width,color);
  beam.quaternion.setFromUnitVectors(up, dir.normalize());
  return beam;
}
function surface(g, nx, ny, point, color) {
  const verts=[], uv=[], ids=[];
  for(let row=0;row<=ny;row++) for(let col=0;col<=nx;col++) {
    verts.push(...point(col/nx,row/ny));
    uv.push(col/nx,row/ny);
    if(row<ny && col<nx) {
      const a=row*(nx+1)+col, b=a+nx+1;
      ids.push(a,b,a+1,b,b+1,a+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(ids);
  geometry.computeVertexNormals();
  return add(g,geometry,color);
}

function roof(g,w,d,h,e,type){
  const hw=w/2+.35, hd=d/2+.38;
  const ridge=Math.max(w*.15,hw-hd*.80);
  const rise=Math.min(2.15,Math.max(.83,hd*.62));
  const isStraw=type==='cottage';
  const tone=isStraw?colors.straw:type==='market'?colors.blueRoof:type==='rival'?colors.darkRoof:colors.roof;
  const rib=isStraw?colors.strawLight:type==='market'?colors.blueRidge:colors.ridge;
  const rim=isStraw?colors.strawEdge:colors.roofEdge;

  // Each hip shares its sloping seam with the long tile field. Layers toward
  // the eaves bend out, then sweep back up at the corners.
  function level(t,edge){
    return h+rise*(.12*t+.88*t*t) + (1-t)*Math.pow(Math.abs(edge),3.4)*e
      + t*t*Math.pow(Math.abs(edge),4)*e*.62;
  }
  function front(side,u,t){
    const across=u*2-1;
    return [across*THREE.MathUtils.lerp(hw,ridge,t),level(t,across),side*hd*(1-t)];
  }
  function hip(side,u,t){
    const across=u*2-1;
    return [side*THREE.MathUtils.lerp(hw,ridge,t),
      level(t,1) - (1-t)*(1-Math.abs(across))*e*.35,
      across*hd*(1-t)];
  }
  // Long narrow rows read as repeated fired tiles even at the highest zoom.
  const count=Math.max(12,Math.round(w*2.9));
  const lineWidth=isStraw?.027:.049;
  for(const side of [-1,1]) {
    const point=(u,t)=>front(side,u,t);
    const sidePoint=(u,t)=>hip(side,u,t);
    surface(g,12,5,point,tone);
    surface(g,6,5,sidePoint,tone);
    // Fascia below all four sheet edges; tile caps cast a crisp eave shadow.
    for(const [face,length] of [[point,12],[sidePoint,6]]) {
      surface(g,length,1,(u,t)=>{
        const p=face(u,0);
        return [p[0],p[1]-.14*(1-t),p[2]];
      },rim);
    }
    for(let i=1;i<count;i++){
      if (isStraw && i%3!==0)continue;
      surface(g,1,5,(u,t)=>{
        const p=point((i+(u-.5)*lineWidth*count/(2*hw))/count,t);
        return [p[0],p[1]+.021,p[2]];
      },rib);
    }
    for(let i=1;i<Math.ceil(d*2);i+=isStraw?2:1){
      surface(g,1,4,(u,t)=>{
        const p=sidePoint((i+(u-.5)*.13)/Math.ceil(d*2),t);
        return [p[0],p[1]+.020,p[2]];
      },rib);
    }
    for(const end of [0,1]) {
      for(let j=0;j<5;j++){
        const a=point(end,j/5), b=point(end,(j+1)/5);
        a[1]+=.055;b[1]+=.055;
        strut(g,a,b,isStraw?.105:.135,rib);
      }
    }
  }
  // Paired upturned caps shape the ridge silhouette against the hills.
  for(let i=0;i<8;i++){
    const ridgeEnd=u=>{const f=u*2-1;return [f*ridge,level(1,f)+.075,0];};
    strut(g,ridgeEnd(i/8),ridgeEnd((i+1)/8),isStraw?.18:.195,rib);
  }
}

function lattice(g,x,y,z,w,h,side=0) {
  const frame=new THREE.Group();
  frame.position.set(x,y,z);frame.rotation.y=side;g.add(frame);
  box(frame,0,0,0,w,h,.070,colors.aged);
  box(frame,0,0,.045,w-.09,h-.1,.02,colors.paper);
  const cols=Math.max(2,Math.round(w/.28));
  for(let i=1;i<cols;i++)box(frame,w*(i/cols-.5),0,.066,.032,h-.08,.028,colors.chestnut);
  for (const fy of [-.30,-.08,.18,.33])box(frame,0,h*fy,.07,w-.06,.025,.028,colors.chestnut);
}

function jar(g,x,z,s){
  turn(g,x,.22*s,z,.28*s,.18*s,.40*s,colors.jar);
  turn(g,x,.47*s,z,.20*s,.28*s,.10*s,colors.jar);
  turn(g,x,.56*s,z,.22*s,.20*s,.09*s,colors.jarRim);
  turn(g,x,.62*s,z,.15*s,.23*s,.045*s,colors.aged);
}
function market(g,w,d,wall,front,tone){
  const cw=w*.79;
  const out=d/2+.38;
  const gap=Math.max(.35,out-front);
  const awning=(u,v)=>[(u-.5)*cw,wall*.82-.28*v-.075*Math.sin(Math.PI*v),front+v*gap];
  for(let i=0;i<7;i++){
    const shade=i%2===0?tone:colors.plaster;
    surface(g,1,4,(u,v)=>awning((i+u)/7,v),shade);
    box(g,(i+.5)*cw/7-cw/2,wall*.82-.35,out,cw/7,.145,.04,shade);
  }
  for(const s of [-1,1])box(g,s*cw*.485,wall*.40,out-.03,.075,wall*.80,.075,colors.paleWood);
  const table=box(g,0,.60,out-.32,cw*.93,.17,.55,colors.paleWood);
  for(const s of [-1,1])box(g,s*cw*.40,.30,table.position.z,.11,.60,.24,colors.aged);
  for(let j=0;j<4;j++) {
    const x=(j-1.5)*cw*.19;
    const goods=[colors.paper,colors.ochre,colors.sage,colors.madder][j];
    for(let k=0;k<(j%2?2:3);k++)box(g,x+.03*k,.715+k*.067,out-.32,cw*.13,.061,.34,goods);
  }
}
function workshop(g,w,d,front){
  const reach=d/2+.18;
  const rx=-w*.20, rw=Math.min(2.25,w*.46);
  for(const s of [-1,1]) {
    box(g,rx+s*rw*.50,.665,reach,.067,1.33,.075,colors.paleWood);
    strut(g,[rx+s*rw*.50,.15,reach-.25],[rx+s*rw*.50,1.1,reach],.046,colors.aged);
  }
  box(g,rx,1.28,reach,rw+.14,.074,.09,colors.wood);
  for(const j of [-1,0,1]){
    const sheet=box(g,rx+j*rw*.305,.91,reach+.012,rw*.253,.66,.026,colors.paper);
    sheet.rotation.x=-.10;
  }
  const vatx=w*.30;
  box(g,vatx,.285,reach-.14,Math.min(1.1,w*.21),.57,.74,colors.aged);
  box(g,vatx,.58,reach-.14,Math.min(1,w*.19),.025,.61,colors.sage);
  strut(g,[vatx-.22,.60,reach-.11],[vatx+.19,1.20,reach-.11],.045,colors.paleWood);
  jar(g,w*.405,front+.15,.77);
}

// 베 짜는 집: 정면에 베틀(나무 틀 + 날실 판 + 무명 한 폭), 곁에 실 꾸러미.
function weaver(g,w,d,front){
  const reach=d/2+.34;
  const rx=-w*.14, rw=Math.min(2.0,w*.40);
  for(const s of [-1,1]) {
    box(g,rx+s*rw*.5,.78,reach,.09,1.56,.09,colors.paleWood);
    strut(g,[rx+s*rw*.5,.15,reach+.5],[rx+s*rw*.5,1.0,reach+.02],.055,colors.aged);
  }
  box(g,rx,1.54,reach,rw+.12,.09,.10,colors.wood);
  box(g,rx,.72,reach,rw+.12,.07,.09,colors.wood);
  // 날실 판: 세로 실이 촘촘히 선 얇은 널.
  box(g,rx,1.13,reach+.02,rw*.88,.78,.02,colors.paper);
  for(let i=1;i<9;i++)box(g,rx-rw*.44+i*rw*.88/9,1.13,reach+.04,.012,.76,.012,colors.stone);
  // 짜 내려오는 무명 한 폭과 의자.
  box(g,rx,.45,reach+.1,rw*.72,.5,.03,colors.plaster).rotation.x=-.18;
  box(g,rx,.30,reach+.62,.50,.07,.32,colors.paleWood);
  for(const s of [-1,1])box(g,rx+s*.18,.14,reach+.62,.06,.28,.06,colors.aged);
  const sx=w*.31;
  for(let i=0;i<3;i++)turn(g,sx+i*.22,.17,front+.35,.13,.17,.30,[colors.madder,colors.ochre,colors.sage][i],8);
  box(g,sx+.1,.36,front+.35,.74,.06,.30,colors.wood);
}
// 술도가: 정면에 독을 줄지어 놓고 짚 덮개를 얹은 독 하나.
function brewery(g,w,d,front){
  const reach=d/2+.12;
  const row=Math.min(4,Math.max(3,Math.round(w/1.6)));
  for(let i=0;i<row;i++){
    const x=(i-(row-1)/2)*Math.min(1.35,w*.24);
    jar(g,x,reach+(i%2?.45:.15),i%2?.98:1.18);
  }
  turn(g,w*.38,.5,reach+.28,.46,.62,.56,colors.straw,8);
  turn(g,w*.38,.82,reach+.28,.10,.50,.34,colors.strawLight,8);
  box(g,-w*.38,.22,reach+.2,.9,.44,.7,colors.aged);
  box(g,-w*.38,.46,reach+.2,.8,.04,.6,colors.sack);
}

// 최 가문 술도가: 술도가의 독 줄에 더해 술 깃발(청색 천)과 장작 더미, 옆 굴뚝을 둔다.
function tavern(g,w,d,front){
  brewery(g,w,d,front);
  const reach=d/2+.12;
  box(g,-w*.46,1.2,reach+.7,.07,2.4,.07,colors.aged);
  box(g,-w*.46+.34,2.12,reach+.7,.62,.78,.03,colors.blueRoof);
  box(g,-w*.46+.34,2.12,reach+.72,.46,.08,.03,colors.paper);
  for(let i=0;i<3;i++)turn(g,w*.12+i*.3,.14,reach+.95,.12,.14,.58,colors.wood,6).rotation.z=Math.PI/2;
  box(g,w*.12+.3,.3,reach+.95,.9,.1,.34,colors.aged);
  box(g,w*.5-.2,1.9,-d*.18,.46,1.7,.46,colors.stone);
  box(g,w*.5-.2,2.82,-d*.18,.58,.14,.58,colors.shade);
}

// 한성 관아: 앞마당을 두른 담장(앞·옆·뒤), 가운데 솟을대문(현판·두 짝 문·돌계단), 문에서 대청으로 난 박석길과 월대.
// 대청은 팔작지붕 본채가 맡는다. 상자만 쓰고 한옥 소재(plaster·roof·aged·chestnut·stone)를 그대로 쓴다.
function office(g,w,d){
  const gateZ=d/2+1.25,wallH=.95,half=w/2+.3,backZ=-d/2-.55;
  const run=gateZ-backZ;
  for(const side of [-1,1]){
    box(g,side*(half+.78)/2,wallH/2+.1,gateZ,half-.78,wallH,.22,colors.plaster);
    box(g,side*(half+.78)/2,wallH+.17,gateZ,half-.7,.14,.32,colors.roof);
    box(g,side*half,wallH/2+.1,gateZ-run/2,.22,wallH,run,colors.plaster);
    box(g,side*half,wallH+.17,gateZ-run/2,.32,.14,run+.1,colors.roof);
    box(g,side*.78,.85,gateZ,.2,1.7,.2,colors.chestnut);
    box(g,side*.78,.12,gateZ,.34,.24,.34,colors.lightStone);
  }
  box(g,0,wallH/2+.1,backZ,half*2,wallH,.22,colors.plaster);
  box(g,0,wallH+.17,backZ,half*2+.1,.14,.32,colors.roof);
  // 솟을대문: 가운데가 솟은 문간. 현판, 두 짝 문(놋 고리), 돌계단.
  box(g,0,.1,gateZ,1.56,.2,.7,colors.stone);
  box(g,0,.04,gateZ+.62,1.3,.08,.5,colors.lightStone);
  for(const s of [-1,1]){
    box(g,s*.37,1.12,gateZ,.72,1.6,.12,colors.aged);
    box(g,s*.12,1.0,gateZ+.07,.07,.07,.05,colors.brass);
  }
  box(g,0,1.9,gateZ,2.0,.2,.8,colors.aged);
  box(g,0,2.08,gateZ+.42,.9,.26,.05,colors.paleWood);
  box(g,0,2.2,gateZ,2.3,.16,1.05,colors.roof);
  box(g,0,2.38,gateZ,1.3,.2,.5,colors.ridge);
  // 문에서 대청 앞까지 박석길과, 대청 앞 월대(낮은 돌 단).
  box(g,0,.03,(gateZ+d/2)/2,1.1,.06,gateZ-d/2,colors.lightStone);
  box(g,0,.09,d/2+.5,w*.7,.18,.9,colors.stone);
}

export function makeHanok({width=6,depth=4,type='home',rotation=0}={}) {
  const w=width,d=depth;
  const g=new THREE.Group();
  g.rotation.y=rotation;
  const commercial=type==='market'||type==='rival';
  const solidDepth=d*.73;
  const back=-d*.42, front=back+solidDepth;
  const plinth=.23, h=Math.max(1.43,Math.min(2.28,1.43+d*.105));
  box(g,0,plinth*.50,0,w+.1,plinth,d+.12,colors.stone);
  box(g,0,plinth+.05,front+(d/2-front)/2,w,.10,d/2-front,colors.paleWood);
  box(g,0,plinth+h*.50,back+solidDepth/2,w-.14,h,solidDepth,colors.plaster);
  // Stone skirt and eave rails run all the way round the house to support free camera rotation.
  box(g,0,plinth+.14,back+solidDepth/2,w-.09,.28,solidDepth+.04,colors.lowerWall);
  box(g,0,plinth+h-.07,back+solidDepth/2,w+.08,.20,solidDepth+.14,colors.aged);
  const bays=Math.max(2,Math.round(w/1.9));
  const gap=w/bays;
  for(let i=0;i<=bays;i++){
    const x=-w/2+i*gap;
    for(const z of [front,back]){
      box(g,x,plinth+h*.50,z,.13,h,.14,colors.chestnut);
      box(g,x,plinth+.06,z,.21,.12,.21,colors.lightStone);
    }
  }
  for(let i=0;i<bays;i++){
    const x=-w/2+(i+.5)*gap;
    const door=i===Math.floor((bays-1)/2);
    lattice(g,x,plinth+(door?.49:.60)*h,front+.035,gap*(door?.77:.70),h*(door?.91:.55));
    if (door)box(g,x+gap*.22,plinth+.42*h,front+.129,.07,.085,.052,colors.brass);
    if(i%2===0)lattice(g,x,plinth+h*.57,back-.035,Math.min(1.27,gap*.62),h*.43,Math.PI);
  }
  for(const side of [-1,1]){
    lattice(g,side*(w/2-.033),plinth+h*.59,back+solidDepth*.58,solidDepth*.43,h*.52,side*Math.PI/2);
    box(g,side*(w/2-.02),plinth+h*.48,back+solidDepth*.15,.12,h,.105,colors.wood);
  }
  box(g,0,plinth+h+.06,0,w+.23,.21,d+.18,colors.aged);
  roof(g,w,d,plinth+h+.155,Math.min(.35,d*.068),type);
  if(commercial){
    market(g,w,d,h+plinth,front,type==='market'?colors.madder:colors.sage);
  }else if(type==='workshop'){
    workshop(g,w,d,front);
  }else if(type==='weaver'){
    weaver(g,w,d,front);
  }else if(type==='brewery'){
    brewery(g,w,d,front);
  }else if(type==='office'){
    office(g,w,d);
  }else if(type==='tavern'){
    tavern(g,w,d,front);
  }else{
    const step=Math.min(w*.35,1.8);
    box(g,0,.08,d/2+.24,step,.15,.37,colors.lightStone);
    jar(g,w*.36,d/2-.20,.92);
    if(w>5)jar(g,w*.25,d/2-.16,.69);
  }
  return g;
}
