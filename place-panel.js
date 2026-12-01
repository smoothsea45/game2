import {propertyView} from './estate.mjs';
import {scheduleActive} from './opportunity.mjs';
import {clock, districtName, holdingsAtPlace, options, personView, places, relationsView, residentsAt} from './simulation.mjs';
import {faceGlyph, faceOf, faceName, signed} from './social-view.mjs';
import {icon} from './icons.js';
import {items} from './data/items.mjs';
import {typeOf} from './engine/buildings.mjs';

const itemNames = Object.fromEntries(Object.entries(items).map(([k,v])=>[k,v.name]));
const units = Object.fromEntries(Object.entries(items).map(([k,v])=>[k,v.unit]));
const keeperNames = {shelf:'선반', reserved:'작업용', seller:'시장 물량', pickup:'인수대', stall:'판매대', office:'납품분'};
const owners = {player:'윤 가문', rival:'박 가문', office:'관아', market:'시장'};
const panels = new WeakMap();

function newPanel(container) {
  const root = document.createElement('section');
  root.className = 'place-panel';
  root.innerHTML = `
    <p class="place-owner"></p>
    <p class="place-kind" hidden></p>
    <div class="place-works" hidden><div class="place-bar"><i></i></div><p class="place-works-text"></p></div>
    <p class="place-sale" hidden></p>
    <p class="place-revenue" hidden></p>
    <section class="place-section"><h3>이곳의 물품</h3><dl class="place-bins"></dl><p class="place-empty">보관 중인 물품이 없습니다.</p></section>
    <section class="place-section"><h3>현장과 이동</h3><ul class="place-people"></ul><p class="place-quiet">이곳에 있거나 오는 인물이 없습니다.</p></section>
    <section class="place-section place-lend-section" hidden><h3>호위패 대여</h3><div class="place-lend-head"><button type="button" class="place-lend-toggle" hidden></button><p class="place-lend-text"></p></div><p class="place-lend-legend" aria-label="호위패 색"><i style="background:#c0392b"></i>지킴 <i style="background:#2f6fb8"></i>대여 <i style="background:#d8a31f"></i>수행</p><ul class="place-lend-list"></ul></section>
    <section class="place-section place-residents-section" hidden><h3>혼처</h3><ul class="place-residents"></ul><div class="place-court" role="group" aria-label="구혼"></div></section>
    <div class="place-actions">
      <button type="button" data-place-order="move"></button>
      <button type="button" data-place-order="goal">가주 일정</button>
      <button type="button" data-place-order="offices" class="of-open" hidden></button>
      <span class="place-trade" role="group" aria-label="거래"></span>
    </div>`;
  const nodes=Object.fromEntries(['owner','kind','works','sale','revenue','bins','empty','people','quiet','trade','residents','court'].map(key=>[key,root.querySelector('.place-'+key)]));
  const controls = [...root.querySelectorAll('[data-place-order]')];
  nodes.bar=root.querySelector('.place-bar i');nodes.worksText=root.querySelector('.place-works-text');
  nodes.residentsSection=root.querySelector('.place-residents-section');
  nodes.lendSection=root.querySelector('.place-lend-section');nodes.lendToggle=root.querySelector('.place-lend-toggle');nodes.lendText=root.querySelector('.place-lend-text');nodes.lendList=root.querySelector('.place-lend-list');
  const panel = {root,nodes,controls,binsKey:null,peopleKey:null,tradeKey:null,residentsKey:null,courtKey:null,act:null};
  for (const button of controls) button.onclick=()=>panel.act(button.dataset.placeOrder);
  panels.set(container,panel);
  return panel;
}
import {buildingTypes} from './data/buildings.mjs';
const buildingTypeName=t=>buildingTypes[t].name;
// 빈터에 건물이 서면 이름을 업종으로 보인다(양주 빈터 -> 양주 술도가). 공사 중이면 빈터 그대로.
export function placeLabel(game,id){
  const b=game.buildings[id],name=places[id].name;
  return b&&b.type!=='lot'&&name.endsWith(' 빈터')?name.slice(0,-3)+' '+buildingTypes[b.type].name:name;
}
function writeText(node, value) {
  if (node.textContent!==value) node.textContent=value;
}
function rowsAtPlace(game,id) {
  return holdingsAtPlace(game,id).map(row=>({
    label:(owners[row.owner]||game.families[row.owner]?.name||row.owner)+' · '+(keeperNames[row.holder]||row.holder)+' · '+(itemNames[row.item]||row.item),
    amount:row.quantity+(units[row.item]||'개')
  })).sort((a,b)=>a.label.localeCompare(b.label,'ko'));
}

