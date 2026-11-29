import test from 'node:test';
import assert from 'node:assert/strict';
import {carrying, fresh, command, tick, loadGame, personView, price, held, spots} from '../simulation.mjs';
import {opportunityView, clientBonus} from '../opportunity.mjs';

const person=(s,id)=>s.people.find(a=>a.id===id);
const rivalCargo=s=>held(s, carrying('rival', 'rival', 'paper'));
const rivalShelf=s=>held(s, {owner: 'rival', place: 'rival', role: 'shelf', item: 'paper'});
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
  const onSite=load(s);tick(onSite,6.5);
  assert.equal(opportunityView(onSite).landOwner,'rival');assert.equal(opportunityView(onSite).rivalPurse,v.rivalPurse-v.landPrice);
  assert.equal(clientBonus(onSite),0);
});

test('meeting unlocks recurring premiums on actual market sales; a carrying rival resumes the original delivery',()=>{
  const s=fresh();tick(s,11);assert.equal(personView(s, 'rival').task,'rivalDeliver');
  const held=rivalCargo(s),initialSales=s.counters.rivalSales;
  assert.ok(held>0);order(s,'master','startOpportunity');
  assert.equal(rivalCargo(s),held);
  order(s,'apprentice','produce');order(s,'porter','haul');travel(s,'market');
  order(s,'master','meetClient');const saved=load(s);
  saved.speed=0;const now=saved.time;tick(saved,30);assert.equal(saved.time,now);saved.speed=1;
  for(const g of [s,saved]){
    tick(g,opportunityView(g).opensAt-g.time+.25);assert.equal(clientBonus(g),1);
    const base=price(g),cash=g.families.player.purse;order(g,'master','sell');assert.equal(g.families.player.purse,cash+4*(base+1));
    travel(g,'plot');assert.equal(command(g,'master','claimPlot').ok,false);
    for(let elapsed=0;elapsed<90&&g.counters.rivalSales===initialSales;elapsed+=.25)tick(g,.25);
    assert.equal(g.counters.rivalSales,initialSales+1);
    assert.equal(rivalCargo(g),0);
  }
  assert.deepEqual(s,saved);assert.deepEqual(s,load(saved));
});

test('no rich-by-default land transfer when even an on-site rival has insufficient cash',()=>{
  const s=fresh();s.families.rival.purse=0;order(s,'master','startOpportunity');
  tick(s,69);const v=opportunityView(load(s));assert.equal(v.phase,'closed');
  assert.equal(v.landOwner,null);assert.equal(v.met,false);
});

test('every leg of the rival detour survives a save without replacing an interrupted shipment or work timer',()=>{
  for(const initialTime of [2,16,39]){
    const s=fresh();tick(s,initialTime);
    const prior=personView(s, 'rival').task;order(s,'master','startOpportunity');
    // 우회 계획 밑에 원래 계획이 그대로 남는다.
    const below=person(s,'rival').plans[1];
    assert.equal(below.steps[below.i].tag,prior);
    const cargo=rivalCargo(s),shop=rivalShelf(s);
    let restored=load(s);
    for(let t=0;t<125;t+=.5){
      tick(s,.5);tick(restored,.5);
      assert.deepEqual(restored,s);
      if(personView(s, 'rival').task.startsWith('rivalPlot')){
        assert.equal(rivalCargo(s),cargo);
        assert.equal(rivalShelf(s),shop);
      }
      restored=load(restored);
    }
    assert.equal(s.events.yangjuAppointment.detour,false);
    assert.equal(person(s,'rival').plans.length,1);
    assert.equal(opportunityView(s).landOwner,'rival');
  }
});
