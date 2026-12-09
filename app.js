import {browserSaveLock, openFamilyStore, slotOf} from './persistence.mjs';
import {makeRoadMap} from './road-map.js';
import {renownView, places, fresh, tick, command, options, price, clock, loadGame, districtName, held, carrying, personView, spots, headOf, workshopCommand, routeCommand, familyView, setYearsPerDay, chooseSuccessor, guideView, setGuide, markSeen, eventsView, isCore, hiddenPlaces, cardView, chooseCard, pendingLevels} from './simulation.mjs';

import {packLine} from './goods-view.mjs';
import {renderBuildingSheet, renderHomeSheet, renderBuildingList} from './building-panel.js';
import {interiorKind, interiorStock, interiorPoses, interiorBand} from './interior-view.mjs';
import {renderStaffPanel} from './staff-panel.js';
import {nextStep} from './core-goal.mjs';
import {counterFrame,lastVisitor} from './counter-visitors.mjs';
import {typeOf} from './engine/buildings.mjs';
import {carried} from './engine/steps.mjs';
import {items} from './data/items.mjs';
import {renderMarketSheet,marketIds} from './market-sheet.js';
import {createActionBar,slotsFor} from './action-bar.js';
import {logLine, yearText, calendarText, coreYear, appearance} from './screen.mjs';
import {coin, coinWords} from './engine/money.mjs';
import {marketOpen} from './engine/time.mjs';
import {renderFamilyPanel, familySignature} from './family-panel.js';
import {renderOfficePanel, officeSignature} from './office-panel.js';
import {renderCourtPanel, courtSignature} from './court-panel.js';
import {caseSnapshot, quarrelPeople} from './court-view.mjs';
import {renderSettingsPanel} from './settings-panel.js';
import {createSound} from './sound.js';
import {createDayBook} from './dusk-view.mjs';
import {createDuskCard} from './dusk-card.js';
import {starRow,cardsFor,createStarWatch} from './renown-view.mjs';
import {createUnlockCard} from './unlock-card.js';
import {createEventCard} from './event-card.js';
import {createPersonCard} from './person-card.js';
import {createLevelCard} from './levelup-card.js';
import {createHireSheet} from './hire-sheet.js';
import {createUpgradeSheet} from './upgrade-sheet.js';
import {createBuildSheet} from './build-sheet.js';
import {buildSheet} from './build-view.mjs';
import {createOriginSheet} from './origin-sheet.js';
import {createTutorial} from './tutorial.js';
import {startTutorial} from './tutorial.mjs';
import {upgradeTree} from './upgrade-view.mjs';
import {personCard,levelCard,hireCards} from './person-view.mjs';
import {cardText,orderChip} from './event-card-view.mjs';
import {soundSnapshot,newLogLines,soundCues,clickCue} from './sound-cues.mjs';
import {loadSoundSettings,saveSoundSettings} from './persistence.mjs';
import {renderGuidePanel,guideSignature} from './guide-panel.js';
import {goalBox,boxSignature,hintPocket,panelTip} from './guide-view.mjs';
import {renderSuccession, renderExtinct, successionSignature} from './succession-panel.js';
import {renderSchedule} from './schedule-panel.js';
import {scheduleActive} from './opportunity.mjs';
import {renderPlacePanel,placeLabel} from './place-panel.js';
import {icon,installIcons,itemIcon,itemGlyph,setFace} from './icons.js';
import {installTooltips} from './tooltip.js';
import {createFloaters} from './floats.js';
import {neighbors} from './data/neighbors.mjs';
import {createPulse,crowdSize} from './market-pulse.mjs';

const el = id => document.getElementById(id);
const neighborTown = id => neighbors.find(n => n.id === id)?.town ?? null;
installIcons();installTooltips();

// 기본은 핵심 모드(C-1). URL에 ?full 이 있으면 전체 게임이다. 모드마다 저장 칸이 따로다.
const query = new URLSearchParams(location.search);
const entryMode = query.has('full') ? 'full' : 'core';
const familyStore = openFamilyStore(() => globalThis.localStorage, browserSaveLock(), entryMode);
let {game, view:savedView, checkpoint} = familyStore.loaded;
let saveBlocked = familyStore.frozen;
// 성능 측정용(?scenario=stress): 저장하지 않는 새 판, 모든 공방 위임. ?speed=n 으로 배속.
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
// E-6 출신 화면: core로 열었는데 저장이 없어 새 판이면 게임을 멈춘 채 먼저 띄운다. ?bench 는 건너뛴다(?origins 를 더하면 띄운다). ?full·trial은 없다.
let introOrigin = isCore(game) && !trial && familyStore.isNew && !familyStore.frozen && (!query.has('bench') || query.has('origins'));
if (introOrigin) game.speed = 0;
const core = isCore(game);   // 핵심 모드: 관직·송사·길잡이·양주 등을 화면에서 숨긴다
document.body.dataset.mode = core ? 'core' : 'full';
const pulse=core?createPulse():null,reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');   // C-2 살아 있는 시장(아래 marketLife)
const dayBook=core?createDayBook():null,starWatch=core?createStarWatch():null;
let seenDump=0;
let saveNotice = '', mainSession = null;
const actor = id => game.people.find(a => a.id===id);
const view = id => personView(game,id);
const byJob = as => game.people.find(p => p.job?.as===as&&p.job.place==='workshop');
// 가주가 없을 때(승계 대기·단절)는 살아 있는 가족, 그마저 없으면 첫 인물.
const playerHead = () => headOf(game,'player')??game.people.find(p=>p.family==='player')??game.people[0];
import {portraitKeyOf as portraitOf, portraitSrc} from './art.mjs';
const opportunityEvent = () => game.events.yangjuAppointment;
let selected=actor(savedView?.selected)?savedView.selected:(byJob('crafter')??playerHead()).id;
let following=actor(savedView?.following)?savedView.following:null;
let lastSpeed=game.speed||1, visual, toastTimer;
let soundSettings=loadSoundSettings();
const sound=createSound({getSettings:()=>soundSettings});
for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>sound.unlock(),{once:true,capture:true});
let lastClick=0;
document.addEventListener('click',event=>{
  if(!event.target.closest?.('button'))return;
  const t=performance.now();if(t-lastClick<60)return;lastClick=t;sound.play(clickCue);
},true);