export function renderPlacePanel(container,game,id,selected,act) {
  const panel=panels.get(container)||newPanel(container);
  const {root,nodes,controls}=panel;
  panel.act=act;
  if(root.parentElement!==container)container.replaceChildren(root);
  const title=propertyView(game,id);
  writeText(nodes.owner,districtName(places[id].x)+' · '+title.ownerLabel+(title.kind==='family'?' 소유':''));
  nodes.revenue.hidden=title.nextRentAt==null;
  if(!nodes.revenue.hidden){
    const next=clock({time:title.nextRentAt});
    writeText(nodes.revenue,'다음 사용료 '+title.rentPerDay+'말 · '+next.day+'일 '+next.text);
  }
  const b=game.buildings[id],type=typeOf(game,id);
  const showKind=Boolean(type&&(type.operation||b.type==='lot'||b.works));
  nodes.kind.hidden=!showKind;
  if(showKind)writeText(nodes.kind,type.name+(type.operation?' · 규모 '+b.level+'/'+type.levels.length:'')+(b.invested?' · 투자 곡식 '+b.invested+'말':''));
  nodes.works.hidden=!b.works;
  if(b.works){
    const {to,left,total}=b.works,done=Math.round(100*(total-left)/total);
    const builders=game.people.filter(a=>a.job?.place===id&&a.job.as==='builder').length;
    const target=buildingTypeName(to.type);
    nodes.bar.style.width=done+'%';
    writeText(nodes.worksText,'공사 중 · '+target+(to.type===b.type?' 증축':' 신축')+' · '+done+'% (남은 약 '+Math.ceil(left)+'초) · 목수 '+builders+'명');
  }
  const forSale=game.properties[id]?.owner===null?places[id].forSale:0;
  nodes.sale.hidden=!forSale;
  if(forSale)writeText(nodes.sale,'매물 · 곡식 '+forSale+'말');
  const rows=rowsAtPlace(game,id),binsKey=JSON.stringify(rows);
  if(panel.binsKey!==binsKey){
    panel.binsKey=binsKey;nodes.bins.replaceChildren();
    for(const row of rows){
      const group=document.createElement('div'),label=document.createElement('dt'),qty=document.createElement('dd');
      label.textContent=row.label;qty.textContent=row.amount;group.append(label,qty);nodes.bins.append(group);
    }
    nodes.empty.hidden=rows.length>0;
  }
  const visible=game.people.filter(a=>a.at===id||a.target===id).map(a=>{
    const v=personView(game,a),cargo=v.cargo?' · '+itemNames[v.cargoItem]+' '+v.cargo+units[v.cargoItem]:'';
    return a.name+' · '+(a.at===id?v.action:'오는 중')+cargo;
  });
  const peopleKey=JSON.stringify(visible);
  if(panel.peopleKey!==peopleKey){
    panel.peopleKey=peopleKey;nodes.people.replaceChildren();
    for(const text of visible){const li=document.createElement('li');li.textContent=text;nodes.people.append(li);}
    nodes.quiet.hidden=visible.length>0;
  }
  const actor=game.people.find(a=>a.id===selected),own=actor.family==='player';
  const canMove=own&&['idle','waitPaper','move'].includes(personView(game,actor).task);
  const trades=own&&actor.at===id?options(game,selected).filter(c=>['sell','buy','pickUp','putDown'].includes(c.id)&&c.target?.item&&c.enabled):[];
  const tradeKey=JSON.stringify(trades.map(c=>[c.id,c.target,c.label,c.detail,c.enabled]));
  if(panel.tradeKey!==tradeKey){
    panel.tradeKey=tradeKey;nodes.trade.replaceChildren();
    for(const c of trades){
      const button=document.createElement('button');button.type='button';
      button.dataset.placeOrder=c.id;button.disabled=!c.enabled;button.title=c.detail;
      button.textContent=c.label+(c.qty?' '+c.qty:'');
      button.onclick=()=>panel.act(c.id,c.target);nodes.trade.append(button);
    }
  }
  // 호위패(7-1): 대여 켬/끔, 대기·빌려 간 호위꾼(누가 어느 가문 어느 건물로, 남은 시간)
  nodes.lendSection.hidden=b.type!=='guardHouse';
  if(b.type==='guardHouse'){
    const guards=game.people.filter(a=>a.job?.as==='guard'&&a.job.house===id),lent=guards.filter(a=>a.job.lent),on=Boolean(b.lend);
    const mine=game.properties[id]?.owner==='player',lines=lent.map(a=>a.name+' → '+(game.families[a.job.lent.family]?.name??'')+' '+placeLabel(game,a.job.place)+' · '+Math.max(0,Math.ceil(a.job.lent.until-game.time))+'초 남음');
    writeText(nodes.lendText,'빌려주기 '+(on?'켬':'끔')+' · 대기 '+(guards.length-lent.length)+'명 · 빌려 감 '+lent.length+'명');
    const head=game.people.find(a=>a.head&&a.family==='player'),toggle=mine&&head?options(game,head.id).find(c=>c.id==='lendGuards'&&c.target.place===id):null;
    nodes.lendToggle.hidden=!toggle;
    if(toggle){writeText(nodes.lendToggle,'빌려주기 '+(on?'끄기':'켜기'));nodes.lendToggle.title=toggle.detail;nodes.lendToggle.onclick=()=>panel.act('lendGuards',toggle.target,head.id);}
    const lendKey=JSON.stringify(lines);
    if(panel.lendKey!==lendKey){panel.lendKey=lendKey;nodes.lendList.replaceChildren();for(const t of lines){const li=document.createElement('li');li.textContent=t;nodes.lendList.append(li);}}
  }
  // 혼처: 이 장소가 고을 시장이면 후보 목록과, 선택한 미혼 성인 가족의 구혼 선택지
  const suitors=residentsAt(game,id);
  const opinions=suitors.length?Object.fromEntries(relationsView(game,'player').holders.filter(h=>h.kind==='suitor').map(h=>[h.id,h.opinion])):{};
  const residentsKey=JSON.stringify([suitors,opinions]);
  nodes.residentsSection.hidden=suitors.length===0;
  if(panel.residentsKey!==residentsKey){
    panel.residentsKey=residentsKey;nodes.residents.replaceChildren();
    for(const r of suitors){
      const li=document.createElement('li'),line=document.createElement('div'),bar=document.createElement('div'),fill=document.createElement('i');
      li.className='place-resident';li.dataset.resident=r.id;li.dataset.courted=String(r.courted);
      line.className='resident-line';
      const name=document.createElement('span'),state=document.createElement('span');
      name.textContent=r.name+' · '+r.age+'세 · '+(r.sex==='f'?'여':'남');
      state.textContent=r.courted?'구혼 중 · '+r.suitor:'혼처';
      // 4-4: 이 후보가 우리 가문을 보는 호감(이웃 줄과 같은 얼굴 + 숫자)
      const opinion=opinions[r.id]??0,face=document.createElement('span'),number=document.createElement('b');
      face.className='ms-face';face.dataset.face=faceOf(opinion);number.textContent=signed(opinion);face.append(icon(faceGlyph(opinion)),number);
      face.dataset.tip=r.name+' · '+faceName[faceOf(opinion)]+' '+signed(opinion);face.setAttribute('role','img');face.setAttribute('aria-label',face.dataset.tip);
      line.append(name,face,state);bar.className='resident-bar';
      bar.title='마음 '+Math.min(r.progress,r.need)+' / '+r.need;fill.style.width=Math.min(100,100*r.progress/r.need)+'%';
      bar.append(fill);li.append(line,bar);nodes.residents.append(li);
    }
  }
  const courts=actor.family==='player'&&actor.kin&&actor.at===id&&suitors.length?options(game,selected).filter(c=>['court','letter','gift','feast','wedding','breakOff'].includes(c.id)):[];
  const courtKey=JSON.stringify(courts.map(c=>[c.id,c.target,c.label,c.detail,c.enabled]));
  if(panel.courtKey!==courtKey){
    panel.courtKey=courtKey;nodes.court.replaceChildren();
    for(const c of courts){
      const button=document.createElement('button');button.type='button';
      button.dataset.placeOrder=c.id;button.disabled=!c.enabled;button.title=c.detail;
      button.textContent=c.label;button.onclick=()=>panel.act(c.id,c.target);nodes.court.append(button);
    }
  }
  for(const c of controls){
    const order=c.dataset.placeOrder;
    if(order==='move'){
      c.hidden=!own;
      c.disabled=!canMove||actor.at===id||actor.target===id;
      const detail=actor.at===id?' · 현장에 있음':actor.target===id?' · 오는 중':!canMove?' · 작업 중':' 보내기';
      writeText(c,actor.name+detail);
    }else if(order==='workshop')c.hidden=!operating;
    else if(order==='offices'){
      c.hidden=places[id]?.initialType!=='office';
      if(!c.firstChild){c.append(icon('seal'),document.createTextNode('관직 보기'));}
    }else if(order==='goal')c.hidden=!scheduleActive(game)||(id!=='plot'&&(id!=='market'||game.events.yangjuAppointment.startedAt===null));
  }
}
