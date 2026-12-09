import * as T from './vendor/three.module.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {village,bakeGeometry,buildingModel} from './landscape.js';
import {plotAppearance} from './road-map.js';
import {places,yangjuPlot} from './world.mjs';
import {buildingTypes} from './data/buildings.mjs';
import {makePerson,simpleGeometry,sharedMaterial} from './characters.js';
import {createSceneExtras} from './scene-extras.js';
import {createInterior,frameOf} from './interior.js';
import {walkerAt,walkerList} from './walkers.mjs';
import {neighbors} from './data/neighbors.mjs';
import {items} from './data/items.mjs';

const labelStyles = {
  position:'absolute',whiteSpace:'nowrap',display:'block',margin:'0',padding:'3px 6px',
  border:'1px solid #b5a582',borderRadius:'3px',background:'#fff7dfed',color:'#353b31',
  font:'700 11px/1.25 "Nanum Myeongjo","Noto Serif KR",Georgia,serif',pointerEvents:'auto',
  boxShadow:'0 2px 5px #33291235',cursor:'pointer',transform:'translate(-50%,-100%)',
  touchAction:'manipulation',letterSpacing:'.01em'
};
const clamp=T.MathUtils.clamp;
const elevation=.65;

// hiddenPlaces: 핵심 모드(C-1)에서 숨기는 장소 id. 표찰을 그리지 않고 누름도 건물 판정에서 뺀다(3D 건물은 그대로).
export function createScene(container,{onPick,onPan,hiddenPlaces=[]}={}) {
  const hidden=new Set(hiddenPlaces);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.localClippingEnabled=true;
  // 화질 단계: 휴대폰류는 low(해상도·그림자 낮춤). ?quality=low|high로 강제.
  const forced=new URLSearchParams(location.search).get('quality');
  const phone=matchMedia('(pointer: coarse)').matches||Math.min(innerWidth,innerHeight)<600;
  const quality=forced==='low'||forced==='high'?forced:phone?'low':'high';
  const low=quality==='low';
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=low?T.PCFShadowMap:T.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.6));
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','한성과 양주를 잇는 3D 거리. 인물을 선택하고 건물을 눌러 살펴볼 수 있습니다.');
  Object.assign(canvas.style,{display:'block',width:'100%',height:'100%',touchAction:'none',cursor:'grab'});
  container.appendChild(canvas);
  const scene=new T.Scene();
  scene.fog=new T.FogExp2('#e4dac3',.0072);
  scene.background=new T.Color('#eadfc9');
  const camera=new T.OrthographicCamera(-25,25,18,-18,.1,250);
  const fill=new T.HemisphereLight('#fff6dd','#b2ae88',1.85);
  const sun=new T.DirectionalLight('#ffedc5',2.30);
  sun.position.set(-24,42,-16);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-37,right:37,top:32,bottom:-32,near:1,far:115});
  sun.shadow.camera.updateProjectionMatrix();
  const shadowSize=low?1024:1536;sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.bias=-.00045;sun.shadow.normalBias=.032;
  const land=village();
  scene.add(fill,sun,sun.target,land);
  // 건물 층: 장소마다 구운 기하를 캐시하고, 열쇠가 바뀐 장소만 다시 굽는다. 그리기는 메시 하나.
  const buildingMesh=new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  buildingMesh.castShadow=true;buildingMesh.receiveShadow=true;scene.add(buildingMesh);
  const baked=new Map(),placeKeys=new Map(),placeTypes=new Map(),placeBoxes=new Map();
  let skipId=null;   // 내부 보기(C-7) 중인 건물: 합친 기하에서 빼고 단면 셸(interior.js)로 대신 그린다
  function remerge(){
    const merged=mergeGeometries([...baked].filter(([id])=>id!==skipId).map(([,g])=>g));
    buildingMesh.geometry.dispose();
    buildingMesh.geometry=merged??new T.BufferGeometry();
    buildingMesh.visible=Boolean(merged);
  }
  const footBox=({x,z,w,d,h})=>new T.Box3(new T.Vector3(x-w/2,0,z-d/2),new T.Vector3(x+w/2,h,z+d/2));
  function refreshBuildings(buildings){
    let changed=false;
    for(const id of Object.keys(places)){
      const b=buildings?.[id]??{type:places[id].initialType,level:1,works:null};
      const seen=placeKeys.get(id);
      if(seen&&seen.type===b.type&&seen.level===b.level&&seen.to===(b.works?b.works.to.type+b.works.to.level:''))continue;
      placeKeys.set(id,{type:b.type,level:b.level,to:b.works?b.works.to.type+b.works.to.level:''});placeTypes.set(id,b.type);changed=true;
      const group=buildingModel(id,b);
      const old=baked.get(id);if(old){old.dispose();baked.delete(id);}
      const boxes=[footBox(places[id].footprint)];
      if(group){
        baked.set(id,bakeGeometry(group));
        group.updateMatrixWorld(true);
        const whole=new T.Box3().setFromObject(group);
        if(b.type!=='lot')boxes[0].union(whole);else boxes.push(whole);
      }
      if(id==='plot')boxes.push(new T.Box3(
        new T.Vector3(yangjuPlot.signX-1.15,1.18,yangjuPlot.signZ-.15),
        new T.Vector3(yangjuPlot.signX+.10,2.32,yangjuPlot.signZ+.16)));
      placeBoxes.set(id,boxes);
    }
    if(changed)remerge();
  }
  refreshBuildings(null);
  const flagShape=new T.Shape();
  flagShape.moveTo(0,0);flagShape.lineTo(-1.02,0);flagShape.lineTo(-1.02,-.94);
  flagShape.lineTo(-.52,-.74);flagShape.lineTo(0,-.94);flagShape.closePath();
  const flag=new T.Mesh(new T.ShapeGeometry(flagShape),new T.MeshLambertMaterial({side:T.DoubleSide}));
  flag.position.set(yangjuPlot.signX-.05,2.19,yangjuPlot.signZ);
  flag.rotation.y=.12;scene.add(flag);
  // 형틀(6-4, 7-6): 관아 앞 정적 메시. 형상·재질은 하나를 공유하고 한성·양주 관아 앞에 한 번씩 둔다.
  {
    const wood=(w,h,d,x,y,z)=>new T.BoxGeometry(w,h,d).translate(x,y,z);
    const geometry=mergeGeometries([wood(.16,1.15,.16,-.62,.58,0),wood(.16,1.15,.16,.62,.58,0),wood(1.5,.12,.3,0,.82,0),wood(1.5,.12,.3,0,.98,0),wood(1.9,.08,.7,0,.04,0)]);
    const material=new T.MeshLambertMaterial({color:'#6d4e31'});
    for(const [id,name] of [['gwana','stocks'],['yangjuGwana','stocks-yangju']]){
      if(!places[id]||places[id].initialType!=='office')continue;   // core(E-7)는 관아 자리가 빈터
      const stocks=new T.Mesh(geometry,material);
      stocks.position.set(places[id].x+4.6,0,places[id].z-1.2);stocks.rotation.y=-.2;stocks.castShadow=true;stocks.receiveShadow=true;stocks.name=name;scene.add(stocks);
    }
  }
  // 인물 모델은 인물 데이터의 look으로 처음 그릴 때 만든다.
  const peopleModels=new Map();

  // A roof can hide a traveler when the player orbits the camera. Only the
  // occluded part of this location marker is drawn, so open-road figures stay natural.
  const occlusionGeometry=new T.SphereGeometry(.22,8,5);
  const occlusionMaterial=new T.MeshBasicMaterial({
    color:'#efc777',depthFunc:T.GreaterDepth,depthWrite:false,transparent:true,opacity:.93
  });
  function modelOf(actor){
    let model=peopleModels.get(actor.id);
    if(!model){
      model=makePerson(actor.look,actor.id);
      scene.add(model.group);peopleModels.set(actor.id,model);
    }
    return model;
  }
  // 먼 인물은 look마다 한 형상을 인스턴스로 그린다(그림자 없음). 가까운 12명+선택 인물만 자세히 그린다.
  const NEAR=12;
  const crowds=new Map();
  function crowdOf(look,need){
    let c=crowds.get(look);
    if(!c||c.cap<need){
      if(c){scene.remove(c.mesh);c.mesh.dispose();}
      const cap=Math.max(16,need*2),mesh=new T.InstancedMesh(simpleGeometry(look),sharedMaterial,cap);
      mesh.frustumCulled=false;mesh.receiveShadow=true;scene.add(mesh);
      c={mesh,cap,n:0};crowds.set(look,c);
    }
    return c;
  }
  let markCap=0,markers=null;
  const live=new Set();
  const mat=new T.Matrix4(),probe=new T.Vector3();
  function updatePeople(actors,selectedId,seconds,brawl){
    if(actors.length>markCap){
      if(markers){scene.remove(markers);markers.dispose();}
      markCap=Math.max(64,actors.length*2);
      markers=new T.InstancedMesh(occlusionGeometry,occlusionMaterial,markCap);
      markers.frustumCulled=false;markers.renderOrder=2;scene.add(markers);
    }
    const seen=[];
    for(const a of actors){
      if(a.sentence?.grade==='exile'){a._d=Infinity;continue;}   // 6-4: 유배 중 인물은 화면 밖
      probe.set(a.x,1,a.z).project(camera);
      const on=Math.abs(probe.x)<=1.2&&Math.abs(probe.y)<=1.2;
      a._d=on?(a.x-target.x)**2+(a.z-target.z)**2:Infinity;
      if(on)seen.push(a);
    }
    seen.sort((p,q)=>p._d-q._d);
    const near=new Set(seen.slice(0,NEAR));
    for(const c of crowds.values())c.n=0;
    let m=0;
    for(const a of actors){
      const isNear=near.has(a)||a.id===selectedId,model=peopleModels.get(a.id);
      if(a.sentence?.grade==='exile'){if(model)model.group.visible=false;continue;}
      if(isNear){modelOf(a).group.visible=true;modelOf(a).animate(a,seconds,a.id===selectedId,brawl?.get(a.id)>seconds);}
      else if(model)model.group.visible=false;
      if(a._d===Infinity)continue;
      markers.setMatrixAt(m++,mat.makeTranslation(a.x,2.28,a.z));
      if(isNear)continue;
      const c=crowdOf(a.look,seen.length);
      // 걷는 인물은 위아래로 가볍게 흔들리고, 아이는 0.65배
      const hop=a.mode==='walk'?Math.abs(Math.sin(seconds*6.8+a.id.charCodeAt(0)*.67))*.052:0;
      mat.makeRotationY(a.heading||0).setPosition(a.x,hop,a.z);
      if(a.scale&&a.scale!==1)mat.scale(probe.set(a.scale,a.scale,a.scale));
      c.mesh.setMatrixAt(c.n++,mat);
    }
    // 더는 없는 인물(해고 등)의 모델은 장면에서 뺀다. 기하·재질은 공유라 버리지 않는다.
    live.clear();for(const a of actors)live.add(a.id);
    for(const [id,model] of peopleModels)if(!live.has(id)){scene.remove(model.group);peopleModels.delete(id);}
    markers.count=m;markers.instanceMatrix.needsUpdate=true;
    for(const c of crowds.values()){c.mesh.count=c.n;c.mesh.instanceMatrix.needsUpdate=true;}
  }

  // 장식 주민: 한 InstancedMesh(그리기 1). 위치는 게임 시각으로만 정해지고 선택·저장 대상이 아니다. 낮은 화질은 고을마다 2명.
  // 위상은 전체 번호(flat)라 이웃 판정(nearMarket)과 같은 사람이다. 이웃 id는 클릭·떠오름 칩이 쓴다(4-4).
  const walkList=walkerList(low?4:8).map(w=>({...w,neighbor:neighbors.find(n=>n.town===w.town&&n.walker===w.i)?.id??null}));
  const walkMesh=new T.InstancedMesh(simpleGeometry('resident'),sharedMaterial,walkList.length);
  walkMesh.frustumCulled=false;walkMesh.receiveShadow=true;walkMesh.count=walkList.length;scene.add(walkMesh);
  let lastSeconds=0;
  const sceneExtras=createSceneExtras(scene,{low});
  function updateExtras(actors,seconds,state){
    lastSeconds=seconds;
    walkList.forEach((entry,i)=>{
      const w=walkerAt(entry.path,seconds,entry.flat);
      walkMesh.setMatrixAt(i,mat.makeRotationY(w.heading).setPosition(w.x,w.walking?Math.abs(Math.sin(seconds*6.8+i))*.04:0,w.z));
    });
    walkMesh.instanceMatrix.needsUpdate=true;
    if(state)sceneExtras.update(state,actors,seconds,target,height/frustum,renderer.getPixelRatio());
  }
  const extras=[makePerson('vendor'),makePerson('resident'),makePerson('resident'),makePerson('vendor')];
  for(const person of extras)scene.add(person.group);
  const circle=new T.Mesh(new T.RingGeometry(.59,.76,36),
    new T.MeshBasicMaterial({color:'#db9d3b',side:T.DoubleSide,depthWrite:false}));
  circle.rotation.x=-Math.PI/2;
  scene.add(circle);
  const labels=document.createElement('div');
  Object.assign(labels.style,{position:'absolute',inset:'0',overflow:'hidden',pointerEvents:'none'});
  container.appendChild(labels);
  const signs={};
  const lotIds=[];   // 핵심 모드 빈터(E-7): 짓고 나면 이름이 바뀌므로 표찰을 새로 쓴다
  for(const [id,p] of Object.entries(places)){
    const node=document.createElement('button');node.type='button';node.textContent=p.name;
    node.setAttribute('aria-label',p.name+' 살펴보기');Object.assign(node.style,labelStyles);
    if(hidden.has(id)){node.hidden=true;node.tabIndex=-1;node.style.display='none';}
    node.addEventListener('click',e=>{e.stopPropagation();onPick?.({type:'place',id,x:p.x,z:p.z},0);});
    node.addEventListener('contextmenu',e=>{e.preventDefault();onPick?.({type:'place',id,x:p.x,z:p.z},2);});
    labels.appendChild(node);
    signs[id]={node};if(p.lot)lotIds.push(id);
  }
  // 짐 표(인물별 인벤토리를 장면에서): 내 가문 사람이 물건을 들면 머리 위에 "한지 4" 같은 작은 표. 누름은 통과한다.
  const cargoTags=new Map();
  function cargoTag(id){
    let node=cargoTags.get(id);
    if(!node){
      node=document.createElement('span');node.className='cargo-tag';
      Object.assign(node.style,labelStyles,{pointerEvents:'none',font:'700 10px/1.2 "Nanum Myeongjo","Noto Serif KR",Georgia,serif',padding:'1px 5px',
        background:'#3b4f3feb',color:'#fff4d8',borderColor:'#c9b37a',boxShadow:'0 1px 3px #0003'});
      labels.appendChild(node);cargoTags.set(id,node);
    }
    return node;
  }
  function positionCargo(){
    const seen=new Set();
    for(const a of currentActors){
      if(a.family!=='player'||!(a.cargo>0)||a.sentence?.grade==='exile'||!a.cargoItem)continue;
      const p=projected(a.x,2.55,a.z);
      if(screen.z<-1||screen.z>1||p.x<0||p.x>width||p.y<0||p.y>height)continue;
      const node=cargoTag(a.id),text=(items[a.cargoItem]?.name??'')+' '+a.cargo;
      if(node.textContent!==text)node.textContent=text;
      node.style.left=Math.round(p.x)+'px';node.style.top=Math.round(p.y)+'px';node.style.visibility='visible';seen.add(a.id);
    }
    for(const [id,node] of cargoTags)if(!seen.has(id))node.style.visibility='hidden';
  }
  const activeLabel=document.createElement('span');
  Object.assign(activeLabel.style,labelStyles,{color:'#fff7dc',background:'#244939ed',borderColor:'#c7b277',pointerEvents:'none'});
  labels.appendChild(activeLabel);

  const target=new T.Vector3(0,0,-.5),screen=new T.Vector3(),hitPoint=new T.Vector3(),pointer=new T.Vector2();
  const cast=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),0);
  let width=1,height=1,zoomLevel=1,angle=.30,frustum=35,currentActors=[],selected=null,topShare=.53;
  // 내부 보기(C-7): inside = {id, saved:{x,z,angle,zoom}}. 카메라는 tween으로 0.55초에 다가가고 물러난다(실시간, 멈춤 중에도).
  const interior=createInterior(scene);
  let inside=null,tween=null;
  let hideActorLabel=false,lastDeed,lastMeeting=false;
  let inertialFrame=false,previousFollow=null;
  const eastLimit=Math.max(...Object.values(places).map(p=>p.x))+10;
  // 한 점으로 다가가 본다(좌판 손님·심부름 가는 짐꾼). 각도는 그대로, 확대만 zoom으로.
  function closeUp(x,z,zoom=2.4){if(inside)leave(true);inertialFrame=false;tweenTo({x,z,angle,zoom:clamp(zoom,.73,3.5),top:topShare});}
  // 건물 앞을 정면에서 비스듬히 본다(들어가지 않고): 좌판 앞 손님이 보이게 앞마당(ahead m)까지 화면에 넣는다.
  function viewFront(id,ahead=3){
    const f=frameOf(id);if(!f)return;
    if(inside)leave(true);inertialFrame=false;
    const g=insideGoal({...f,w:f.w+4},0);if(width>height)g.zoom*=.55;   // 가로 화면은 높이가 낮아 그대로면 좌판 지붕만 보인다
    tweenTo({...g,x:g.x+Math.sin(f.r)*ahead,z:g.z+Math.cos(f.r)*ahead,top:.5});
  }
  function focusPlace(id){
    const point=places[id];if(!point)return;
    if(inside)leave(true);
    target.set(point.x,0,point.z);inertialFrame=true;updateCamera();
  }
  function updateCamera(){
    const aspect=width/height;
    // Fit all four properties, while keeping narrower phone screens useful for close-ups.
    // 세로 화면은 높이를 다 채우면 위가 빈 하늘이 되므로 상한을 두고 좌우는 끌어서 본다.
    frustum=Math.max(23,Math.min(52/aspect,82))/zoomLevel;
    camera.left=-frustum*aspect/2;camera.right=-camera.left;
    // Show the rooftops beyond the main street while keeping characters in the central play area.
    camera.top=frustum*topShare;camera.bottom=-frustum*(1-topShare);
    camera.position.set(target.x+Math.sin(angle)*Math.cos(elevation)*92,
      Math.sin(elevation)*92,target.z+Math.cos(angle)*Math.cos(elevation)*92);
    camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    // Track both settlements with a local shadow window of constant resolution.
    const lightX=Math.round(target.x*4)/4,lightZ=Math.round(target.z*4)/4;
    sun.target.position.set(lightX,0,lightZ);sun.position.set(lightX-24,42,lightZ-16);
  }
  function resize(){
    width=Math.max(1,container.clientWidth);height=Math.max(1,container.clientHeight);
    renderer.setSize(width,height,false);updateCamera();
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  // 좁은 세로 화면은 공방·시전 표찰이 한 화면에 들어오도록 조금 물러선 시점에서 시작한다.
  const homeZoom=()=>width/height<.6?.8:1;
  zoomLevel=homeZoom();updateCamera();
  const turnBy=(a,b)=>((b-a+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
  function tweenTo(to){tween={from:{x:target.x,z:target.z,angle,zoom:zoomLevel,top:topShare},to,t:0};}
  function stepTween(dt){
    if(!tween)return;
    tween.t=Math.min(1,tween.t+dt/.55);
    const k=1-(1-tween.t)**3,{from,to}=tween;
    target.x=from.x+(to.x-from.x)*k;target.z=from.z+(to.z-from.z)*k;
    angle=from.angle+turnBy(from.angle,to.angle)*k;zoomLevel=from.zoom+(to.zoom-from.zoom)*k;topShare=from.top+(to.top-from.top)*k;
    updateCamera();if(tween.t>=1)tween=null;
  }
  // 그 건물 앞쪽(지역 +z)에서 비스듬히 내려다본다. 건물 폭이 화면 폭에 들어오게, 아래 띠 자리만큼 건물을 위로 올린다.
  // side: 오른쪽 띠가 가리는 화면 폭 비율(가로 화면). 건물은 남은 왼쪽 가운데에 온다.
  function insideGoal(f,side){
    const aspect=width/height,base=Math.max(23,Math.min(52/aspect,82)),a=f.r+.32;
    const frust=Math.max(side?7.6:7.2,(f.w+(side?2.4:1.8))/(aspect*(1-side)));
    const shift=frust*aspect*side/2;
    return {x:f.x+Math.sin(f.r)*.4+Math.cos(a)*shift,z:f.z+Math.cos(f.r)*.4-Math.sin(a)*shift,angle:a,zoom:base/frust,top:side?.5:.40};
  }
  // 건물 앞(지역 +z) 마당의 나무·담(마을 메시)은 단면을 가리지 않게 상자 모양으로 잘라 낸다(clipIntersection: 상자 안만 잘림).
  const clipPlanes=Array.from({length:5},()=>new T.Plane());
  function clipFront(f){
    const ex=new T.Vector3(Math.cos(f.r),0,-Math.sin(f.r)),ez=new T.Vector3(Math.sin(f.r),0,Math.cos(f.r)),o=new T.Vector3(f.x,0,f.z);
    const X=f.w/2+2.2,Zmin=f.d/2-.2,Zmax=f.d/2+9;
    clipPlanes[0].set(ex,-ex.dot(o)-X);
    clipPlanes[1].set(ex.clone().negate(),ex.dot(o)-X);
    clipPlanes[2].set(ez,-ez.dot(o)-Zmax);
    clipPlanes[3].set(ez.clone().negate(),ez.dot(o)+Zmin);
    clipPlanes[4].set(new T.Vector3(0,-1,0),.45);
    land.material.clippingPlanes=clipPlanes;land.material.clipIntersection=true;land.material.needsUpdate=true;
  }
  function unclip(){land.material.clippingPlanes=null;land.material.needsUpdate=true;}
  function enter(id,kind,level,{side=0,upgrades=[],style}={}){
    const f=interior.enter(id,kind,level,upgrades,style);
    if(!f)return false;
    if(!inside)inside={id,saved:{x:target.x,z:target.z,angle,zoom:zoomLevel,top:.53}};
    else inside.id=id;
    if(skipId!==id){skipId=id;remerge();}
    buildingMesh.material.color.setScalar(.62);clipFront(f);
    tweenTo(insideGoal(f,side));return true;
  }
  // instant: 다른 곳으로 시점을 옮기는 중(바로 원래 각도·확대로, tween 없이).
  function leave(instant=false){
    if(!inside)return;
    const saved=inside.saved;inside=null;interior.leave();
    skipId=null;remerge();buildingMesh.material.color.setScalar(1);unclip();
    if(instant){tween=null;angle=saved.angle;zoomLevel=saved.zoom;topShare=saved.top;updateCamera();}
    else tweenTo(saved);
  }
  function projected(x,y,z){
    screen.set(x,y,z).project(camera);
    return {x:(screen.x+1)*width/2,y:(1-screen.y)*height/2};
  }
  function projectActor(id) {
    const actor=currentActors.find(a=>a.id===id);
    if(!actor||!Number.isFinite(actor.x)||!Number.isFinite(actor.z)||actor.sentence?.grade==='exile')return null;
    const head=projected(actor.x,2.05,actor.z);
    if(screen.z < -1 || screen.z > 1 || head.x<0 || head.x>width || head.y<0 || head.y>height)return null;
    return head;
  }
  // 이웃 장식 인물 머리 위 화면 좌표(낮은 화질에서 안 그리는 이웃·화면 밖이면 null). 호감 얼굴 칩이 쓴다.
  function projectNeighbor(id) {
    const entry=walkList.find(w=>w.neighbor===id);
    if(!entry)return null;
    const w=walkerAt(entry.path,lastSeconds,entry.flat),head=projected(w.x,2.05,w.z);
    if(screen.z < -1 || screen.z > 1 || head.x<0 || head.x>width || head.y<0 || head.y>height)return null;
    return head;
  }
  // 장소 머리 위(표찰 높이) 화면 좌표. 화면 밖이면 null. 떠오름 칩(3.7-1)이 쓴다.
  function projectPlace(id) {
    const fp=places[id]?.footprint;
    if(!fp)return null;
    const p=projected(fp.x,4.25,fp.z);
    if(screen.z < -1 || screen.z > 1 || p.x<0 || p.x>width || p.y<0 || p.y>height)return null;
    return p;
  }
  // 할 일 강조: 이 장소 표찰에 맥박 테두리(CSS .hint).
  function hintPlaces(ids) {
    for(const [id,{node}] of Object.entries(signs)){
      const on=ids.includes(id);
      if(node.classList.contains('hint')!==on)node.classList.toggle('hint',on);
    }
  }
  function overlaps(a,b) {
    return Math.abs(a.x-b.x)<(a.w+b.w)*.5+3 && Math.abs(a.y-b.y)<(a.h+b.h)*.5+2;
  }
  function positionLabel(node,p,textWidth,occupied,selectedTag){
    const h=19;
    let found=false;
    for(const shift of [0,-18,17]){
      const r={x:p.x,y:p.y+shift-h*.5,w:textWidth,h};
      if(r.x-textWidth/2<1||r.x+textWidth/2>width-1||r.y<2||r.y+h/2>height-2)continue;
      if(occupied.some(o=>overlaps(o,r)))continue;
      occupied.push(r);node.style.left=Math.round(p.x)+'px';node.style.top=Math.round(p.y+shift)+'px';
      found=true;break;
    }
    node.style.visibility=found?'visible':'hidden';
    if(selectedTag)node.style.zIndex='1';
  }
  function positionLabels(){
    const occupied=currentActors.map(a=>{
      const head=projected(a.x,1.95,a.z),foot=projected(a.x,.05,a.z);
      return {x:head.x,y:(head.y+foot.y)/2,w:10,h:Math.abs(foot.y-head.y)};
    });
    const active=currentActors.find(a=>a.id===selected);
    if(active&&!hideActorLabel) {
      activeLabel.textContent=active.name??'';
      positionLabel(activeLabel,projected(active.x,2.42,active.z),51,occupied,true);
    }else activeLabel.style.visibility='hidden';
    for(const [id,{node}] of Object.entries(signs)){
      // At phone overview scale, leave the rival roof pickable without its extra placard.
      if(hidden.has(id)||inside){node.style.visibility='hidden';continue;}
      if(id==='rival'&&height<520&&zoomLevel<1.18){node.style.visibility='hidden';continue;}
      const {x,z}=places[id].footprint;
      positionLabel(node,projected(x,id==='plot'&&placeTypes.get(id)==='lot'?2.60:4.25,z),node.textContent.length*11+14,occupied,false);
    }
  }
  function pick(clientX,clientY,button){
    const rect=canvas.getBoundingClientRect(),px=clientX-rect.left,py=clientY-rect.top;
    // The on-screen bodies remain selectable at a comfortable touch size when zoomed out.
    let closest=null,least=Infinity;
    for(const actor of currentActors){
      const foot=projected(actor.x,0,actor.z),head=projected(actor.x,2,actor.z);
      const mid=(head.y+foot.y)*.5;
      const dx=px-head.x,dy=py-mid;
      const metric=(dx/Math.max(9,Math.abs(foot.y-head.y)*.43))**2+(dy/Math.max(12,Math.abs(foot.y-head.y)*.63))**2;
      if(metric<=1&&metric<least){least=metric;closest=actor;}
    }
    if(closest){onPick?.({type:'actor',id:closest.id,x:closest.x,z:closest.z},button);return;}
    // 이웃 장식 인물(4-4): 몸 크기는 인물과 같게 잰다.
    let near=null;least=Infinity;
    for(const entry of walkList){
      if(!entry.neighbor)continue;
      const w=walkerAt(entry.path,lastSeconds,entry.flat),foot=projected(w.x,0,w.z),head=projected(w.x,2,w.z),mid=(head.y+foot.y)*.5;
      const dx=px-head.x,dy=py-mid;
      const metric=(dx/Math.max(11,Math.abs(foot.y-head.y)*.5))**2+(dy/Math.max(14,Math.abs(foot.y-head.y)*.65))**2;
      if(metric<=1&&metric<least){least=metric;near=entry;}
    }
    if(near){onPick?.({type:'neighbor',id:near.neighbor,town:near.town},button);return;}
    pointer.set(px/width*2-1,1-py/height*2);cast.setFromCamera(pointer,camera);
    let placeId=null,nearest=Infinity;
    for(const [id,boxes] of placeBoxes)for(const box of hidden.has(id)?[]:boxes){
      if(cast.ray.intersectBox(box,hitPoint)){
        const distance=cast.ray.origin.distanceToSquared(hitPoint);
        if(distance<nearest){nearest=distance;placeId=id;}
      }
    }
    if(placeId){onPick?.({type:'place',id:placeId,x:places[placeId].x,z:places[placeId].z},button);return;}
    if(cast.ray.intersectPlane(ground,hitPoint))onPick?.({type:'ground',x:hitPoint.x,z:hitPoint.z},button);
  }
  const pointers=new Map();
  let gesture=null,start=null,dragged=false;
  function pan(dx,dy){
    if(inside)return;
    const scale=frustum/height,s= Math.sin(angle),c=Math.cos(angle);
    target.x=clamp(target.x-scale*(c*dx+s*dy/Math.sin(elevation)),-30,eastLimit);
    target.z=clamp(target.z-scale*(-s*dx+c*dy/Math.sin(elevation)),-17,17);
    inertialFrame=true;onPan?.();updateCamera();
  }
  function zoom(factor){if(inside)return;zoomLevel=clamp(zoomLevel*factor,.73,3.5);updateCamera();}
  function rotate(rad){if(inside)return;angle+=rad;updateCamera();}
  function pair(){
    const [a,b]=[...pointers.values()];
    return {length:Math.max(4,Math.hypot(b.x-a.x,b.y-a.y)),angle:Math.atan2(b.y-a.y,b.x-a.x),
      x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    e.preventDefault();canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===1){
      start={x:e.clientX,y:e.clientY,button:e.button};
      dragged=false;canvas.style.cursor='grabbing';
    }else if(pointers.size===2){dragged=true;gesture=pair();}
  });
  canvas.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId);if(!prev)return;
    const x=e.clientX,y=e.clientY;pointers.set(e.pointerId,{x,y});
    if(pointers.size===2){
      const next=pair();
      if(gesture){zoom(next.length/gesture.length);rotate(gesture.angle-next.angle);pan(next.x-gesture.x,next.y-gesture.y);}
      gesture=next;return;
    }
    if(pointers.size!==1||!start)return;
    if(Math.hypot(x-start.x,y-start.y)>5)dragged=true;
    if(dragged){
      if(e.shiftKey||start.button===1)rotate((prev.x-x)*.012);
      else pan(x-prev.x,y-prev.y);
    }
  });
  function release(e,canPick){
    if(!pointers.has(e.pointerId))return;
    if(canPick&&pointers.size===1&&!dragged&&start)pick(e.clientX,e.clientY,start.button);
    pointers.delete(e.pointerId);
    if(pointers.size<2)gesture=null;
    if(!pointers.size){start=null;canvas.style.cursor='grab';}
  }
  canvas.addEventListener('pointerup',e=>release(e,true));
  canvas.addEventListener('pointercancel',e=>release(e,false));
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.sign(e.deltaY)*.13));},{passive:false});
  let lastLight=-20,lastUpdate=0;
  function render({actors,selectedId,followId,seconds=0,hideActorLabel:hideLabel=false,plotOwner=null,meetingAvailable=false,buildings=null,brawl=null,state=null,interior:room=null}){
    refreshBuildings(buildings);
    for(const id of lotIds){const n=signs[id].node,t=places[id].name;if(n.dataset.lotName!==t){n.dataset.lotName=t;n.textContent=t;n.setAttribute('aria-label',t+' 살펴보기');}}
    if(meetingAvailable!==lastMeeting){
      const node=signs.market.node;
      node.textContent=places.market.name+(meetingAvailable?' · 서책상 면담':'');
      node.setAttribute('aria-label',node.textContent+' 살펴보기');
      node.style.background=meetingAvailable?'#455773':labelStyles.background;
      node.style.color=meetingAvailable?'#fff8e7':labelStyles.color;
      lastMeeting=meetingAvailable;
    }
    const plotBuilding=buildings?.plot,plotKey=plotOwner+'|'+(plotBuilding?plotBuilding.type+(plotBuilding.works?'>'+plotBuilding.works.to.type:''):'');
    if(plotKey!==lastDeed && signs.plot){
      const deed=plotAppearance(plotOwner),node=signs.plot.node,district=places.plot.name.split(' ')[0];
      flag.material.color.set(deed.cloth);
      // 빈터면 매각 상태, 건물이 서면 업종 이름(공사 중이면 짓는 업종 + 공사 중)
      const kind=!plotBuilding||(plotBuilding.type==='lot'&&!plotBuilding.works)?places.plot.name+' · '+deed.state
        :district+' · '+buildingTypes[plotBuilding.works?plotBuilding.works.to.type:plotBuilding.type].name+(plotBuilding.works?' · 공사 중':'');
      node.textContent=kind;
      node.setAttribute('aria-label',node.textContent+' 살펴보기');
      node.style.borderColor=deed.ink;node.style.color=deed.ink;
      lastDeed=plotKey;
    }
    currentActors=actors;selected=selectedId;hideActorLabel=hideLabel;
    const active=actors.find(a=>a.id===selectedId),follow=actors.find(a=>a.id===followId);
    const now=performance.now(),dt=Math.min(.15,(now-lastUpdate)/1000);lastUpdate=now;
    stepTween(dt);
    if(inside&&room)interior.update(room.stock,room.poses,actors,seconds);
    if(follow&&!inertialFrame&&!inside&&!tween) {
      const ease=follow.id===previousFollow ? 1-Math.exp(-dt*7) : 1;target.x+=(follow.x-target.x)*ease;target.z+=(follow.z-target.z)*ease;updateCamera();
    }
    previousFollow=inertialFrame?null:(follow?.id??null);inertialFrame=false;
    updatePeople(actors,selectedId,seconds,brawl);
    updateExtras(actors,seconds,state);
    if(active&&active.sentence?.grade!=='exile'){circle.visible=true;circle.position.set(active.x,.068,active.z);}else circle.visible=false;
    extras[0].animate({x:18.3,z:-3.2,mode:'work',heading:-.9,cargo:0},seconds,false);
    extras[3].animate({x:68.5,z:-6.1,mode:'work',heading:1.18,cargo:0},seconds,false);
    // Residents keep to the two parallel lanes and turn at their ends.
    for(let i=1;i<=2;i++){
      const t=(seconds*(i===1?.78:.62)+i*9)%56;
      const forward=t<28, x=forward?-14+t:42-t;
      extras[i].animate({x,z:i===1?9:-10,mode:'walk',heading:forward?Math.PI/2:-Math.PI/2,cargo:0},seconds,false);
    }
    if(Math.abs(lastLight-seconds)>2) {
      const hour=(7+seconds/15)%24;
      const light=Math.max(.04,Math.sin((hour-6)/12*Math.PI));
      sun.intensity=.40+light*1.86;fill.intensity=1.35+light*.55;
      scene.background.setHSL(.12,.31,.58+light*.26);
      scene.fog.color.copy(scene.background);lastLight=seconds;
    }
    positionLabels();positionCargo();renderer.render(scene,camera);
  }
  return {render,info:()=>({...renderer.info.render,pixelRatio:renderer.getPixelRatio(),quality}),rotate,zoom,projectActor,projectPlace,projectNeighbor,hintPlaces,focusPlace,closeUp,viewFront,enter,leave,insideId:()=>inside?.id??null,setMarket:state=>sceneExtras.setMarket(state),getFocusX:()=>target.x,getFocus:()=>({x:target.x,z:target.z}),reset(){if(inside)leave(true);tween=null;target.set(0,0,-.5);topShare=.53;angle=.30;zoomLevel=homeZoom();updateCamera();},
    dispose(){observer.disconnect();flag.geometry.dispose();flag.material.dispose();renderer.dispose();canvas.remove();labels.remove();}};
}