const landscape=matchMedia('(orientation: landscape)');
const dialog=el('book-dialog');
document.body.append(el('toast'));   // 시트(book-dialog)보다 위에 보이도록 body 직속으로
if(isCore(game)){dialog.dataset.core='true';const c=el('close');c.append(' 닫기');}
let pendingMove=null,currentStep=null,floaters=null,guideGame=null,guideSec=-1,guideDirty=false,guideSig='',guideBox=null,guideLocked=false,stepSig='null',tipTimer=0;
const brawlUntil=new Map();let caseGame=null,prevCase=null;   // 6-4: 새 다툼 사건의 두 인물을 1초 흔든다(게임 시각)
const barOpen=()=>!el('action-bar').hidden;
const pocketButtons=[...document.querySelectorAll('[data-pocket]')];
// 핵심 모드(C-1): 하단 메뉴는 시장·금고(본가 시트) 둘뿐이다. 길잡이 목표 상자·양주 보기도 숨긴다. 코드와 시트는 그대로 둔다.
if(core){
  for(const b of document.querySelectorAll('.pocket-bar [data-pocket]'))b.hidden=!['market','home','staff'].includes(b.dataset.pocket);
  // 하단 세 번째 버튼 ⋯(C-2): 설정·소리와 시점 초기화만 남긴다(도움·일정은 길잡이용이라 숨김).
  document.querySelector('#menu-pop [data-pocket="help"]').hidden=true;
  el('goal-chip').hidden=true;el('view-yangju').hidden=true;
}
let openPocket=null,pocketSignature='', inspectedPlace=null, inspectedMarket=null;
const rosterNodes = {}, resourceValues = {};
// 명단은 가족(p.kin)과 아직 일이 없는 고용 일꾼(7-8: 건물 시트에 없어 장면에서 겹친 가주 곁에 서 있는 그를 누를 수 없었다). 직무가 있는 직원은 건물 시트, 경쟁 상인은 장면에서 눌러 고른다. 가족이 바뀌면 다시 만든다.
// 4.6-8: 기다리는·뺀 성인은 명단에서 빠진다(가족 패널에만). 아이는 그대로.
const isFamily=p=>p.family==='player'&&(p.kin?(p.kin.seat==='in'||appearance(game,p).scale<1):p.wage!==undefined&&!p.job);
let rosterKey='';
function buildRoster(){
  for(const k of Object.keys(rosterNodes))delete rosterNodes[k];
  el('roster').replaceChildren();
  for(const person of game.people.filter(isFamily)){
    const id=person.id;
    const b=document.createElement('button');b.type='button';b.className='person';b.dataset.person=id;
    b.dataset.tip=person.name+' · '+person.role;b.setAttribute('aria-label',b.dataset.tip+' 선택');
    b.setAttribute('aria-expanded','false');
    const img=setFace(document.createElement('img'),portraitOf(person));
    const label=document.createElement('span');label.textContent=person.role;
    b.append(img,label);b.onclick=()=>{const again=core&&id===selected&&!el('action-bar').hidden;selectPerson(id);if(again)personDialog?.show(id);};b.setAttribute('aria-controls','action-bar');
    el('roster').append(b);rosterNodes[id]=b;
  }
  rosterKey=rosterKeyOf();
}
// 7-8: 역할 글자와 초상도 키에 넣는다(대를 이으면 같은 사람의 이름표가 "자녀"에서 "가주"로 바뀌어야 하는데 명단이 옛 이름표를 그대로 보였다).
const rosterKeyOf=()=>game.people.filter(isFamily).map(p=>p.id+':'+p.role+':'+portraitOf(p)).join();
function syncRoster(){
  const key=rosterKeyOf();
  if(key===rosterKey)return;
  if(!actor(selected)){selected=playerHead().id;}
  if(following&&!actor(following))following=null;
  buildRoster();
}
buildRoster();
const amountOf=key=>key==='grain'?(core?coinWords(game.families.player.purse):game.families.player.purse):key==='price'&&core?coinWords(price(game)):key==='bark'?held(game,spots.shopBark):key==='paper'?held(game,spots.shopPaper):key==='stock'?held(game,spots.stallPaper):price(game);
const resources=[
  ['grain','가산',core?'냥·푼':'말','grain'],['bark','닥 재료','묶음',itemIcon('bark')],['paper','공방 한지','장',itemIcon('paper')],
  ['stock','시전 한지','장','stall'],['price','한지 시세',core?'한 장 값':'말/장','price']
];
for(const [key,title,unit,image] of resources){
  const block=document.createElement('div');block.className='resource';block.dataset.tip=title+' · '+unit;block.setAttribute('role','group');block.setAttribute('aria-label',title+' ('+unit+')');
  const big=document.createElement('b'),value=document.createTextNode('0');
  big.append(value);block.append(icon(image),big);el('inventory').append(block);resourceValues[key]=value;
}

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
  dismissBar();
  el('save-state').textContent = '다른 탭의 저장 기록이 있습니다';
  showSaveNotice('conflict', '다른 탭에 새 기록이 있어 이 탭을 일시정지했습니다.', true);
}
function persist(){
  if(trial || mainSession || introOrigin || hasSaveConflict())return;   // 출신을 고르기 전 새 판은 저장하지 않는다(E-6)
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
  if (event.key === slotOf(entryMode) || event.key === null) hasSaveConflict();
});
function issue(id,target,person=selected){
  if (hasSaveConflict()) return {ok:false,message:'저장 충돌'};
  const before=id==='startOpportunity'&&!mainSession?JSON.stringify(game):null;
  const who=actor(person).name;
  const result=command(game,person,id,target);guideDirty=true;
  notify(who+' · '+result.message,!result.ok);
  if(result.ok){
    if(before)checkpoint=before;
    if(id==='move'&&typeof target==='string'&&actor(person)&&Math.abs(actor(person).x-places[target].x)>40) following=person;
    // 짐꾼 심부름(core): 건물 안에서 눌러도 밖으로 나와 짐꾼을 따라간다(시전까지 가서 팔고 사는 모습이 보이게).
    if(core&&(id==='sellRun'||id==='fetchSupply')){if(insideId)leavePlace();following=person;const a=actor(person);if(a&&Number.isFinite(a.x))visual?.closeUp?.(a.x,a.z,2.2);}
    persist();pendingMove=null;
    if(id==='startOpportunity'&&openPocket!=='goal')openBook('goal');
  }
  renderHUD();
  return result;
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
    game=branch;soundPrev=null;selected=playerHead().id;following=selected;lastSpeed=game.speed||1;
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
function dismissBar(){
  pendingMove=null;
  el('action-bar').hidden=true;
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
  openPocket=null;pocketSignature='';marketContext.pick=false;
  for(const button of pocketButtons)button.setAttribute('aria-expanded','false');
}
function selectPerson(id){
  if(!actor(id))return;
  if(id!==selected)pendingMove=null;
  selected=id;
  if(following)following=id;
  dismissBook();setCameraMenu(false);
  if(landscape.matches&&visual?.projectActor&&!visual.projectActor(id))following=id;
  el('action-bar').hidden=false;
  for(const [key,b] of Object.entries(rosterNodes))b.setAttribute('aria-expanded',String(id===key));
  renderHUD();
}
el('menu-open').onclick=()=>{
  const open=el('menu-open').getAttribute('aria-expanded')!=='true';
  dismissBar();dismissBook();setCameraMenu(open);
};
// 장면에서 건물을 누르면: 시장 -> 시장 시트, 내 본가 -> 본가 시트, 내 생산 건물·공사 중인 건물 -> 건물 시트, 그 밖 -> 장소 패널
function sheetKind(id){
  if(marketIds(game).includes(id))return 'market';
  const b=game.buildings[id];
  if(!b||game.properties[id]?.owner!=='player')return 'place';
  if(b.type==='home')return 'home';
  return typeOf(game,id)?.operation||typeOf(game,id)?.counterGoods||b.works?'building':'place';   // 좌판(E-6)도 판매 칸 시트
}
function openBuilding(id){
  following=null;visual?.focusPlace?.(id);
  const kind=sheetKind(id);inspectedPlace=id;
  if(openPocket===kind&&dialog.open)renderPocket();else openBook(kind);
  persist();
}
const sheetContext={openUpgrades:id=>upgradeSheet?.show(id),issue:(...a)=>issue(...a),manageWorkshop:(...a)=>manageWorkshop(...a),manageRoute:(...a)=>manageRoute(...a),
  selected:()=>selected,selectPerson:id=>{dismissBook();selectPerson(id);},openBuilding:id=>openBuilding(id),notify:(text,error)=>notify(text,error)};
// pick: 행동 바 "선물"이 시트로 넘어왔을 때(이웃 줄을 눌러 대상 고르기), focus: 장면에서 누른 이웃 id(시트가 한 번 읽는다)
const marketContext={issue:(...a)=>issue(...a),notify:(text,error)=>notify(text,error),refresh:()=>renderPocket(),
  chooseMarket:id=>{inspectedMarket=id;renderPocket();},pick:false,focus:null,openOffices:()=>openBook('office'),pulse};
// 장면의 이웃 장식 인물을 눌렀을 때: 그 고을 시장 시트의 그 이웃 칸을 연다.
function openNeighbor(id,town){
  const market=marketIds(game).find(m=>places[m].town===town)??nearestMarket();
  pendingMove=null;marketContext.pick=false;marketContext.focus=id;inspectedMarket=market;
  if(openPocket==='market'&&dialog.open)renderPocket();else openBook('market');
}
function openShop(){
  const a=actor(selected);
  marketContext.pick=false;marketContext.focus=null;
  inspectedMarket=a&&marketIds(game).includes(a.at)?a.at:nearestMarket();
  dismissBar();
  if(openPocket==='market'&&dialog.open)renderPocket();else openBook('market');
}
function pickGift(){
  const a=actor(selected);
  marketContext.pick=true;marketContext.focus=null;
  inspectedMarket=a&&marketIds(game).includes(a.at)?a.at:nearestMarket();
  dismissBar();
  if(openPocket==='market'&&dialog.open)renderPocket();else openBook('market');
}
// 하단 시장 버튼: 선택 인물에게 가장 가까운 시장(없으면 첫 시장)
function nearestMarket(){
  const a=actor(selected),ids=marketIds(game);
  if(!a||!Number.isFinite(a.x))return ids[0];
  return ids.reduce((best,id)=>Math.abs(places[id].x-a.x)<Math.abs(places[best].x-a.x)?id:best,ids[0]);
}
function showPlace(id){
  const kind=sheetKind(id);
  const same=openPocket===kind&&inspectedPlace===id;
  inspectedPlace=id;if(kind==='market')inspectedMarket=id;
  if(same||openPocket!==kind)openBook(kind);
  else renderPocket();
}
// 건물 내부 보기(C-7, 핵심 모드만): 건물을 누르면 시트 대신 단면 내부로 들어간다. 아래 띠 = 큰 버튼(공방) 또는 시트 열기 + 나오기.
let insideId=null;
const canEnter=id=>core&&Boolean(visual?.enter)&&Boolean(interiorKind(game,id));
function openPlace(id){if(core&&buildSheet(game,id)){dismissBar();openBuild(id);return;}if(canEnter(id))enterPlace(id);else showPlace(id);}
function enterPlace(id){
  if(!canEnter(id)){showPlace(id);return;}   // 내부가 없는 곳(좌판 등)은 시트로: 들어가면 나오기 띠가 없어 갇힌다
  following=null;dismissBook();dismissBar();setCameraMenu(false);
  // 가로 화면은 띠가 오른쪽 기둥(interior.css)이라 그만큼 건물을 왼쪽으로 민다.
  const side=landscape.matches?Math.min(340,innerWidth*.42)/Math.max(1,el('scene').clientWidth):0;
  if(!visual.enter(id,interiorKind(game,id),game.buildings[id].level,{side,upgrades:interiorStock(game,id)?.upgrades??[],style:game.buildings[id].type})){showPlace(id);return;}
  insideId=id;document.body.dataset.inside=interiorKind(game,id);
  sound.play(clickCue);renderInterior();
}
function leavePlace(){
  if(!insideId)return;
  insideId=null;delete document.body.dataset.inside;
  visual?.leave?.();dismissBook();renderInterior();
}
function renderInterior(){
  const band=el('interior-bar');
  if(insideId&&visual?.insideId?.()!==insideId){insideId=null;delete document.body.dataset.inside;}   // 시점 초기화 등으로 장면이 먼저 나왔다
  const info=insideId?interiorBand(game,insideId):null;
  const hide=!info||dialog.open||(!landscape.matches&&barOpen());
  if(band.hidden!==hide)band.hidden=hide;
  if(!info)return;
  el('interior-title').textContent=info.name;
  const more=el('interior-more');more.textContent=info.open;more.dataset.sheet=info.sheet;
  const body=el('interior-body');
  if(info.kind==='workshop')renderBuildingSheet(body,game,insideId,sheetContext);
  else if(body.firstChild)body.replaceChildren();
  body.hidden=info.kind!=='workshop';
}
el('interior-exit').onclick=()=>leavePlace();
el('interior-more').onclick=()=>{
  const id=insideId,sheet=el('interior-more').dataset.sheet;if(!id)return;
  if(sheet==='market'){inspectedMarket=id;marketContext.pick=false;marketContext.focus=null;}
  inspectedPlace=id;openBook(sheet);renderInterior();
};
function pick(hit,button){
  if(!hit)return;
  setCameraMenu(false);
  if(insideId&&button!==2){
    // 안에서: 사람은 고르고, 같은 건물·빈 땅은 바만 닫고, 다른 건물은 그리로 들어간다.
    if(hit.type==='actor'){if(openPocket)dismissBook();selectPerson(hit.id);return;}
    if(hit.type==='place'&&hit.id!==insideId&&canEnter(hit.id)){enterPlace(hit.id);return;}
    if(openPocket)dismissBook();else dismissBar();
    renderInterior();return;
  }
  if(hit.type==='neighbor'&&button!==2){openNeighbor(hit.id,hit.town);return;}
  if(hit.type==='place'&&button!==2){
    // 행동 바가 열려 있고 명령할 수 있는 내 인물이면 시트 대신 "여기로 이동 / 건물 보기 / 취소"만 바에 올린다.
    if(barOpen()&&commandable()){pendingMove=hit.id;renderHUD();return;}
    pendingMove=null;
    openPlace(hit.id);
    return;
  }
  if(openPocket){
    dismissBook();
    if(hit.type==='ground'&&button!==2)return;
  }
  // 세로: 행동 바가 열려 있으면 빈 곳 누름은 바만 닫는다.
  if(!landscape.matches&&barOpen()&&hit.type==='ground'&&button!==2){dismissBar();return;}
  if(hit.type==='ground'&&button!==2)pendingMove=null;
  if(hit.type==='actor'&&button!==2){selectPerson(hit.id);return;}
  if(hit.type==='place')issue('move',hit.id);
  else if(Number.isFinite(hit.x)&&Number.isFinite(hit.z))issue('move',{x:hit.x,z:hit.z});
}
// 바에서 지금 선택 인물이 명령을 받을 수 있는가(내 가문·성인·승계 대기 아님)
function commandable(){
  const a=actor(selected);
  return Boolean(a)&&a.family==='player'&&!timeLocked()&&options(game,selected).length>0;
}
const actionBar=createActionBar(el('action-bar'),{
  issue:(id,target)=>issue(id,target),notify:(text,error)=>notify(text,error),
  pickGift:()=>pickGift(),shop:()=>openShop(),openHire:()=>hireSheet?.show(),info:()=>{if(core)personDialog?.show(selected);},openCourt:()=>openBook('court'),
  moveHere:()=>{const id=pendingMove;pendingMove=null;if(id)issue('move',id);},
  look:()=>{const id=pendingMove;pendingMove=null;if(id){dismissBar();openPlace(id);}},
  unpend:()=>{pendingMove=null;renderHUD();},
  follow:()=>{following=following===selected?null:selected;notify(following?actor(selected).name+' 따라가기':'인물 따라가기 해제');renderHUD();},
  close:()=>{dismissBar();rosterNodes[selected]?.focus({preventScroll:true});}
});
// 승계를 기다리거나 가문이 끊긴 동안은 시간을 재개할 수 없다.
const timeLocked=()=>{const f=game.families.player;return Boolean(f.succession)||Number.isFinite(f.extinct);};
function setSpeed(n){
  if (hasSaveConflict()||timeLocked()||introOrigin) return;
  if(n>0)lastSpeed=n;
  game.speed=n;renderHUD();persist();
}
const duskCard=core?createDuskCard({dialog:el('dusk-dialog'),icon,pause:()=>{const was=game.speed;setSpeed(0);return was;},resume:n=>setSpeed(n||lastSpeed||1),gong:()=>sound.play('gong')}):null;
const unlockCard=core?createUnlockCard({dialog:el('unlock-dialog'),icon,pause:()=>{const was=game.speed;setSpeed(0);return was;},resume:n=>setSpeed(n||lastSpeed||1),gong:()=>sound.play('gong'),blocked:()=>el('dusk-dialog').open||el('event-dialog').open||el('levelup-dialog').open||el('upgrade-dialog').open||el('build-dialog').open}):null;
const eventCard=core?createEventCard({dialog:el('event-dialog'),icon,pause:()=>{const was=game.speed;setSpeed(0);return was;},resume:n=>setSpeed(n||lastSpeed||1),bell:()=>sound.play('eventBell'),choose:c=>chooseCard(game,c),notify:(t,e)=>notify(t,e)}):null;
const pauseNow=()=>{const was=game.speed;setSpeed(0);return was;},resumeTo=n=>setSpeed(n||lastSpeed||1);
const personDialog=core?createPersonCard({dialog:el('person-dialog'),icon,pause:pauseNow,resume:resumeTo,view:id=>personCard(game,id)}):null;
const levelDialog=core?createLevelCard({dialog:el('levelup-dialog'),icon,pause:pauseNow,resume:resumeTo,gong:()=>sound.play('gong'),
  blocked:()=>el('dusk-dialog').open||el('event-dialog').open||el('unlock-dialog').open||el('person-dialog').open||el('hire-dialog').open||el('upgrade-dialog').open||el('build-dialog').open,
  view:()=>levelCard(game),choose:(person,pick)=>{const head=headOf(game,'player');const r=command(game,head.id,'levelUp',{person,pick});if(r.ok){persist();renderHUD();}return r;},notify:(t,e)=>notify(t,e)}):null;
const hireSheet=core?createHireSheet({dialog:el('hire-dialog'),icon,pause:pauseNow,resume:resumeTo,coin:n=>coin(game,n),notify:(t,e)=>notify(t,e),
  view:()=>{const opts=options(game,selected).filter(o=>o.id==='hire');return hireCards(game).map(c=>{const o=opts.find(x=>x.target?.candidate===c.i);
    return {...c,enabled:Boolean(o?.enabled),why:game.families.player.purse<c.wage?'일당을 낼 돈이 모자랍니다.':'가주가 시전 일꾼 시장에 서 있어야 합니다.'};});},
  hire:i=>issue('hire',{candidate:i})}):null;
const originSheet=core&&!trial?createOriginSheet({dialog:el('origin-dialog'),icon,start:opts=>startOrigin(opts)}):null;
// 고른 출신으로 새 판을 만들어 저장하고 페이지를 다시 연다(시나리오가 바뀌면 장소 이름·3D 모델이 바뀐다).
function startOrigin(opts){
  if(hasSaveConflict())return false;
  let next;
  try{next=fresh(undefined,'core',opts);}catch(err){notify('출신을 열지 못했습니다.',true);return false;}
  const head=headOf(next,'player')??next.people[0];
  return familyStore.save(next,{selected:head.id,following:null,place:'home'},null).then(result=>{
    if(result==='conflict'||result==='unavailable'||result==='invalid'||result==='blocked'){notify('새 가문을 저장하지 못했습니다.',true);return false;}
    startTutorial(globalThis.localStorage,next);   // E-9c: 새 판은 튜토리얼 처음부터(옛 저장은 기록이 없어 꺼진 채)
    introOrigin=false;game=next;location.reload();return true;
  });
}
const upgradeSheet=core?createUpgradeSheet({dialog:el('upgrade-dialog'),icon,pause:pauseNow,resume:resumeTo,notify:(t,e)=>notify(t,e),view:place=>upgradeTree(game,place),
  buy:(place,id)=>issue('buyUpgrade',{place,id},headOf(game,'player').id),raise:place=>issue('raiseTier',{place},headOf(game,'player').id)}):null;
const buildDialog=core?createBuildSheet({dialog:el('build-dialog'),icon,pause:pauseNow,resume:resumeTo,notify:(t,e)=>notify(t,e),view:(place,type)=>buildSheet(game,place,type),
  build:(place,type)=>issue('buildShop',{place,type},headOf(game,'player').id)}):null;
const openBuild=id=>buildDialog?.show(id,placed=>{if(canEnter(placed))enterPlace(placed);else showPlace(placed);});
// E-9c 튜토리얼: 건물 안 일꾼 칩·큰 버튼, 명단, 행동 바, 시장 시트를 가리킨다. help는 3D에서만 할 수 있는 일(들어가기·보내기·좌판 열기).
const tutorial=core&&!trial?createTutorial({core,getGame:()=>game,
  ui:()=>({selected,inside:insideId,sheet:dialog.open?openPocket:null,worker:document.querySelector('#interior-body .ws-chip[aria-pressed="true"]')?.dataset.worker??null}),
  run:h=>{if(h.act==='enter'){if(h.place)enterPlace(h.place);return;}
    if(h.act==='building'){if(insideId)leavePlace();openBuilding(h.place);return;}
    if(h.act==='move'&&h.who){if(insideId)leavePlace();selectPerson(h.who);issue('move',h.place,h.who);}},
  blocked:()=>['dusk-dialog','event-dialog','unlock-dialog','levelup-dialog','person-dialog','hire-dialog','upgrade-dialog','build-dialog','origin-dialog','succession-dialog','extinct-dialog'].some(id=>el(id).open)}):null;
el('pause').onclick=()=>setSpeed(game.speed?0:lastSpeed);
document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setSpeed(Number(b.dataset.speed)));
document.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>{
  following=null;dismissBar();setCameraMenu(false);
  visual?.focusPlace?.(button.dataset.view);renderHUD();persist();
});
const cameras={
  reset:()=>{following=null;visual?.reset();renderHUD();},left:()=>visual?.rotate(-Math.PI/8),
  right:()=>visual?.rotate(Math.PI/8),zoomIn:()=>visual?.zoom(1.18),zoomOut:()=>visual?.zoom(1/1.18)
};
document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>{setCameraMenu(false);cameras[b.dataset.camera]();});
// 시점 조작 열은 접어 둔다: 아이콘 하나만 보이고, 누르면 펼쳐지며 바깥을 누르면(또는 Esc) 접힌다.
function setCameraTools(open){
  el('camera-buttons').hidden=!open;
  el('camera-toggle').setAttribute('aria-expanded',String(open));
}
el('camera-toggle').onclick=()=>setCameraTools(el('camera-toggle').getAttribute('aria-expanded')!=='true');
document.addEventListener('pointerdown',event=>{
  if(el('camera-toggle').getAttribute('aria-expanded')==='true'&&!el('camera-tools').contains(event.target))setCameraTools(false);
},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape')setCameraTools(false);});
function renderBar(){
  if(!barOpen())return;
  const a=actor(selected),av=view(selected),place=a.at?places[a.at].name:districtName(a.x);
  const choices=options(game,selected);
  let note=null;
  if(!choices.length){
    note=a.family!=='player'?'박 가문 지물전의 사람입니다. 이웃 지물전이 시전에 종이를 풀면 한지 시세가 달라집니다.'
      :timeLocked()?'새 가주를 정하거나 새 게임을 열어야 합니다.':a.kin&&a.kin.seat!=='in'&&appearance(game,a).scale>=1?'조작 가족이 아닙니다.':appearance(game,a).scale<1?'아직 어려서 지시를 내릴 수 없습니다. 가문 패널에서 교육과 후계를 살필 수 있습니다.':'지금 내릴 수 있는 지시가 없습니다.';
  }
  if(pendingMove&&(!commandable()||!places[pendingMove]))pendingMove=null;
  const full=place+' · '+av.action+(av.cargo?' · '+(av.cargoItem==='bark'?'닥 '+av.cargo+'묶음':'한지 '+av.cargo+'장'):'')+(av.batchesLeft>1?' · 남은 작업 '+av.batchesLeft+'회':'')+(av.mode==='work'?' · '+Math.ceil(av.remaining)+'초':'')+(a.wage!==undefined?' · 일급 '+coin(game,a.wage)+(a.owed>0?' · 밀린 품삯 '+coin(game,a.owed):''):'');
  const short=place+' · '+av.action+(av.mode==='work'?' · '+Math.ceil(av.remaining)+'초':'');
  actionBar.render({
    name:a.name,role:a.role,portrait:portraitSrc(portraitOf(a)),
    status:pendingMove?'→ '+places[pendingMove].name:short,statusTip:pendingMove?'→ '+places[pendingMove].name:full,
    progress:av.mode==='work'&&av.duration?1-av.remaining/av.duration:null,following:following===selected,
    body:{health:av.health},options:core?choices.filter(c=>!['assignJob','releaseJob'].includes(c.id)):choices,note:pendingMove?null:note,slots:slotsFor(!landscape.matches),shop:marketIds(game).includes(a.at)&&choices.some(c=>c.id==='buy'),hints:currentStep?.acts??[],
    pack:Object.entries(carried(game,a)).filter(([,q])=>q>0).map(([k,q])=>({item:k,glyph:itemIcon(k),name:items[k].name,unit:items[k].unit,qty:q})),
    pending:pendingMove?{id:pendingMove,name:places[pendingMove].name,canMove:['idle','waitPaper','move'].includes(av.task)}:null
  });
}
function trackBrawls(){
  if(caseGame!==game){caseGame=game;prevCase=caseSnapshot(game);brawlUntil.clear();return;}
  for(const id of quarrelPeople(prevCase,game))brawlUntil.set(id,game.time+1);
  prevCase=caseSnapshot(game);
  for(const [id,until] of brawlUntil)if(until<game.time)brawlUntil.delete(id);
}
let pauseState,eventSig;
// 핵심 모드 "지금 할 일" 칩(별 줄 아래): 큰 목표(평판 ★5)와 다음 한 걸음. 누르면 그 일을 하러 간다.
let nextSig='',nextNow=null;
function renderNext(){
  const chip=el('next-chip');
  nextNow=nextStep(game);
  const sig=nextNow.goal+'|'+nextNow.text;
  if(sig!==nextSig){
    nextSig=sig;el('next-goal').textContent=nextNow.goal;el('next-text').textContent='할 일 ▸ '+nextNow.text;
    chip.dataset.act=nextNow.act??'';chip.setAttribute('aria-label','지금 할 일 · '+nextNow.text);
    chip.classList.remove('next-new');void chip.offsetWidth;chip.classList.add('next-new');
  }
  if(chip.hidden)chip.hidden=false;
}
// 판매 칸 앞(손님이 서는 곳과 길 사이)으로 다가가 본다.
function lookAtCounter(id){
  const f=counterFrame(id);
  if(!f||!visual?.viewFront){visual?.focusPlace?.(id);return;}
  visual.viewFront(id,f.stand);
}
el('next-chip').onclick=()=>{
  const n=nextNow;if(!n)return;
  if(n.act==='build'){if(n.place){if(insideId)leavePlace();openBuild(n.place);}return;}
  if(n.act==='enter'){if(n.place)enterPlace(n.place);return;}
  if(n.act==='look'){if(insideId)leavePlace();dismissBook();following=null;if(n.place)lookAtCounter(n.place);return;}
  if(insideId)leavePlace();
  if(n.act==='select'&&n.who){selectPerson(n.who);return;}
  if(n.act==='market'){openShop();return;}
  if(n.act==='move'&&n.who){selectPerson(n.who);issue('move',n.place,n.who);}
};
function renderHUD(){
  syncRoster();
  if(core){renderInterior();renderNext();}
  // 약속 사건이 끝나면 가주 일정 버튼을 거둔다. 체험 중에는 본편 복귀를 위해 남긴다.
  const showSchedule=!core&&(!!mainSession||scheduleActive(game));
  for(const b of pocketButtons){if(b.dataset.pocket==='goal')b.hidden=!showSchedule;}
  if(!showSchedule&&openPocket==='goal'&&!dialog.open)openPocket=null;
  const t=clock(game),a=actor(selected),av=view(selected);
  const region=districtName(visual?.getFocusX?.()??0);
  const regionLabel=region==='한성'?['漢城府','운종가','한성부 · 운종가']:region==='양주'?['楊州','양주 장터','양주 · 장터']:['街路','고을길','한성 · 양주 사이'];
  el('district-brand').textContent=regionLabel[2]+(mainSession?' · 체험':'');el('district-seal').textContent=regionLabel[0];el('district-name').textContent=regionLabel[1];
  document.querySelector('[data-view="home"]').setAttribute('aria-pressed',String(region==='한성'));
  document.querySelector('[data-view="yangju"]').setAttribute('aria-pressed',String(region==='양주'));
  el('time').textContent=t.text;el('year').textContent=core?calendarText(game):yearText(game);el('day').textContent=t.day+'일째'+(core&&!marketOpen(game)?' · 닫힘':'');
  if(core)el('year').parentElement.dataset.tip=coreYear(game)+'년 · 하루 = 한 철 · 오일장(닷새마다 손님 2배) · 시전 07:00~19:00';
  const paused=game.speed===0;
  if(paused!==pauseState){
    const b=el('pause'),name=paused?'시간 재개':'일시정지';b.replaceChildren(icon(paused?'play':'pause'));
    b.dataset.tip=name+' (스페이스)';b.removeAttribute('title');b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(paused));pauseState=paused;
  }
  el('pause-badge').hidden=!paused;
  // 사건 칩: 활성 사건 이름·남은 날(서명이 바뀔 때만 DOM을 고친다)
  {
    const act=eventsView(game).active,esig=act.map(a=>a.key+a.town+a.daysLeft).join('|');
    if(esig!==eventSig){
      eventSig=esig;const box=el('event-chips');box.replaceChildren();box.hidden=!act.length;
      for(const a of act){
        const c=document.createElement('span');c.className='event-chip';c.dataset.event=a.key;c.dataset.tip=a.name+' · '+a.townName+' · '+a.line;c.setAttribute('aria-label',a.name+' '+a.townName+' '+(a.daysLeft>0?'남은 '+a.daysLeft+'일':'오늘까지'));
        const n=document.createElement('b');n.textContent=a.name;const d=document.createElement('i');d.textContent=a.daysLeft>0?a.daysLeft+'일':'오늘';
        c.append(n,d);box.append(c);
      }
    }
  }
  document.querySelectorAll('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(game.speed===Number(b.dataset.speed))));
  // 길잡이: 게임 정수 초가 바뀌거나 명령 뒤에만 다시 계산하고, 상자 서명이 바뀔 때만 DOM에 쓴다.
  const gsec=Math.floor(game.time);
  const locked=timeLocked();
  if(!core&&(guideGame!==game||guideSec!==gsec||guideDirty||locked!==guideLocked)){
    guideLocked=locked;
    guideGame=game;guideSec=gsec;guideDirty=false;
    const box=goalBox(guideView(game)),sig=boxSignature(box);
    if(sig!==guideSig){
      guideSig=sig;
      el('goal-chip').hidden=box.hidden;
      if(!box.hidden){
        el('goal-title').textContent=box.title;el('goal-count').textContent=box.count;el('goal-text').textContent=box.text;
        const track=el('goal-track');
        while(track.children.length<box.dots.length)track.append(document.createElement('i'));   // 점 수는 길잡이 장 수에 맞춘다
        while(track.children.length>box.dots.length)track.lastChild.remove();
        [...track.children].forEach((v,i)=>v.classList.toggle('done',Boolean(box.dots[i])));
      }
    }
    guideBox=box;
    const step=box.hidden||locked?null:box.step,ssig=JSON.stringify(step);
    if(ssig!==stepSig){stepSig=ssig;currentStep=step;visual?.hintPlaces?.(currentStep?.places??[]);}
    const hp=hintPocket(box.hidden||locked?null:box.panel);
    for(const b of pocketButtons)setHint(b,Boolean(hp)&&b.dataset.pocket===hp);
  }
  for(const [key] of resources)resourceValues[key].nodeValue=String(amountOf(key));
  for(const [key,b] of Object.entries(rosterNodes)){
    const person=actor(key),pv=view(key);
    // 바뀐 값만 DOM에 쓴다(roster 58개 기준).
    const load=core?(packLine(game,key)?.total??0):0;
    const sig=(key===selected)+'|'+pv.mode+'|'+pv.action+'|'+load;
    if(b._sig===sig)continue;b._sig=sig;
    if(core){b.dataset.load=String(load);let badge=b.querySelector('.person-load');if(load>0){if(!badge){badge=document.createElement('b');badge.className='person-load';b.append(badge);}badge.textContent='짐 '+load;}else badge?.remove();}
    b.setAttribute('aria-pressed',String(key===selected));
    b.dataset.mode=pv.mode;b.dataset.tip=person.name+' · '+person.role+' · '+pv.action;
  }
  renderBar();
  if(game.log.length){
    el('news-time').textContent=clock({time:game.log[0].time,mode:game.mode}).text;
    el('news-text').textContent=logLine(game,game.log[0].text);
  }
  if(openPocket)renderPocket();else applyHints();
  floaters?.update(game,playerHead()?.id);
  trackBrawls();
  marketLife();
  syncSuccession();
}
// 살아 있는 시장(C-2, 핵심 모드만): 시전 손님 무리·경쟁 덤핑 더미·값 곡선 표본·팔 때 엽전 연출. 화면만, 게임 상태는 읽기만 한다.
function sceneToPage(at){const r=el('scene').getBoundingClientRect();return {x:r.left+at.x,y:r.top+at.y};}
function dumpChip(d){
  const at=visual?.projectPlace?.('rival'),layer=el('scene').querySelector('.float-layer');
  if(!at||!layer)return;
  const group=document.createElement('div');group.className='float-group';group.style.left=at.x+'px';group.style.top=(at.y-6)+'px';
  const chip=document.createElement('span');chip.className='float-chip';chip.dataset.sign='down';chip.style.animationDuration='2.4s';
  chip.append(itemGlyph(d.item));
  const b=document.createElement('b');b.textContent=items[d.item].name+(d.drop>0?' 값 ↓'+d.drop:' '+d.qty+items[d.item].unit+' 풀림');chip.append(b);
  group.append(chip);layer.append(group);setTimeout(()=>group.remove(),2600);
}
// 지갑이 늘면(판 값) 엽전 몇 개가 판 사람 머리 위에서 금고 버튼으로 날아간다.
// 판매 칸(좌판·공방) 손님이 산 것: 판매 수가 늘면 그 손님 번호를 적어 3D 손님이 보따리를 들고 떠나게 하고, 엽전은 그 건물에서 날린다.
const visitBought=new Set();let counterSeen=null,counterSaleAt=null;
function watchCounters(){
  const now={};counterSaleAt=null;
  for(const [id,b] of Object.entries(game.buildings)){
    if(!b.counter?.open||game.properties[id]?.owner!=='player')continue;
    now[id]={day:b.counter.day,served:b.counter.served??0};
    const was=counterSeen?.game===game?counterSeen.list[id]:null;
    const gained=was&&was.day===now[id].day?now[id].served-was.served:0;
    if(gained>0){const last=lastVisitor(game,id);for(let j=0;j<Math.min(gained,6);j++)visitBought.add(id+':'+(last-j));counterSaleAt=id;}
  }
  counterSeen={game,list:now};
  if(visitBought.size>64)for(const k of [...visitBought].slice(0,visitBought.size-32))visitBought.delete(k);
}
function sellerPoint(){
  const stall=counterSaleAt&&visual?.projectPlace?.(counterSaleAt);
  if(stall)return sceneToPage(stall);
  const seller=game.people.find(p=>p.family==='player'&&p.at==='market');
  return sceneToPage((seller&&visual?.projectActor?.(seller.id))||visual?.projectPlace?.('market')||{x:el('scene').clientWidth/2,y:el('scene').clientHeight/2});
}
// 단골 손님: 같은 무리에 연속으로 팔면 하트가 떠올라 사라진다(3연속부터 ×n).
function heartFloat(streak){
  if(reducedMotion.matches)return;
  const from=sellerPoint(),h=document.createElement('span');h.className='heart-float';h.setAttribute('aria-hidden','true');h.append(icon('heart'));
  if(streak>=3){const b=document.createElement('b');b.textContent='×'+streak;h.append(b);}
  h.style.left=(from.x-11)+'px';h.style.top=(from.y-34)+'px';document.body.append(h);
  const run=h.animate([{transform:'translateY(0) scale(.7)',opacity:0},{transform:'translateY(-10px) scale(1.1)',opacity:1,offset:.2},{transform:'translateY(-40px) scale(1)',opacity:0}],{duration:1200,easing:'ease-out'});
  run.onfinish=()=>h.remove();run.oncancel=()=>h.remove();
}
function coinsFly(gain){
  const vault=el('pocket-vault'),to=vault.getBoundingClientRect();
  if(reducedMotion.matches||vault.hidden||!to.width)return;
  const from=sellerPoint();
  const tx=to.left+to.width/2,ty=to.top+to.height/2,n=Math.max(2,Math.min(6,Math.round(gain/4)));
  for(let i=0;i<n;i++){
    const coin=document.createElement('span');coin.className='coin-fly';coin.setAttribute('aria-hidden','true');coin.append(icon('coin'));
    coin.style.left=(from.x-11+(i-n/2)*7)+'px';coin.style.top=(from.y-11)+'px';document.body.append(coin);
    const run=coin.animate([{transform:'translate(0,0) scale(.7)',opacity:0},{transform:'translate(0,-26px) scale(1.1)',opacity:1,offset:.22},
      {transform:'translate('+(tx-from.x)+'px,'+(ty-from.y)+'px) scale(.6)',opacity:.9}],{duration:600+i*45,delay:i*60,easing:'cubic-bezier(.4,.1,.6,1)',fill:'backwards'});
    run.onfinish=()=>coin.remove();run.oncancel=()=>coin.remove();
    if(i===0)setTimeout(()=>vault.animate([{transform:'scale(1)'},{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:280}),600);
  }
}
let orderSig=null,starSig=null,heldDusk=null;
function starFloat(star){
  if(reducedMotion.matches)return;
  const r=el('star-row').getBoundingClientRect(),f=document.createElement('span');f.className='star-float';f.setAttribute('aria-hidden','true');
  f.append(icon('star'));const b=document.createElement('b');b.textContent='★'+star;f.append(b);
  f.style.left=(r.left+8)+'px';f.style.top=(r.bottom+4)+'px';document.body.append(f);
  const run=f.animate([{transform:'translateY(0) scale(.7)',opacity:0},{transform:'translateY(8px) scale(1.15)',opacity:1,offset:.2},{transform:'translateY(36px) scale(1)',opacity:0}],{duration:1600,easing:'ease-out'});
  run.onfinish=()=>f.remove();run.oncancel=()=>f.remove();
}
function renderStarRow(){
  const v=starRow(renownView(game)),box=el('star-row'),sig=v?v.sig+'|'+game.renown.star:'';
  if(sig===starSig)return;
  starSig=sig;box.replaceChildren();box.hidden=!v;if(!v)return;
  box.setAttribute('aria-label',v.aria);
  const st=document.createElement('span');st.className='stars';
  for(const on of v.stars){const i=icon('star');if(on)i.classList.add('on');st.append(i);}
  const t=document.createElement('span');t.className='star-next';t.textContent=v.text;
  box.append(st,t);
}
function marketLife(){
  if(!pulse)return;
  pulse.sample(game);watchCounters();
  visual?.setMarket?.({crowd:crowdSize(game,'market'),piles:pulse.piles(game),shop:{paper:held(game,spots.shopPaper),bark:held(game,spots.shopBark)},bought:visitBought});
  for(const d of pulse.dumps)if(d.id>seenDump){seenDump=d.id;dumpChip(d);}
  const {sale,dusk}=dayBook.observe(game);
  if(sale&&sale.gain>0){coinsFly(sale.gain);if(sale.regular)heartFloat(sale.streak);}
  if(dusk)heldDusk=dusk;   // 해금 카드(C-6)가 열려 있으면 닫힌 뒤에 띄운다
  if(heldDusk&&!unlockCard.open&&!levelDialog.open){const d=heldDusk;heldDusk=null;duskCard.show(d);}   // show가 멈춤으로 화면을 다시 그려 이 줄을 되부르므로 먼저 비운다
  renderStarRow();
  const {rose}=starWatch.observe(game);
  if(rose.length){sound.play('gong');starFloat(rose[rose.length-1]);unlockCard.push(rose.flatMap(st=>cardsFor(game,st)));}
  const cv=cardView(game),duskOpen=el('dusk-dialog').open;
  if(!cv&&eventCard.open)eventCard.close();
  else if(cv&&!duskOpen&&!unlockCard.open&&!levelDialog.open)eventCard.show(cardText(cv),cv.key+'@'+cv.at);
  unlockCard.pump();
  levelDialog.pump();
  for(const [id,b] of Object.entries(rosterNodes)){const p=actor(id),pend=p?pendingLevels(game,p)>0:false;if(b.dataset.lv!==String(pend)){b.dataset.lv=String(pend);}}
  const oc=orderChip(game),osig=oc?oc.text:'';
  if(osig!==orderSig){
    orderSig=osig;const box=el('order-chip');box.replaceChildren();box.hidden=!oc;
    if(oc){const c=document.createElement('span');c.className='event-chip';const n=document.createElement('b');n.textContent=oc.text;c.append(icon('scrollSeal'),n);box.append(c);}
  }
}
// 승계 창·단절 화면: 가문 상태가 있는 동안 닫을 수 없는 모달로 띄운다.
const successionDialog=el('succession-dialog'),extinctDialog=el('extinct-dialog');
let successionKey=null,extinctShown=false;
for(const d of [successionDialog,extinctDialog]){d.tabIndex=-1;d.addEventListener('cancel',e=>e.preventDefault());}
// 설정 "처음부터 다시 시작": 새 상태를 저장 칸에 쓰고 페이지를 다시 연다(정산·별·카드 같은 화면 상태도 처음부터).
function resetGame(){
  if(hasSaveConflict())return;
  if(core&&!trial&&originSheet){   // E-6: core는 출신 화면에서 새 판을 연다(닫으면 지금 판을 이어서)
    dismissBook();const was=game.speed;setSpeed(0);
    originSheet.show({cancel:true,closed:()=>{if(!introOrigin)setSpeed(was||lastSpeed||1);}});return;
  }
  const next=fresh(undefined,entryMode);
  if(trial){game=next;startNewGame();dismissBook();return;}
  const head=headOf(next,'player')??next.people[0];
  familyStore.save(next,{selected:head.id,following:null,place:'home'},null).then(result=>{
    if(result==='conflict'||result==='unavailable'||result==='invalid'){notify('초기화를 저장하지 못했습니다.',true);return;}
    game=next;location.reload();
  });
}
function startNewGame(){
  game=fresh(undefined,entryMode);soundPrev=null;checkpoint=null;mainSession=null;following=null;lastSpeed=1;
  selected=playerHead().id;rosterKey='';
  extinctDialog.close();extinctShown=false;
  persist();renderHUD();notify('새 가문을 열었습니다.');
}
function syncSuccession(){
  const key=successionSignature(game);
  if(key!==successionKey){
    successionKey=key;
    if(key){
      dismissBook();dismissBar();setCameraMenu(false);
      renderSuccession(successionDialog,game,id=>{
        const r=chooseSuccessor(game,id);
        notify(r.message,!r.ok);
        if(r.ok){lastSpeed=game.speed||1;selected=playerHead().id;following=null;persist();}
        renderHUD();
      });
      if(!successionDialog.open){successionDialog.showModal();successionDialog.focus();}   // 첫 버튼에 초점이 가면 스페이스가 후보를 골라 버린다
    }else if(successionDialog.open)successionDialog.close();
  }
  const extinct=Number.isFinite(game.families.player.extinct);
  if(extinct&&!extinctShown){
    extinctShown=true;dismissBook();dismissBar();
    renderExtinct(extinctDialog,game,startNewGame);
    if(!extinctDialog.open){extinctDialog.showModal();extinctDialog.focus();}
  }else if(!extinct&&extinctShown){extinctShown=false;if(extinctDialog.open)extinctDialog.close();}
}
// 할 일 강조: 시트·시장 버튼과 가주 초상에 맥박(행동 바 버튼은 바가 직접 그린다).
const setHint=(node,on)=>{const v=String(on);if(node.dataset.hint!==v)node.dataset.hint=v;};
function applyHints(){
  const acts=new Set(currentStep?.acts??[]),headId=currentStep?.head?playerHead().id:null;
  for(const b of document.querySelectorAll('#dialog-content .bs-btn[data-act],#dialog-content .ms-btn[data-order]'))
    setHint(b,acts.has(b.dataset.order??b.dataset.act)&&b.getAttribute('aria-disabled')!=='true');
  for(const b of document.querySelectorAll('#dialog-content .ms-tab[data-tab="sell"]'))
    setHint(b,acts.has('sell')&&b.getAttribute('aria-pressed')!=='true');
  for(const [id,b] of Object.entries(rosterNodes))setHint(b,id===headId&&id!==selected);
}
function renderPocket(){renderPocketBody();applyHints();}
function renderPocketBody(){
  const which=openPocket,content=el('dialog-content');
  if(which==='place'){
    el('dialog-title').textContent=placeLabel(game,inspectedPlace);
    renderPlacePanel(content,game,inspectedPlace,selected,(order,target,who)=>{
      if(order==='goal'||order==='offices'){openBook(order==='offices'?'office':order);return;}
      if(order==='move'){dismissBook();issue('move',inspectedPlace);return;}
      issue(order,target,who);
    });return;
  }
  if(which==='staff'){
    el('dialog-title').textContent='고용인';
    renderStaffPanel(content,game,{select:id=>{dismissBook();selectPerson(id);}});return;
  }
  if(which==='family'){
    el('dialog-title').textContent=game.families.player.name;
    const sig='family|'+familySignature(game);
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderFamilyPanel(content,game,(id,target)=>{const head=headOf(game,'player');if(head)issue(id,target,head.id);},id=>{dismissBook();selectPerson(id);},'player',(text,error)=>notify(text,error));return;
  }
  if(which==='office'){
    el('dialog-title').textContent='관직';
    const sig='office|'+officeSignature(game);
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderOfficePanel(content,game,{issue:(id,target,person)=>issue(id,target,person),guide:id=>{dismissBook();selectPerson(id);},notify:(text,error)=>notify(text,error)});return;
  }
  if(which==='court'){
    el('dialog-title').textContent='송사';
    const sig='court|'+courtSignature(game);
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderCourtPanel(content,game,{issue:(id,target,person)=>issue(id,target,person),notify:(text,error)=>notify(text,error),refresh:()=>{pocketSignature='';renderPocket();}});return;
  }
  if(which==='settings'){
    el('dialog-title').textContent='설정';
    const sig='settings|'+game.settings.yearsPerDay+'|'+game.guide.off+'|'+soundSettings.on+'|'+soundSettings.volume;
    if(sig===pocketSignature)return;
    pocketSignature=sig;
    renderSettingsPanel(content,game,n=>{const r=setYearsPerDay(game,n);notify(r.message,!r.ok);if(r.ok)persist();pocketSignature='';renderHUD();},on=>{const r=setGuide(game,on);notify(r.message,!r.ok);persist();guideDirty=true;pocketSignature='';renderHUD();},soundSettings,change=>{soundSettings={...soundSettings,...change};saveSoundSettings(soundSettings);sound.applySettings();pocketSignature='';renderPocket();},core,resetGame,tutorial?()=>{tutorial.restart();dismissBook();notify('튜토리얼을 처음부터 다시 보여 드립니다.');}:null);return;
  }
  if(which==='building'){
    if(inspectedPlace&&sheetKind(inspectedPlace)!=='building'){showPlace(inspectedPlace);return;}   // 건물을 판 뒤(7-3) 같은 터를 장소 시트로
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
  const signatures={log:firstLog?.time+'|'+firstLog?.text,help:guideSignature(game)};
  const signature=which+'|'+signatures[which];
  if(signature===pocketSignature)return;
  pocketSignature=signature;
  content.replaceChildren();
  if(which==='help'){
    el('dialog-title').textContent='도움말';
    renderGuidePanel(content,game);
  }else{
    el('dialog-title').textContent='가문 일지';
    const list=document.createElement('ol');
    for(const entry of game.log){
      const li=document.createElement('li'),stamp=document.createElement('time'),t=clock({time:entry.time,mode:game.mode});
      stamp.textContent=t.day+'일 '+t.text;li.append(stamp,document.createTextNode(logLine(game,entry.text)));list.append(li);
    }content.append(list);
  }
}
function showPanelTip(key){
  if(core)return;
  const text=panelTip(game,key);
  if(!text)return;
  const tip=el('guide-tip');tip.textContent=text;tip.hidden=false;
  markSeen(game,key);persist();
  clearTimeout(tipTimer);tipTimer=setTimeout(()=>{tip.hidden=true;},4000);
}
function openBook(which){
  if(which===openPocket&&dialog.open){dismissBook();return;}
  dismissBar();setCameraMenu(false);openPocket=which;pocketSignature='';
  renderPocket();showPanelTip(which);
  for(const b of pocketButtons)b.setAttribute('aria-expanded',String(b.dataset.pocket===which));
  if(!dialog.open)dialog.show();
}
pocketButtons.forEach(b=>b.onclick=()=>{setCameraMenu(false);if(b.dataset.pocket==='home')inspectedPlace='home';if(b.dataset.pocket==='market'&&!(openPocket==='market'&&dialog.open))inspectedMarket=nearestMarket();openBook(b.dataset.pocket);});
el('help').onclick=()=>openBook('help');el('journal-open').onclick=()=>openBook('log');el('close').onclick=dismissBook;
dialog.addEventListener('close',()=>{if(!dialog.open)dismissBook();});
landscape.addEventListener('change',()=>{
  dismissBook();dismissBar();setCameraMenu(false);
  if(insideId)requestAnimationFrame(()=>{if(insideId)enterPlace(insideId);});
});
el('book-handle').onclick=dismissBook;
const chip=el('goal-chip');
chip.onclick=()=>{if(el('menu-goal').hidden){chip.classList.toggle('open');return;}openBook('goal');};   // 일정이 없으면 목표 문구를 펼치거나 접는다(세로 화면에서 한 줄로 잘리는 문구)
chip.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chip.onclick();}};
el('book-dialog').onclick=e=>{if(e.target===el('book-dialog')){
  const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
}};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(barOpen()||dialog.open||!el('menu-pop').hidden)){
    e.preventDefault();dismissBar();dismissBook();setCameraMenu(false);renderInterior();return;
  }
  if(e.key==='Escape'&&insideId&&!e.target.closest?.('dialog')){e.preventDefault();leavePlace();return;}
  if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||el('book-dialog').open||e.target.matches('input,select,textarea'))return;
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();if(!e.repeat)setSpeed(game.speed?0:lastSpeed);}
  const key=Number(e.key);if(key>=1&&key<=4)selectPerson(Object.keys(rosterNodes)[key-1]);
});

