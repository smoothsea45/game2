import test from 'node:test';
import assert from 'node:assert/strict';
import {command,fresh,loadGame,tick} from '../simulation.mjs';
import {propertyView} from '../estate.mjs';
import {opportunityView} from '../opportunity.mjs';

test('property titles use the same family ids across business, residence and purchased land',()=>{
  const s=fresh();
  assert.equal(propertyView(s,'home').owner,'player');
  assert.equal(propertyView(s,'workshop').owner,'player');
  assert.equal(propertyView(s,'rival').owner,'rival');
  assert.equal(propertyView(s,'plot').kind,'unowned');
  assert.equal(propertyView(s,'market').kind,'public');
  assert.equal(propertyView(s,'yangju').kind,'public');
  assert.equal(propertyView(s,'unknown'),null);
  assert.equal(Object.hasOwn(s.properties,'market'),false);
});

function ownDeed(family){
  // 가주가 접수해 사는 길, 또는 가주가 비운 사이 경쟁 상인이 사는 길.
  const s=fresh();
  assert.ok(command(s,'master','startOpportunity').ok);
  if(family==='player'){
    assert.ok(command(s,'master','move','plot').ok);
    for(let t=0;t<90&&s.people[0].at!=='plot';t+=.25)tick(s,.25);
    assert.ok(command(s,'master','claimPlot').ok);
  }
  const opens=opportunityView(s).opensAt;
  tick(s,opens-s.time+7);
  assert.equal(s.properties.plot.owner,family);
  return s;
}

for(const family of ['player','rival']){
  test('a '+family+' deed pays rent into the family purse and keeps its schedule through a save',()=>{
    const s=ownDeed(family);
    const property=propertyView(s,'plot');
    assert.equal(property.nextRentAt,property.acquiredAt+360);
    assert.equal(property.rentPerDay,4);
    const purse=()=>s.families[family].purse;
    tick(s,property.nextRentAt-s.time-.25);
    assert.equal(s.properties.plot.rentDays,0);
    const before=purse();
    tick(s,.25);
    assert.equal(s.properties.plot.rentDays,1);
    assert.equal(purse(),before+4);
    const restored=loadGame(JSON.stringify(s));
    assert.ok(restored);
    tick(restored,1);
    assert.equal(restored.properties.plot.rentDays,1);
    assert.equal(restored.families[family].purse,purse());
  });
}

test('an invalid owner or an unknown event field cannot override registered rights',()=>{
  const invalid=JSON.parse(JSON.stringify(fresh()));
  invalid.properties.plot.owner='master';
  assert.equal(loadGame(JSON.stringify(invalid)),null);
  const duplicated=JSON.parse(JSON.stringify(fresh()));
  duplicated.events.yangjuAppointment.landOwner='master';
  assert.equal(loadGame(JSON.stringify(duplicated)),null);
});
