import {browserSaveLock, familySlot, openFamilyStore} from './persistence.mjs';
import {makeRoadMap} from './road-map.js';
import {places, fresh, tick, command, options, price, clock, loadGame, districtName, held, personView, spots, headOf, workshopCommand, routeCommand, familyView, setYearsPerDay, chooseSuccessor} from './simulation.mjs';

import {renderBuildingSheet, renderHomeSheet, renderBuildingList} from './building-panel.js';
import {typeOf} from './engine/buildings.mjs';
import {renderMarketSheet,marketIds} from './market-sheet.js';
import {logLine, yearText, appearance} from './screen.mjs';
import {renderFamilyPanel, familySignature} from './family-panel.js';
import {renderSettingsPanel} from './settings-panel.js';
import {renderSuccession, renderExtinct, successionSignature} from './succession-panel.js';
import {renderSchedule} from './schedule-panel.js';
import {scheduleActive} from './opportunity.mjs';
import {renderPlacePanel,placeLabel} from './place-panel.js';
import {icon,installIcons,itemIcon} from './icons.js';
import {installTooltips} from './tooltip.js';

const el = id => document.getElementById(id);
installIcons();installTooltips();

const familyStore = openFamilyStore(() => globalThis.localStorage, browserSaveLock());
let {game, view:savedView, checkpoint} = familyStore.loaded;
let saveBlocked = familyStore.frozen;
// 성능 측정용(?scenario=stress): 저장하지 않는 새 판, 모든 공방 위임. ?speed=n 으로 배속.
const query = new URLSearchParams(location.search);
const trial = ['stress','built','family'].includes(query.get('scenario'));
if (trial) {
  if (query.get('scenario')==='family') {
    const {scenario, prepare} = await import('./data/scenario-family.mjs');
    game = prepare(fresh(scenario));
  } else if (query.get('scenario')==='built') {
    const {scenario, prepare} = await import('./data/scenario-built.mjs');
    game = prepare(fresh(scenario));
  } else {
    const {scenario, delegateAll} = await import('./data/scenario-stress.mjs');
    game = delegateAll(fresh(scenario));
  }
  savedView = null; checkpoint = null; saveBlocked = false;
  if (query.has('speed')) game.speed = Number(query.get('speed'));
}
let saveNotice = '', mainSession = null;
const actor = id => game.people.find(a => a.id===id);
const view = id => personView(game,id);
const byJob = as => game.people.find(p => p.job?.as===as&&p.job.place==='workshop');
// 가주가 없을 때(승계 대기·단절)는 살아 있는 가족, 그마저 없으면 첫 인물.
const playerHead = () => headOf(game,'player')??game.people.find(p=>p.family==='player')??game.people[0];
const portraitOf = p => p.portrait ?? p.look;
const opportunityEvent = () => game.events.yangjuAppointment;
let selected=actor(savedView?.selected)?savedView.selected:(byJob('crafter')??playerHead()).id;
let following=actor(savedView?.following)?savedView.following:null;
let lastSpeed=game.speed||1, visual, toastTimer;
const landscape=matchMedia('(orientation: landscape)');
const card=el('command-card'),dialog=el('book-dialog');
const pocketButtons=[...document.querySelectorAll('[data-pocket]')];
let openPocket=null,pocketSignature='',portraitId=null, inspectedPlace=null, inspectedMarket=null;
const rosterNodes = {}, resourceValues = {}, actionNodes = new Map();
// 명단은 가족(p.kin)만. 직원은 건물 시트, 경쟁 상인은 장면에서 눌러 고른다. 가족이 바뀌면 다시 만든다.
const isFamily=p=>p.family==='player'&&Boolean(p.kin);
let rosterKey='';
function buildRoster(){
  for(const k of Object.keys(rosterNodes))delete rosterNodes[k];
  el('roster').replaceChildren();
  for(const person of game.people.filter(isFamily)){
    const id=person.id;
    const b=document.createElement('button');b.type='button';b.className='person';b.dataset.person=id;
    b.dataset.tip=person.name+' · '+person.role;b.setAttribute('aria-label',b.dataset.tip+' 선택');
    b.setAttribute('aria-expanded','false');
    const img=document.createElement('img');img.src='./portraits/'+portraitOf(person)+'.webp';img.alt='';img.draggable=false;
    const label=document.createElement('span');label.textContent=person.role;
    b.append(img,label);b.onclick=()=>selectPerson(id);b.setAttribute('aria-controls','command-card');
    el('roster').append(b);rosterNodes[id]=b;
  }
  rosterKey=Object.keys(rosterNodes).join();
}
function syncRoster(){
  const key=game.people.filter(isFamily).map(p=>p.id).join();
  if(key===rosterKey)return;
  if(!actor(selected)){selected=playerHead().id;portraitId=null;}
  if(following&&!actor(following))following=null;
  buildRoster();
}
buildRoster();
const amountOf=key=>key==='grain'?game.families.player.purse:key==='bark'?held(game,spots.shopBark):key==='paper'?held(game,spots.shopPaper):key==='stock'?held(game,spots.stallPaper):price(game);
const resources=[
  ['grain','가산','말','grain'],['bark','닥 재료','묶음',itemIcon('bark')],['paper','공방 한지','장',itemIcon('paper')],
  ['stock','시전 한지','장','stall'],['price','한지 시세','말/장','price']
];
for(const [key,title,unit,image] of resources){
  const block=document.createElement('div');block.className='resource';block.dataset.tip=title+' · '+unit;block.setAttribute('role','group');block.setAttribute('aria-label',title+' ('+unit+')');
  const big=document.createElement('b'),value=document.createTextNode('0');
  big.append(value);block.append(icon(image),big);el('inventory').append(block);resourceValues[key]=value;
}
for(const [key,p] of Object.entries(places))el('destination').add(new Option(p.name,key));
el('destination').value='market';