renderHUD();
if (familyStore.recovery) showSaveNotice('recovery', familyStore.recovery, saveBlocked);
persist();
try {
  const {createScene}=await import('./scene.js');
  visual=createScene(el('scene'),{onPick:pick,hiddenPlaces:hiddenPlaces(game),onPan:()=>{if(following){following=null;renderHUD();}}});
} catch(err) {
  console.warn('3D 장면 초기화 실패',err);
  visual=makeRoadMap(el('scene'),pick,()=>{following=null;},hiddenPlaces(game));
  el('map-hint').textContent='이 기기에서는 평면 지도로 표시합니다. 건물을 눌러 살피거나 길을 눌러 이동하세요.';
  notify('3D 화면을 열 수 없어 평면 지도로 시작합니다.');
}
{
  const layer=document.createElement('div');layer.className='float-layer';layer.setAttribute('aria-hidden','true');el('scene').append(layer);
  floaters=createFloaters(layer,anchor=>{
    const i=anchor.indexOf(':'),kind=anchor.slice(0,i),id=anchor.slice(i+1);
    if(kind==='nb'){
      const nb=visual.projectNeighbor?.(id)??null;
      if(nb)return {x:nb.x,y:nb.y-8};
      const town=neighborTown(id),sign=town&&visual.projectPlace?.(marketIds(game).find(m=>places[m].town===town));
      return sign?{x:sign.x,y:sign.y-30}:null;
    }
    const at=kind==='place'?visual.projectPlace?.(id):visual.projectActor?.(id);
    return at?{x:at.x,y:at.y-(kind==='place'?30:8)}:null;
  });
  floaters.reset(game,playerHead()?.id);
}
if(trial||query.has('bench'))globalThis.hanseongBench={visual,pulse,game:()=>game,floaters:()=>floaters,openBuilding:id=>openBuilding(id),enterPlace:id=>enterPlace(id),leavePlace:()=>leavePlace(),insideId:()=>insideId,sound};
if(savedView?.place==='yangju'&&!following&&!core)visual.focusPlace?.('yangju');
if(introOrigin)originSheet?.show();
else if(game.counters.crafted===0&&game.time<8&&el('toast').hidden){
  notify('인물을 누르면 아래에 할 수 있는 일이 나옵니다.');
}
let previous=0,lastHUD=0,lastSave=0,lastSound=0,soundPrev=null;
function soundStep(){
  const next=soundSnapshot(game,visual.getFocus?.()??null);
  const cues=soundCues(soundPrev,next,soundPrev?newLogLines(soundPrev,next,game):[]);
  soundPrev=next;
  for(const c of cues)sound.play(c);
  sound.setBackground(game.speed?{murmur:next.murmur,rain:next.rain}:{murmur:0,rain:false});
}
function frame(now){
  if(!document.hidden){
    const dt=previous?Math.min((now-previous)/1000,.25):0;
    if (!saveBlocked) tick(game,dt*game.speed);
    visual.render({actors:game.people.map(p=>({...p,...view(p.id),...appearance(game,p)})),selectedId:selected,followId:following,seconds:game.time,paused:!game.speed,meetingAvailable:opportunityEvent().startedAt!==null&&!opportunityEvent().closed&&!opportunityEvent().met,plotOwner:game.properties.plot.owner,buildings:game.buildings,brawl:brawlUntil,state:game,
      interior:insideId?{stock:interiorStock(game,insideId),poses:interiorPoses(game,insideId)}:null});
    if(now-lastHUD>200){renderHUD();lastHUD=now;}
    if(now-lastSave>3500){persist();lastSave=now;}
    if(now-lastSound>250){lastSound=now;soundStep();}
  }
  previous=now;requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange',()=>{previous=0;if(document.hidden)persist();});
window.addEventListener('pagehide',persist);
requestAnimationFrame(frame);
