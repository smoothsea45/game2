import {plotRentPerDay, propertyView} from './estate.mjs';
import {registerEvent, makePlan, note, pushPlan, dropPlan, currentStep, clock, headOf, josa} from './engine/steps.mjs';
import {parked} from './engine/actions.mjs';

// One deed and one buyer appointment share registration hours on the simulation clock.
// In that interval a walker cannot travel between the two doors (over 70 metres).
// 사건 코드는 가주·경쟁 상인·빈터를 직접 참조하는 대본이다. 엔진에는 갈고리로만 붙는다.
const EVENT = 'yangjuAppointment';
const LEAD = 54;
const WINDOW = 14;
const RIVAL_SIGNING = 6;
const LOT_PRICE = 12;
const CLIENT_PREMIUM = 1;
const destination = {plot:'plot', meeting:'market'};
// 끼어든 우회 계획을 걷어낼 때 엔진 재개 함수에 주는 문구.
const resumeWording = {
  relabel:{rivalDeliver:'지닌 한지를 들고 종로 시전으로', rivalReturn:'지물전으로 돌아가는 중'},
  workLabel:'멈췄던 지물전 작업을 잇는 중',
  back:{tag:'rivalPlotBack', label:'지물전으로 돌아가 멈춘 일을 이으러 가는 중'}
};
const eventOf = s => s.events[EVENT];
const headName = s => headOf(s,'player')?.name ?? '윤서진';
// 경쟁 상인은 지금 박 가문의 가주다(승계 뒤에는 다른 사람).
const rivalOf = s => headOf(s,'rival');
const rivalName = s => rivalOf(s)?.name ?? '박만길';