function notify(text,error=false){
  el('toast').textContent=text;el('toast').classList.toggle('error',error);el('toast').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el('toast').hidden=true,3000);
}
function showSaveNotice(kind, message, reload = false) {
  if (saveNotice === kind) return;
  saveNotice = kind;
  const notice = el('save-notice'), button = el('save-notice-action');
  el('save-notice-text').textContent = message;
  notice.hidden = false;
  button.textContent = reload ? '최신 기록 열기' : '닫기';
  button.onclick = reload ? () => window.location.reload() : () => { notice.hidden = true; };
}
function hasSaveConflict() {
  if (!saveBlocked && familyStore.stale()) stopStaleTab();
  return saveBlocked;
}
function stopStaleTab() {
  if (saveBlocked) return;
  saveBlocked = true;
  if (dialog.open) dismissBook();
  dismissCard();
  el('save-state').textContent = '다른 탭의 저장 기록이 있습니다';
  showSaveNotice('conflict', '다른 탭에 새 기록이 있어 이 탭을 일시정지했습니다.', true);
}
function persist(){
  if(trial || mainSession || hasSaveConflict())return;
  const view = visual ? {selected, following, place:(visual.getFocusX?.()??0)>50?'yangju':'home'} : savedView;
  familyStore.save(game, view, checkpoint).then(result => {
    if (result === 'conflict') { stopStaleTab(); return; }
    if (saveBlocked || result === 'blocked') return;
    if (result === 'invalid') {
      el('save-state').textContent = '이전 기록이 보존되었습니다';
      showSaveNotice('invalid', '현재 상태를 저장하지 못했습니다. 마지막 정상 저장본을 보존했습니다.');
    } else if (result === 'unavailable') {
      el('save-state').textContent = '저장 공간을 사용할 수 없습니다';
      showSaveNotice('unavailable', '진행 상황을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.');
    } else {
      el('save-state').textContent = '이 기기에 자동 저장';
      if (saveNotice === 'unavailable' || saveNotice === 'invalid') {
        saveNotice = ''; el('save-notice').hidden = true;
      }
    }
  });
}
window.addEventListener('storage', event => {
  if (event.key === familySlot || event.key === null) hasSaveConflict();
});
function issue(id,target,person=selected){
  if (hasSaveConflict()) return;
  const before=id==='startOpportunity'&&!mainSession?JSON.stringify(game):null;
  const who=actor(person).name;
  const result=command(game,person,id,target);
  notify(who+' · '+result.message,!result.ok);
  if(result.ok){
    if(before)checkpoint=before;
    if(id==='move'&&typeof target==='string'&&actor(person)&&Math.abs(actor(person).x-places[target].x)>40) following=person;
    persist();dismissCard();
    if(id==='startOpportunity'&&openPocket!=='goal')openBook('goal');
  }
  renderHUD();
}
function manageWorkshop(action,amount,id){
  if (hasSaveConflict()) return;
  const r=workshopCommand(game,action,amount,id);
  if(r.ok)persist();
  notify(r.message,!r.ok);renderHUD();
}
function manageRoute(id,action,args){
  if (hasSaveConflict()) return;
  const r=routeCommand(game,id,action,args);
  if(r.ok)persist();
  notify(r.message,!r.ok);renderHUD();
}
function scheduleAction(action){
  if (hasSaveConflict()) return;
  if(action==='return'&&mainSession){
    ({game,selected,following}=mainSession);
    const place=mainSession.place;mainSession=null;
    visual?.focusPlace?.(place);lastSpeed=game.speed||1;persist();renderHUD();
    notify('원래 가문으로 돌아왔습니다.');return;
  }
  if(action==='replay'&&checkpoint&&!mainSession){
    const branch=loadGame(checkpoint);
    if(!branch||!command(branch,playerHead().id,'startOpportunity').ok){notify('약속 시작 기록을 불러올 수 없습니다.',true);return;}
    persist();
    mainSession={game,selected,following,place:(visual?.getFocusX?.()??0)>50?'yangju':'home'};
    game=branch;selected=playerHead().id;following=selected;lastSpeed=game.speed||1;
    renderHUD();notify('다른 선택을 체험 중입니다. 일정에서 본편으로 돌아갈 수 있습니다.');return;
  }
  if(action==='plot'||action==='market'){
    const a=playerHead();
    if(a.at===action&&view(a.id).task==='idle'){
      issue(action==='plot'?'claimPlot':'meetClient',undefined,a.id);
    }else{
      selected=a.id;following=a.id;issue('move',action,a.id);
    }
    return;
  }
  issue(action,undefined,playerHead().id);
}
function dismissCard(){
  card.classList.remove('open');
  for(const button of Object.values(rosterNodes)){
    button.setAttribute('aria-expanded','false');
  }
}
// 하단 메뉴 팝업(일정·설정·도움·시점 초기화). 이름은 옛 카메라 메뉴에서 이어졌다.
function setCameraMenu(open){
  el('menu-pop').hidden=!open;
  el('menu-open').setAttribute('aria-expanded',String(open));
}
function dismissBook(){
  if(dialog.open)dialog.close();
  openPocket=null;pocketSignature='';
  for(const button of pocketButtons)button.setAttribute('aria-expanded','false');
}
function selectPerson(id){
  if(!actor(id))return;
  selected=id;
  if(following)following=id;
  dismissBook();setCameraMenu(false);
  if(landscape.matches&&visual?.projectActor&&!visual.projectActor(id))following=id;
  card.classList.add('open');
  for(const [key,b] of Object.entries(rosterNodes))b.setAttribute('aria-expanded',String(id===key));
  renderHUD();positionCard();
}
// Put the arrow beside the actor's projected head. The map and floating layers share viewport coordinates.
function positionCard(){
  if(!landscape.matches||!card.classList.contains('open'))return;
  const sceneBox=el('scene').getBoundingClientRect(),head=visual?.projectActor?.(selected);
  const hud=document.querySelector('.masthead').getBoundingClientRect();
  const party=el('roster').getBoundingClientRect();
  const minX=hud.left,maxX=Math.max(minX,hud.right-card.offsetWidth);
  const minY=hud.bottom+5,maxY=Math.max(minY,party.top-card.offsetHeight-9);
  const headX=sceneBox.left+(head?.x??sceneBox.width/2),headY=sceneBox.top+(head?.y??sceneBox.height/2);
  const toRight=headX+card.offsetWidth+16<=hud.right||headX<sceneBox.width/2;
  const wantedX=toRight?headX+15:headX-card.offsetWidth-15;
  const clampedX=Math.min(maxX,Math.max(minX,wantedX)),clampedY=Math.min(maxY,Math.max(minY,headY-card.offsetHeight*.35));
  card.style.transform='translate('+Math.round(clampedX)+'px,'+Math.round(clampedY)+'px)';
  card.style.setProperty('--arrow-y',Math.min(card.offsetHeight-9,Math.max(9,headY-clampedY))+'px');
  card.dataset.side=toRight?'right':'left';
  card.dataset.detached=String(!head||Math.abs(clampedX-wantedX)>25);
}
el('command-close').onclick=()=>{dismissCard();rosterNodes[selected]?.focus({preventScroll:true});};
el('menu-open').onclick=()=>{
  const open=el('menu-open').getAttribute('aria-expanded')!=='true';
  dismissCard();dismissBook();setCameraMenu(open);
};
// 장면에서 건물을 누르면: 시장 -> 시장 시트, 내 본가 -> 본가 시트, 내 생산 건물·공사 중인 건물 -> 건물 시트, 그 밖 -> 장소 패널
function sheetKind(id){
  if(marketIds().includes(id))return 'market';
  const b=game.buildings[id];
  if(!b||game.properties[id]?.owner!=='player')return 'place';
  if(b.type==='home')return 'home';
  return typeOf(game,id)?.operation||b.works?'building':'place';
}
function openBuilding(id){
  following=null;visual?.focusPlace?.(id);
  const kind=sheetKind(id);inspectedPlace=id;
  if(openPocket===kind&&dialog.open)renderPocket();else openBook(kind);
  persist();
}
const sheetContext={issue:(...a)=>issue(...a),manageWorkshop:(...a)=>manageWorkshop(...a),manageRoute:(...a)=>manageRoute(...a),
  selectPerson:id=>{dismissBook();selectPerson(id);},openBuilding:id=>openBuilding(id),notify:(text,error)=>notify(text,error)};
