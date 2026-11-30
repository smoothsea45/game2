// 3단계 완료 기준 대본: 구혼 → 혼례 → 자녀 → 성인 → 가주 사망 → 승계 → 새 가주가 판매·위임 명령 → 저장·불러오기.
// 공개 명령(command·tick·chooseSuccessor)과 읽기 함수만 쓴다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chooseSuccessor, clock, command, familyView, fresh, headOf, held, loadGame, options, personView, setYearsPerDay, spots, tick, workshopCommand} from '../simulation.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const idle = (s, id) => personView(s, id).mode === 'idle' && person(s, id).plans.length === 0;
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); };
// 조건이 설 때까지 1초씩 돈다. 한도를 넘으면 대본이 막힌 것이다.
function until(s, cond, why, max = 600) {
  for (let i = 0; i < max && !cond(); i++) tick(s, 1);
  assert.ok(cond(), 'script stalled: ' + why + ' (t=' + Math.round(s.time) + ')');
}
// 취향이 덕담인 여자 후보(종로 시전 고을)와 덕담·선물을 번갈아 건네면 곡식 6말로 마음을 얻는다.
function courtAndWed(s) {
  const bride = s.residents.find(r => r.sex === 'f' && r.taste === 'talk' && r.town === 'hanseong');
  assert.ok(bride, 'a talk-loving bride in Hanseong');
  ok(s, 'master', 'move', 'market');
  until(s, () => person(s, 'master').at === 'market' && idle(s, 'master'), 'master at market');
  for (let i = 0; i < 2; i++) { ok(s, 'master', 'labor'); until(s, () => idle(s, 'master'), 'labor'); }       // 곡식을 벌어 둔다
  for (const how of ['court', 'gift', 'court', 'gift', 'court']) {
    ok(s, 'master', how, {resident: bride.id});
    until(s, () => idle(s, 'master'), how);
  }
  assert.ok(bride.court.progress >= 100, 'won her heart: ' + bride.court.progress);
  ok(s, 'master', 'wedding', {resident: bride.id});
  return bride;
}
// 집에서 아이를 시도한다. 성공할 때까지 날마다 한 번.
function haveChild(s) {
  const wife = () => person(s, person(s, 'master').kin.spouse);
  for (let tries = 0; tries < 8; tries++) {
    ok(s, 'master', 'move', 'home');
    until(s, () => person(s, 'master').at === 'home' && idle(s, 'master') && wife().at === 'home' && idle(s, wife().id), 'couple at home');
    ok(s, 'master', 'seekChild');
    until(s, () => idle(s, 'master'), 'seekChild');
    if (wife().kin.expecting) return wife();
    const day = clock(s).day;
    until(s, () => clock(s).day !== day, 'next day', 400);
  }
  assert.fail('no child in 8 tries');
  return null;
}
const kidOf = (s, wife) => s.people.find(p => p.kin?.parents[1] === wife.name);

// 가주가 60세에 죽는 날(4년/턴이면 11일째, 1년/턴이면 41일째)을 기다린다. 새 날마다 플레이어는 아무것도 하지 않는다.
function playToDeath(s) {
  until(s, () => s.families.player.succession !== null || headOf(s, 'player')?.id !== 'master', 'the head dies', 60 * 360);
}
// 새 가주가 판매·위임 명령을 낸다.
function actAsNewHead(s, id) {
  assert.equal(headOf(s, 'player').id, id);
  assert.ok(options(s, id).some(o => o.id === 'buy'));
  ok(s, id, 'move', 'market');
  until(s, () => person(s, id).at === 'market' && idle(s, id), 'new head at market');
  ok(s, 'apprentice', 'produce');                            // 장인이 한지를 지어
  until(s, () => held(s, spots.shopPaper) >= 4, 'paper made', 120);
  ok(s, 'porter', 'haul');                                   // 짐꾼이 시전으로 나른다
  until(s, () => idle(s, 'porter') && held(s, spots.stallPaper) > 0, 'paper at the stall');
  const purse = s.families.player.purse;
  ok(s, id, 'pickUp', {holder: 'stall', item: 'paper'});
  ok(s, id, 'sell', {item: 'paper'});
  until(s, () => idle(s, id), 'sale');
  assert.ok(s.families.player.purse > purse, 'the sale brought grain');
  ok(s, id, 'labor');                                        // 판매 대금과 별개로 곡식을 번다
  until(s, () => idle(s, id), 'labor');
  const reply = workshopCommand(s, 'fund', 3);               // 위임: 운영비를 채우고 켠다
  assert.ok(reply.ok, reply.message);
  assert.ok(workshopCommand(s, 'start').ok);
  tick(s, 2);
}
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };

function script(yearsPerDay, naming) {
  const s = fresh();
  setYearsPerDay(s, yearsPerDay);
  assert.equal(clock(s).day, 1);
  const bride = courtAndWed(s);                                 // 1일째 종로 시전에서
  assert.equal(clock(s).day, 1);
  const wife = person(s, 'master').kin.spouse && person(s, person(s, 'master').kin.spouse);
  assert.equal(wife.name, bride.name);
  haveChild(s);
  until(s, () => kidOf(s, wife), 'the birth', 400 * yearsPerDay);
  const kid = kidOf(s, wife);
  assert.equal(kid.kin.born, s.year);
  const adultAt = 16 / yearsPerDay;                              // 성인이 되기까지 새 날 수
  until(s, () => s.year - kid.kin.born >= 16, 'the child grows up', (adultAt + 2) * 360);
  assert.ok(person(s, 'master'), 'the head is still alive when the child comes of age');
  assert.ok(s.year - person(s, 'master').kin.born < 60);
  if (naming) {
    ok(s, 'master', 'designateHeir', {person: kid.id});
    assert.equal(familyView(s, 'player').nextHeir, kid.id);
  }
  playToDeath(s);
  assert.equal(person(s, 'master'), undefined);
  assert.equal(s.families.player.lineage.filter(l => l.head).map(l => l.name).join(), '윤서진');   // 아내는 먼저 죽었을 수도 있다
  if (naming) {
    assert.equal(s.families.player.succession, null);             // 지명 후계가 바로 이었다
  } else {
    assert.equal(s.speed, 0);
    assert.deepEqual(options(s, kid.id), []);
    assert.equal(command(s, kid.id, 'move', 'market').ok, false);
    assert.deepEqual(s.families.player.succession.candidates.slice(0, 1), [kid.id]);
    roundTrip(s);                                                // 대기 중 저장
    ok0(chooseSuccessor(s, kid.id));
  }
  assert.equal(s.speed, 1);
  actAsNewHead(s, kid.id);
  assert.equal(headOf(s, 'player').role, '가주');
  roundTrip(s);                                                  // 저장 → 불러오기 왕복이 같다
  const back = loadGame(JSON.stringify(s));
  tick(s, 30); tick(back, 30);
  assert.equal(JSON.stringify(s), JSON.stringify(back));
  return s;
}
const ok0 = r => assert.ok(r.ok, r.message);

test('generation script, 4 years per turn: court, wed, child, adult, death, choose a successor, play on, save and load', () => {
  const s = script(4, false);
  assert.ok(s.year >= 1640);
});

test('generation script, 1 year per turn: the same play with a named heir', () => {
  const s = script(1, true);
  assert.ok(s.year >= 1640);
});