export function freshOpportunity() {
  return {startedAt:null, closed:false, met:false, queued:null, readyAt:null, detour:false};
}
const isTime = n => Number.isFinite(n) && n >= 0;
function opens(o) {return o.startedAt + LEAD;}
function closes(o) {return opens(o) + WINDOW;}
function phase(s) {
  const o=eventOf(s);
  if (o.startedAt===null) return 'ready';
  if (s.time>=closes(o)) return 'closed';
  return s.time<opens(o)?'waiting':'open';
}
// 면담이 성사되면 가문의 시장 프리미엄이 1이 된다. 판매 단계와 이 값이 같은 곳을 읽는다.
export function clientBonus(s) {return s.families.player.premiums?.market?.paper ?? 0;}
// 약속 사건이 접수 종료 전이면 가주 일정 버튼을 보인다.
export const scheduleActive = s => Boolean(eventOf(s)) && phase(s) !== 'closed';
export function opportunityView(s) {
  const o=eventOf(s), state=phase(s), started=o.startedAt!==null;
  const plot=propertyView(s,'plot');
  return {phase:state,opensAt:started?opens(o):null,closesAt:started?closes(o):null,
    secondsUntilOpen:started?Math.max(0,opens(o)-s.time):LEAD,
    secondsLeft:started?Math.max(0,closes(o)-s.time):LEAD+WINDOW,
    landOwner:plot.owner==='player'?(headOf(s,'player')?.id ?? 'player'):plot.owner,met:o.met,queued:o.queued,landPrice:LOT_PRICE,
    relationshipBonus:CLIENT_PREMIUM,rentPerDay:plot.rentPerDay,rivalPurse:s.families.rival.purse,
    nextRentAt:plot.nextRentAt};
}
export function validOpportunity(s, o) {
  const deed=s.properties.plot;
  const keys=['startedAt','closed','met','queued','readyAt','detour'];
  if (!o||typeof o!=='object'||Object.keys(o).length!==keys.length||!keys.every(k=>Object.hasOwn(o,k))
    || typeof o.met!=='boolean'||typeof o.closed!=='boolean'||typeof o.detour!=='boolean'
    || ![null,'plot','meeting'].includes(o.queued)
    || !(o.readyAt===null||isTime(o.readyAt)))return false;
  const rival=rivalOf(s);
  if (o.detour!==Boolean(rival?.plans.some(plan=>plan.action==='rivalPlotDetour')))return false;
  if (o.startedAt===null)return !o.closed&&deed.owner===null&&!o.met&&o.queued===null&&o.readyAt===null&&!o.detour;
  if (!isTime(o.startedAt)||o.startedAt>s.time)return false;
  // 접수 종료 뒤 재매물(properties.plot.asking)로 사들일 수 있어 취득 시각 상한은 두지 않는다.
  if (deed.owner && deed.acquiredAt<opens(o))return false;
  if (deed.owner && deed.acquiredAt>=closes(o) && !o.closed)return false;
  if (o.met&&((deed.owner==='player'&&deed.acquiredAt<closes(o))||s.time<opens(o)))return false;
  if (o.closed&&(s.time<closes(o)||o.queued!==null))return false;
  return true;
}
function canRegister(s,a,kind){
  const o=eventOf(s);
  return parked(a,destination[kind]) && (kind==='plot'?s.properties.plot.owner===null&&s.families.player.purse>=LOT_PRICE:!o.met);
}
const isHead=(s,a)=>a.family==='player'&&a===headOf(s,'player');
function options(s,a){
  if(!isHead(s,a))return [];
  const o=eventOf(s),p=phase(s);
  if(p==='ready')return [{id:'startOpportunity',label:'두 약속의 초대장 열기',detail:'양주 빈터 매입과 한성 거래처 면담을 같은 시각에 잡습니다.',enabled:true}];
  if(p==='closed')return [];
  const choices=[];
  if(s.properties.plot.owner===null)choices.push({id:'claimPlot',label:p==='waiting'?'빈터 매입 대기':'빈터 매입',
    detail:'양주 빈터 현장 · 곡식 '+LOT_PRICE+'말 · 보유 하루당 사용료 '+plotRentPerDay+'말',enabled:o.queued!=='plot'&&canRegister(s,a,'plot')});
  if(!o.met)choices.push({id:'meetClient',label:p==='waiting'?'거래처 면담 대기':'거래처 면담',
    detail:'종로 시전 현장 · 이후 한성 한지 판매 시 장당 '+CLIENT_PREMIUM+'말 추가',enabled:o.queued!=='meeting'&&canRegister(s,a,'meeting')});
  return choices;
}
function buyLot(s,buyer){
  const plot = s.properties.plot, wallet = s.families[buyer];
  if(plot.owner!==null||wallet.purse<LOT_PRICE)return false;
  wallet.purse-=LOT_PRICE;
  plot.owner=buyer;
  plot.acquiredAt=s.time;
  plot.asking=null;
  note(s,(buyer==='player'?headName(s)+josa(headName(s),'이/가')+' 윤 가문':rivalName(s)+josa(rivalName(s),'이/가')+' 박 가문')+' 명의로 양주 빈터 문서를 받았다. 매입 대금 '+LOT_PRICE+'말.');
  return true;
}
function confirm(s,kind){
  if(kind==='plot')return buyLot(s,'player');
  eventOf(s).met=true;
  s.families.player.premiums.market.paper=CLIENT_PREMIUM;
  note(s,headName(s)+josa(headName(s),'이/가')+' 종로에서 단골 서책상과 납품 약속을 맺었다. 한지 한 장마다 곡식 1말을 더 받는다.');
  return true;
}
// 경쟁 상인의 우회: 빈터까지 걷고, 도착을 알리고, 사건이 걷어낼 때까지 기다린다.
function detourPlan(){
  return makePlan('rivalPlotDetour',[
    {kind:'walk',to:'plot',tag:'rivalPlotTravel',label:'양주 빈터의 문서를 보러 가는 중'},
    {kind:'signal',event:EVENT,name:'arrive'},
    {kind:'hold',at:'plot',tag:'rivalPlotWait',label:'양주 빈터에서 매입 문서를 살피는 중'}
  ]);
}
function endDetour(s){
  const o=eventOf(s);
  o.readyAt=null;o.detour=false;
  const rival=rivalOf(s);
  if(rival)dropPlan(s,rival,'rivalPlotDetour',resumeWording);
}
function command(s,a,id){
  if(!['startOpportunity','claimPlot','meetClient'].includes(id))return null;
  if(!isHead(s,a))return {ok:false,message:'가주가 직접 참석해야 합니다.'};
  const o=eventOf(s),p=phase(s);
  if(id==='startOpportunity'){
    if(p!=='ready')return {ok:false,message:'이번 약속은 이미 정해졌습니다.'};
    o.startedAt=s.time;
    const rival=rivalOf(s);
    o.detour=Boolean(rival);
    if(rival)pushPlan(s,rival,detourPlan());
    note(s,'양주 빈터 문서를 쓰는 시각에 한성 서책상도 만나자고 한다. '+rivalName(s)+josa(rivalName(s),'이/가')+' 양주로 출발했다.');
    return {ok:true,message:'약속이 잡혔습니다. 양주 빈터 또는 종로 시전으로 가주를 보내세요.'};
  }
  if(p!=='waiting'&&p!=='open')return {ok:false,message:'접수할 수 있는 시각이 아닙니다.'};
  const kind=id==='claimPlot'?'plot':'meeting';
  if(!canRegister(s,a,kind))return {ok:false,message:kind==='plot'?'가주가 양주 빈터에 도착해야 하며, 빈터와 곡식 12말이 필요합니다.':'가주가 종로 시전에 도착해야 하며 면담은 한 번만 가능합니다.'};
  if(o.queued===kind)return {ok:false,message:'이미 현장에서 기다리는 중입니다.'};
  if(p==='waiting'){
    o.queued=kind;
    return {ok:true,message:'가주가 현장에서 기다립니다. 접수 시각 전에 떠나면 대기가 취소됩니다.'};
  }
  return {ok:confirm(s,kind),message:kind==='plot'?'빈터 문서를 받았습니다.':'한성 단골 거래처를 확보했습니다.'};
}
// 경쟁 상인이 빈터에 닿은 순간: 서명 준비 시각을 정한다.
function signal(s,a,name){
  if(name==='arrive'&&a===rivalOf(s)){
    const o=eventOf(s);
    o.readyAt=Math.max(s.time,opens(o))+RIVAL_SIGNING;
  }
}
// 매각 없이 끝난 빈터는 접수가 끝난 다음 날 아침 다시 매물(asking)로 나온다.
function relist(s,o){
  const plot=s.properties.plot;
  if(o.closed&&plot.owner===null&&plot.asking===null&&clock(s).day>clock({time:closes(o)}).day)plot.asking=LOT_PRICE;
}
function tick(s){
  const o=eventOf(s);
  if(o.startedAt===null)return;
  relist(s,o);
  // 우회하던 박 가문 가주가 죽어 계획이 사라졌으면 우회도 끝난 것으로 맞춘다.
  if(o.detour&&!rivalOf(s)?.plans.some(plan=>plan.action==='rivalPlotDetour')){o.detour=false;o.readyAt=null;}
  if(!o.closed){
    const a=headOf(s,'player'),r=rivalOf(s);
    if(o.queued&&!(a&&canRegister(s,a,o.queued))){
      o.queued=null;note(s,'가주가 현장 접수 조건을 벗어나 대기를 취소했다.');
    }
    const p=phase(s);
    if(p==='open'){
      if(o.queued){confirm(s,o.queued);o.queued=null;}
      if(!s.properties.plot.owner&&r&&currentStep(r)?.tag==='rivalPlotWait'&&r.at==='plot'&&s.time>=o.readyAt)
        buyLot(s,'rival');
    }
    if((s.properties.plot.owner||p==='closed')&&o.detour)endDetour(s);
    if(p==='closed'){
      o.closed=true;o.queued=null;
      if(!o.met)note(s,'한성 서책상의 면담 시간이 끝났다.');
      if(!s.properties.plot.owner)note(s,'양주 빈터의 매입 접수가 끝났다. 이번에는 주인이 정해지지 않았다.');
    }
  }
}
registerEvent(EVENT,{fresh:freshOpportunity,options,command,tick,signal,validate:validOpportunity});