const marketContext={issue:(...a)=>issue(...a),notify:(text,error)=>notify(text,error),refresh:()=>renderPocket(),
  chooseMarket:id=>{inspectedMarket=id;renderPocket();}};
// 하단 시장 버튼: 선택 인물에게 가장 가까운 시장(없으면 첫 시장)
function nearestMarket(){
  const a=actor(selected),ids=marketIds();
  if(!a||!Number.isFinite(a.x))return ids[0];
  return ids.reduce((best,id)=>Math.abs(places[id].x-a.x)<Math.abs(places[best].x-a.x)?id:best,ids[0]);
}
function pick(hit,button){
  if(!hit)return;
  setCameraMenu(false);
  if(hit.type==='place'&&button!==2){
    const kind=sheetKind(hit.id);
    const same=openPocket===kind&&inspectedPlace===hit.id;
    inspectedPlace=hit.id;if(kind==='market')inspectedMarket=hit.id;
    if(same||openPocket!==kind)openBook(kind);
    else renderPocket();
    return;
  }
  if(openPocket){
    dismissBook();
    if(hit.type==='ground'&&button!==2)return;
  }
  // 세로: 명령 시트가 열려 있으면 빈 곳 누름은 시트만 닫는다.
  if(!landscape.matches&&card.classList.contains('open')&&hit.type==='ground'&&button!==2){dismissCard();return;}
  if(hit.type==='actor'&&button!==2){selectPerson(hit.id);return;}
  if(hit.type==='place')issue('move',hit.id);
  else if(Number.isFinite(hit.x)&&Number.isFinite(hit.z))issue('move',{x:hit.x,z:hit.z});
}
el('go').onclick=()=>issue('move',el('destination').value);
el('follow').onclick=()=>{
  following=following===selected?null:selected;
  {dismissCard();notify(following?actor(selected).name+' 따라가기':'인물 따라가기 해제');}
  renderHUD();
};
// 승계를 기다리거나 가문이 끊긴 동안은 시간을 재개할 수 없다.
const timeLocked=()=>{const f=game.families.player;return Boolean(f.succession)||Number.isFinite(f.extinct);};
function setSpeed(n){
  if (hasSaveConflict()||timeLocked()) return;
  if(n>0)lastSpeed=n;
  game.speed=n;renderHUD();persist();
}
el('pause').onclick=()=>setSpeed(game.speed?0:lastSpeed);
document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setSpeed(Number(b.dataset.speed)));
document.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>{
  following=null;dismissCard();setCameraMenu(false);
  visual?.focusPlace?.(button.dataset.view);renderHUD();persist();
});
const cameras={
  reset:()=>{following=null;visual?.reset();renderHUD();},left:()=>visual?.rotate(-Math.PI/8),
  right:()=>visual?.rotate(Math.PI/8),zoomIn:()=>visual?.zoom(1.18),zoomOut:()=>visual?.zoom(1/1.18)
};
document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>{setCameraMenu(false);cameras[b.dataset.camera]();});
const actionIcon={produce:'make',haul:'load',sell:'sell',buy:'buy',labor:'hand',contract:'book',cancel:'close',produceMax:'make',haulBark:'load',startOpportunity:'book',claimPlot:'flag',meetClient:'hand'};
const actionKey=c=>c.id+(c.target===undefined?'':JSON.stringify(c.target));
function updateActions(){
  const choices=options(game,selected);
  const wanted=new Set(choices.map(actionKey));
  for(const [key,parts] of actionNodes){
    if(!wanted.has(key)){parts.button.remove();actionNodes.delete(key);}
  }
  let note=el('rival-note');
  if(!choices.length){
    if(!note){note=document.createElement('p');note.id='rival-note';note.className='rival-note';el('actions').append(note);}
    note.textContent=actor(selected)?.family!=='player'?'박 가문 지물전의 사람입니다. 이웃 지물전이 시전에 종이를 풀면 한지 시세가 달라집니다.'
      :timeLocked()?'새 가주를 정하거나 새 게임을 열어야 합니다.':appearance(game,actor(selected)).scale<1?'아직 어려서 지시를 내릴 수 없습니다. 가문 패널에서 교육과 후계를 살필 수 있습니다.':'지금 내릴 수 있는 지시가 없습니다.';
  } else {note?.remove();}
  let primary=true;
  for(const c of choices){
    const key=actionKey(c);
    let parts=actionNodes.get(key);
    if(!parts){
      const button=document.createElement('button');button.type='button';button.className='action';button.dataset.action=c.id;
      if(c.target!==undefined)button.dataset.target=JSON.stringify(c.target);
      const copy=document.createElement('span'),title=document.createElement('strong'),desc=document.createElement('small');
      copy.className='action-copy';copy.append(title,desc);button.append(icon(actionIcon[c.id]||'flag'),copy,icon('arrowRight'));
      button.onclick=()=>issue(c.id,c.target);el('actions').append(button);parts={button,title,desc};actionNodes.set(key,parts);
    }
    parts.button.disabled=!c.enabled;parts.button.classList.toggle('primary',c.enabled&&primary);
    if(c.enabled)primary=false;
    parts.title.textContent=c.label;parts.desc.textContent=c.detail;
  }
}
let pauseState;
function renderHUD(){
  syncRoster();
  // 약속 사건이 끝나면 가주 일정 버튼을 거둔다. 체험 중에는 본편 복귀를 위해 남긴다.
  const showSchedule=!!mainSession||scheduleActive(game);
  for(const b of pocketButtons){if(b.dataset.pocket==='goal')b.hidden=!showSchedule;}
  if(!showSchedule&&openPocket==='goal'&&!dialog.open)openPocket=null;
  const t=clock(game),a=actor(selected),av=view(selected);
  const region=districtName(visual?.getFocusX?.()??0);
  const regionLabel=region==='한성'?['漢城府','운종가','한성부 · 운종가']:region==='양주'?['楊州','양주 장터','양주 · 장터']:['街路','고을길','한성 · 양주 사이'];
  el('district-brand').textContent=regionLabel[2]+(mainSession?' · 체험':'');el('district-seal').textContent=regionLabel[0];el('district-name').textContent=regionLabel[1];
  document.querySelector('[data-view="home"]').setAttribute('aria-pressed',String(region==='한성'));
  document.querySelector('[data-view="yangju"]').setAttribute('aria-pressed',String(region==='양주'));
  el('time').textContent=t.text;el('year').textContent=yearText(game);el('day').textContent=t.day+'일째';
  const paused=game.speed===0;
  if(paused!==pauseState){
    const b=el('pause'),name=paused?'시간 재개':'일시정지';b.replaceChildren(icon(paused?'play':'pause'));
    b.dataset.tip=name+' (스페이스)';b.removeAttribute('title');b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(paused));pauseState=paused;
  }
  el('pause-badge').hidden=!paused;
  document.querySelectorAll('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(game.speed===Number(b.dataset.speed))));
  const {crafted,delivered,sold}=game.counters;
  const head=playerHead(),crafter=byJob('crafter')??head,hauler=byJob('hauler')??head;
  const completed=[crafted>0,delivered>0,sold>0].filter(Boolean).length;
  el('goal-count').textContent=completed+' / 3';
  let goal='공방 건물을 눌러 도제 '+crafter.name+'를 고르고 한 번 뜨기 또는 최대 생산을 지시하세요.';
  if(completed===0&&['toCraft','craft'].includes(view(crafter.id).task))goal='도제가 일하는 동안 가주를 종로 시전으로 보내세요.';
  if(completed===1)goal=view(hauler.id).task==='delivery'?'짐꾼이 시전으로 향합니다. 가주를 시전에 보내세요.':'공방 건물에서 짐꾼 '+hauler.name+'에게 한지 운송을 지시하세요.';
  if(completed===2)goal=head.at==='market'?'시전에 도착한 가주를 선택해 한지를 판매하세요.':'가주 '+head.name+'을 종로 시전으로 보내 한지를 판매하세요.';
  if(completed===3)goal='첫 거래를 성사시켰습니다. 공방을 계속 운영해 보세요.';
  if(game.mandates.workshop?.enabled&&completed<3)goal='공방을 위임했습니다. 공방 건물 시트에서 다음 운송과 판매를 확인하세요.';
  el('goal-text').textContent=goal;
  [...el('goal-track').children].forEach((v,i)=>v.classList.toggle('done',i<completed));
  for(const [key] of resources)resourceValues[key].nodeValue=String(amountOf(key));
  for(const [key,b] of Object.entries(rosterNodes)){
    const person=actor(key),pv=view(key);
    // 바뀐 값만 DOM에 쓴다(roster 58개 기준).
    const sig=(key===selected)+'|'+pv.mode+'|'+pv.action;
    if(b._sig===sig)continue;b._sig=sig;
    b.setAttribute('aria-pressed',String(key===selected));
    b.dataset.mode=pv.mode;b.dataset.tip=person.name+' · '+person.role+' · '+pv.action;
  }
  if(portraitId!==selected){el('active-portrait').src='./portraits/'+portraitOf(a)+'.webp';portraitId=selected;}
  el('actor-role').textContent=a.role;el('actor-name').textContent=a.name;
  el('actor-status').textContent=(a.at?places[a.at].name:districtName(a.x))+' · '+av.action+(av.cargo?' · '+(av.cargoItem==='bark'?'닥 '+av.cargo+'묶음':'한지 '+av.cargo+'장'):'')+(av.batchesLeft>1?' · 남은 작업 '+av.batchesLeft+'회':'')+(av.mode==='work'?' · '+Math.ceil(av.remaining)+'초':'')+(a.wage!==undefined?' · 일급 '+a.wage+'말'+(a.owed>0?' · 밀린 품삯 '+a.owed+'말':''):'');
  el('work-meter').hidden=av.mode!=='work'||!av.duration;
  if(!el('work-meter').hidden)el('work-meter').firstElementChild.style.width=(100*(1-av.remaining/av.duration))+'%';
  el('follow').setAttribute('aria-pressed',String(following===selected));
  el('travel').hidden=a.family!=='player';
  const busy=!['idle','waitPaper','move'].includes(av.task);el('go').disabled=busy;el('go').dataset.tip=busy?'맡은 일을 마치면 이동할 수 있습니다.':'선택한 인물을 보냅니다.';
  updateActions();
  if(game.log.length){
    el('news-time').textContent=clock({time:game.log[0].time}).text;
    el('news-text').textContent=logLine(game,game.log[0].text);
  }
  if(openPocket&&openPocket!=='help')renderPocket();
  syncSuccession();
}
// 승계 창·단절 화면: 가문 상태가 있는 동안 닫을 수 없는 모달로 띄운다.
const successionDialog=el('succession-dialog'),extinctDialog=el('extinct-dialog');
let successionKey=null,extinctShown=false;
for(const d of [successionDialog,extinctDialog]){d.tabIndex=-1;d.addEventListener('cancel',e=>e.preventDefault());}
function startNewGame(){
  game=fresh();checkpoint=null;mainSession=null;following=null;lastSpeed=1;
  selected=playerHead().id;portraitId=null;rosterKey='';
  extinctDialog.close();extinctShown=false;
  persist();renderHUD();notify('새 가문을 열었습니다.');
}
function syncSuccession(){
  const key=successionSignature(game);
  if(key!==successionKey){
    successionKey=key;
    if(key){
      dismissBook();dismissCard();setCameraMenu(false);
      renderSuccession(successionDialog,game,id=>{
        const r=chooseSuccessor(game,id);
        notify(r.message,!r.ok);
        if(r.ok){lastSpeed=game.speed||1;selected=playerHead().id;portraitId=null;following=null;persist();}
        renderHUD();
      });
      if(!successionDialog.open){successionDialog.showModal();successionDialog.focus();}   // 첫 버튼에 초점이 가면 스페이스가 후보를 골라 버린다
    }else if(successionDialog.open)successionDialog.close();
  }
  const extinct=Number.isFinite(game.families.player.extinct);
  if(extinct&&!extinctShown){
    extinctShown=true;dismissBook();dismissCard();
    renderExtinct(extinctDialog,game,startNewGame);
    if(!extinctDialog.open){extinctDialog.showModal();extinctDialog.focus();}
  }else if(!extinct&&extinctShown){extinctShown=false;if(extinctDialog.open)extinctDialog.close();}
}
function renderPocket(){
  const which=openPocket,content=el('dialog-content');
  if(which==='place'){
    el('dialog-title').textContent=placeLabel(game,inspectedPlace);
    renderPlacePanel(content,game,inspectedPlace,selected,(order,target)=>{
      if(order==='goal'){openBook(order);return;}
      if(order==='move'){dismissBook();issue('move',inspectedPlace);return;}
      issue(order,target);
    });return;
  }
  if(which==='family'){
    el('dialog-title').textContent=game.families.player.name;
    const sig='family|'+familySignature(game);
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderFamilyPanel(content,game,(id,target)=>{const head=headOf(game,'player');if(head)issue(id,target,head.id);},id=>{dismissBook();selectPerson(id);});return;
  }
  if(which==='settings'){
    el('dialog-title').textContent='설정';
    const sig='settings|'+game.settings.yearsPerDay;
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderSettingsPanel(content,game,n=>{const r=setYearsPerDay(game,n);notify(r.message,!r.ok);if(r.ok)persist();pocketSignature='';renderHUD();});return;
  }
  if(which==='building'){
    el('dialog-title').textContent='건물';
    renderBuildingSheet(content,game,inspectedPlace,sheetContext);return;
  }
  if(which==='home'){
    el('dialog-title').textContent='가문';
    renderHomeSheet(content,game,inspectedPlace,sheetContext);return;
  }
  if(which==='buildings'){
    el('dialog-title').textContent='내 건물';
    renderBuildingList(content,game,sheetContext);return;
  }
  if(which==='market'){
    el('dialog-title').textContent='시장';
    renderMarketSheet(content,game,inspectedMarket,selected,marketContext);return;
  }
  if(which==='goal'){
    el('dialog-title').textContent=mainSession?'가주 일정 · 다른 선택 체험':'가주 일정';
    renderSchedule(content,game,scheduleAction,{rehearsal:!!mainSession,canReplay:!!checkpoint});return;
  }
  const firstLog=game.log[0];
  const signatures={log:firstLog?.time+'|'+firstLog?.text,help:'help'};
  const signature=which+'|'+signatures[which];
  if(signature===pocketSignature)return;
  pocketSignature=signature;
  content.replaceChildren();
  if(which==='help'){
    el('dialog-title').textContent='한성과 양주 오가기';
    for(const text of [
      '1600년 한성. 종로 지물전에서 가족과 일꾼을 지휘해 첫 한 짐을 팔아 보세요.',
      '아래 초상은 가족입니다. 내 공방을 누르면 건물 시트가 열려 직원 · 생산 · 선반 재고 · 운영 · 수레를 한 곳에서 봅니다. 본가를 누르면 금고와 가족, 시장에서 출발하는 수레가 나옵니다. 다른 건물은 소유 가문과 재고를 보여 줍니다. 길을 눌러 이동하고, 마우스 오른쪽 버튼은 바로 이동입니다.',
      '공방 시트의 생산 버튼은 한 번 뜨기와 현재 닥으로 가능한 최대 생산입니다. 한 번에 닥 1묶음을 써서 한지 4장을 뜹니다. 아이콘을 길게 누르면 설명이 나옵니다.',
      '윤서진을 종로 시전에 보내 닥을 매입하세요. 돌석에게 닥 인수·운송을 맡겨 공방에 내려놓으면 다음 생산에 쓸 수 있습니다.',
      '공방 시트에서 위임을 켜면 분이가 생산하고 돌석이 운송·대리 판매합니다. 운영 예산을 넣어 두면 돌석이 장터에서 닥도 사 옵니다. 직원에게 직접 지시하면 위임이 멈춥니다.',
      '가주 일정의 두 약속을 열면 양주 빈터와 종로 거래처가 같은 시각에 접수합니다. 가주가 도착하면 일정에서 매입 또는 면담을 신청하세요.',
      '인물의 이동 지시에서 양주 장터를 선택해 보내세요. 한성을 비운 동안에도 공방과 운송은 이어집니다. 시점의 한성·양주 버튼은 지도만 옮깁니다.',
      '하단 내 건물에서 건물 카드를 누르면 그 건물로 이동해 시트를 엽니다. 카드의 점은 공사 중 · 일하는 중 · 재료 없음 · 쉬는 중입니다. 운송을 멈추면 짐은 돌석에게 남고, 한지 운송 재개로 남은 한지를 시전에 가져갑니다.',
      '지도를 끌어 시점을 옮기고, 휠이나 두 손가락으로 확대하세요. 시점 버튼으로 회전하고, 따라가기로 선택한 인물을 추적합니다.',
      '스페이스는 일시정지, 숫자 1–4는 인물 선택입니다. 정지 중에도 명령을 내릴 수 있고, 다른 탭으로 이동하면 시간이 멈춥니다. 진행 상황은 이 브라우저에 저장됩니다.'
    ]){const p=document.createElement('p');p.textContent=text;content.append(p);}
  }else{
    el('dialog-title').textContent='가문 일지';
    const list=document.createElement('ol');
    for(const entry of game.log){
      const li=document.createElement('li'),stamp=document.createElement('time'),t=clock({time:entry.time});
      stamp.textContent=t.day+'일 '+t.text;li.append(stamp,document.createTextNode(logLine(game,entry.text)));list.append(li);
    }content.append(list);
  }
}
function openBook(which){
  if(which===openPocket&&dialog.open){dismissBook();return;}
  dismissCard();setCameraMenu(false);openPocket=which;pocketSignature='';
  renderPocket();
  for(const b of pocketButtons)b.setAttribute('aria-expanded',String(b.dataset.pocket===which));
  if(!dialog.open)dialog.show();
}
pocketButtons.forEach(b=>b.onclick=()=>{setCameraMenu(false);if(b.dataset.pocket==='market'&&!(openPocket==='market'&&dialog.open))inspectedMarket=nearestMarket();openBook(b.dataset.pocket);});
el('help').onclick=()=>openBook('help');el('journal-open').onclick=()=>openBook('log');el('close').onclick=dismissBook;
dialog.addEventListener('close',()=>{if(!dialog.open)dismissBook();});
landscape.addEventListener('change',()=>{
  dismissBook();dismissCard();setCameraMenu(false);
  card.style.removeProperty('transform');
});
el('card-handle').onclick=()=>{dismissCard();};el('book-handle').onclick=dismissBook;
const chip=el('goal-chip');
chip.onclick=()=>{if(el('menu-goal').hidden)return;openBook('goal');};
chip.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chip.onclick();}};
el('book-dialog').onclick=e=>{if(e.target===el('book-dialog')){
  const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
}};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(card.classList.contains('open')||dialog.open||!el('menu-pop').hidden)){
    e.preventDefault();dismissCard();dismissBook();setCameraMenu(false);return;
  }
  if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||el('book-dialog').open||e.target.matches('input,select,textarea'))return;
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();if(!e.repeat)setSpeed(game.speed?0:lastSpeed);}
  const key=Number(e.key);if(key>=1&&key<=4)selectPerson(Object.keys(rosterNodes)[key-1]);
});

