import test from 'node:test';
import assert from 'node:assert/strict';
import {carrying, fresh, command, tick, loadGame, personView, price, held, spots} from '../simulation.mjs';
import {opportunityView, clientBonus} from '../opportunity.mjs';
import {quoteSell} from '../engine/market.mjs';

const person=(s,id)=>s.people.find(a=>a.id===id);
const rivalCargo=s=>held(s, carrying('rival', 'rival', 'paper'));
function order(s,id,action,to){
  const response=command(s,id,action,to);assert.ok(response.ok,response.message);
}
function travel(s,place){
  order(s,'master','move',place);
  for(let t=0;t<90&&person(s,'master').at!==place;t+=.25)tick(s,.25);
  assert.equal(person(s,'master').at,place);
}
function load(s){const resumed=loadGame(JSON.stringify(s));assert.ok(resumed,'save accepted');return resumed;}

test('a new invitation uses the current clock even on day 100; the master must travel to the sale',()=>{
  const s=fresh();s.time=360*99;
  order(s,'master','startOpportunity');
  let v=opportunityView(s);assert.equal(v.phase,'waiting');assert.equal(v.opensAt,s.time+54);
  assert.equal(command(s,'master','startOpportunity').ok,false);
  assert.equal(command(s,'master','claimPlot').ok,false);
  travel(s,'plot');order(s,'master','claimPlot');
  assert.equal(opportunityView(s).landOwner,null);
  const before=s.families.player.purse;tick(s,v.opensAt-s.time+.25);
  assert.equal(opportunityView(s).landOwner,'master');assert.equal(s.families.player.purse,before-v.landPrice);
  assert.equal(command(s,'master','claimPlot').ok,false);
  travel(s,'market');assert.equal(command(s,'master','meetClient').ok,false);
  const restored=load(s);assert.equal(opportunityView(restored).phase,'closed');
  const rentAt=opportunityView(restored).nextRentAt;
  tick(restored,rentAt-restored.time+.25);assert.equal(restored.families.player.purse,before-v.landPrice+v.rentPerDay);
});

test('an early sign-in is cancelled on departure, and the rival pays the same price at the Yangju site',()=>{
  const s=fresh();order(s,'master','startOpportunity');travel(s,'market');
  order(s,'master','meetClient');order(s,'master','move','home');tick(s,1);
  assert.equal(opportunityView(s).queued,null);assert.equal(clientBonus(s),0);
  const v=opportunityView(s);tick(s,v.opensAt-s.time);
  assert.equal(opportunityView(s).landOwner,null);assert.equal(person(s,'rival').at,'plot');
  const onSite=load(s);
  // 박 가문 지물전 직원이 팔아 지갑이 움직이므로, 빈터를 사는 바로 그 한 단계의 지갑 차이를 본다.
  let paid=null;
  for(let step=0;step<64*12&&paid===null;step++){
    const purse=onSite.families.rival.purse;tick(onSite,1/64);
    if(opportunityView(onSite).landOwner==='rival')paid=purse-onSite.families.rival.purse;
  }
  assert.equal(paid,v.landPrice);
  assert.equal(clientBonus(onSite),0);
});

test('meeting unlocks recurring premiums on actual market sales; the shop staff keep selling during the detour and Park is left with no plan after it',()=>{
  const s=fresh();tick(s,11);
  assert.equal(person(s,'rival').plans.length,0,'박만길은 계획 없이 시작한다');
  const initialSales=s.mandates.rival.sales;
  order(s,'master','startOpportunity');
  assert.deepEqual(person(s,'rival').plans.map(plan=>plan.action),['rivalPlotDetour']);
  assert.equal(rivalCargo(s),0);
  order(s,'apprentice','produce');order(s,'porter','haul');travel(s,'market');
  order(s,'master','meetClient');const saved=load(s);
  saved.speed=0;const now=saved.time;tick(saved,30);assert.equal(saved.time,now);saved.speed=1;
  for(const g of [s,saved]){
    tick(g,opportunityView(g).opensAt-g.time+.25);assert.equal(clientBonus(g),1);
    const cash=g.families.player.purse,total=quoteSell(g,'market','paper',4)+4;
    order(g,'master','pickUp',{holder:'stall',item:'paper'});order(g,'master','sell',{item:'paper'});assert.equal(g.families.player.purse,cash+total);
    travel(g,'plot');assert.equal(command(g,'master','claimPlot').ok,false);
    for(let elapsed=0;elapsed<150&&g.mandates.rival.sales===initialSales;elapsed+=.25)tick(g,.25);
    assert.ok(g.mandates.rival.sales>initialSales,'우회 중에도 지물전 직원이 판다');
    tick(g,60);
    assert.equal(g.events.yangjuAppointment.detour,false);
    assert.equal(person(g,'rival').plans.length,0,'우회가 끝나면 박만길의 계획이 걷힌다');
  }
  assert.deepEqual(s,saved);assert.deepEqual(s,load(saved));
});

test('no rich-by-default land transfer when even an on-site rival has insufficient cash',()=>{
  // 지물전이 팔아 돈이 들어오지 않게 지갑·운영비·선반 닥을 비운다(AI는 지갑 예비 때문에 다시 채우지 못한다).
  const s=fresh();s.families.rival.purse=0;s.mandates.rival.budget=0;
  s.ledger.consume('rival:rival:shelf:bark',4);
  order(s,'master','startOpportunity');
  tick(s,69);const v=opportunityView(load(s));assert.equal(v.phase,'closed');
  assert.equal(v.landOwner,null);assert.equal(v.met,false);
  assert.equal(s.families.rival.purse,0);
});

test('every leg of the rival detour survives a save while the shop staff keep working',()=>{
  for(const initialTime of [2,16,39]){
    const s=fresh();tick(s,initialTime);
    order(s,'master','startOpportunity');
    // 박만길에게는 우회 계획 하나뿐이다. 직원은 그대로 일한다.
    assert.deepEqual(person(s,'rival').plans.map(plan=>plan.action),['rivalPlotDetour']);
    let restored=load(s);
    for(let t=0;t<125;t+=.5){
      tick(s,.5);tick(restored,.5);
      assert.deepEqual(restored,s);
      if(personView(s, 'rival').task.startsWith('rivalPlot'))assert.equal(rivalCargo(s),0);
      restored=load(restored);
    }
    assert.equal(s.events.yangjuAppointment.detour,false);
    assert.equal(person(s,'rival').plans.length,0);
    assert.equal(opportunityView(s).landOwner,'rival');
  }
});