renderHUD();
if (familyStore.recovery) showSaveNotice('recovery', familyStore.recovery, saveBlocked);
persist();
try {
  const {createScene}=await import('./scene.js');
  visual=createScene(el('scene'),{onPick:pick,onPan:()=>{if(following){following=null;renderHUD();}}});
} catch(err) {
  console.warn('3D 장면 초기화 실패',err);
  visual=makeRoadMap(el('scene'),pick,()=>{following=null;});
  el('map-hint').textContent='이 기기에서는 평면 지도로 표시합니다. 건물을 눌러 살피거나 길을 눌러 이동하세요.';
  notify('3D 화면을 열 수 없어 평면 지도로 시작합니다.');
}
if(trial||query.has('bench'))globalThis.hanseongBench={visual,game:()=>game};
if(savedView?.place==='yangju'&&!following)visual.focusPlace?.('yangju');
if(game.counters.crafted===0&&game.time<8&&el('toast').hidden){
  notify('공방 건물을 눌러 도제 분이에게 한 번 뜨기 또는 최대 생산을 지시하세요.');
}
let previous=0,lastHUD=0,lastSave=0;
function frame(now){
  if(!document.hidden){
    const dt=previous?Math.min((now-previous)/1000,.25):0;
    if (!saveBlocked) tick(game,dt*game.speed);
    visual.render({actors:game.people.map(p=>({...p,...view(p.id),...appearance(game,p)})),selectedId:selected,followId:following,seconds:game.time,paused:!game.speed,meetingAvailable:opportunityEvent().startedAt!==null&&!opportunityEvent().closed&&!opportunityEvent().met,plotOwner:game.properties.plot.owner,buildings:game.buildings,hideActorLabel:landscape.matches&&card.classList.contains('open')});
    positionCard();
    if(now-lastHUD>200){renderHUD();lastHUD=now;}
    if(now-lastSave>3500){persist();lastSave=now;}
  }
  previous=now;requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange',()=>{previous=0;if(document.hidden)persist();});
window.addEventListener('pagehide',persist);
requestAnimationFrame(frame);
