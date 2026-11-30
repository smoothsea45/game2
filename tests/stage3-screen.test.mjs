// 3-4 화면이 쓰는 순수 함수와 규칙: 철 문자열, 인물 모습, 이름 겹침 피하기, 판매 예상액의 셈 보정.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, options, tick} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {appearance, seasonOf, yearText} from '../screen.mjs';
import {pickName} from '../engine/kin.mjs';
import {kin as rules} from '../data/kin.mjs';
import {scenario} from '../data/scenario-hanji.mjs';
import {goTo} from './support/operating.mjs';

test('season = (day - 1) mod 4', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(seasonOf), ['봄', '여름', '가을', '겨울', '봄', '여름', '봄']);
  const s = fresh();
  assert.equal(yearText(s), '1600년 · 봄');
  s.time = 360; s.year = 1604;
  assert.equal(yearText(s), '1604년 · 여름');
});

test('appearance: women get the woman look, children are 0.65x, engine look is untouched', () => {
  const s = fresh();
  const base = {look: 'porter', kin: {born: 1580, sex: 'm'}};
  assert.deepEqual(appearance(s, base), {look: 'porter', scale: 1});
  assert.deepEqual(appearance(s, {look: 'apprentice', kin: {born: 1580, sex: 'f'}}), {look: 'woman', scale: 1});
  assert.deepEqual(appearance(s, {look: 'porter', kin: {born: 1590, sex: 'm'}}), {look: 'porter', scale: 0.65});
  assert.deepEqual(appearance(s, {look: 'apprentice', kin: {born: 1590, sex: 'f'}}), {look: 'woman', scale: 0.65});
  assert.deepEqual(appearance(s, {look: 'apprentice'}), {look: 'apprentice', scale: 1});
  assert.equal(s.people.find(p => p.id === 'master').look, 'master');
});

test('pickName avoids names of living family members and draws rng once', () => {
  const s = fresh();
  const [first, ...rest] = rules.names.m;
  // 가족 이름을 한 개만 남기고 모두 쓴다: 뽑히는 것은 남은 하나뿐
  s.people = s.people.filter(p => p.family === 'player');
  s.people.forEach((p, i) => { p.name = i < rest.length ? rest[i] : p.name; });
  for (let i = s.people.length; i < rest.length; i++) s.people.push({...s.people[0], id: 'x' + i, name: rest[i]});
  const before = s.rng;
  assert.equal(pickName(s, 'player', 'm'), first);
  assert.notEqual(s.rng, before);
  const once = s.rng;
  // 목록이 모두 쓰였으면 전체 목록에서 뽑는다(여전히 한 번)
  s.people.push({...s.people[0], id: 'y', name: first});
  assert.ok(rules.names.m.includes(pickName(s, 'player', 'm')));
  assert.notEqual(s.rng, once);
});

test('hometown residents do not share a name', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = fresh({...scenario, id: 'names-' + seed, seed});
    for (const town of new Set(s.residents.map(r => r.town))) {
      const names = s.residents.filter(r => r.town === town).map(r => r.name);
      assert.equal(new Set(names).size, names.length, town + ' ' + names);
    }
  }
});

test('sell option preview matches the real sale, including the trade ability bonus', () => {
  for (const trade of [1, 3, 5]) {
    const s = fresh();
    s.people.find(p => p.id === 'master').abilities.trade = trade;
    s.ledger.produce(address('player', 'market', 'stall', 'paper'), 8);
    goTo(s, 'master', 'market');
    assert.ok(command(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'}).ok);
    const choice = options(s, 'master').find(o => o.id === 'sell');
    const total = Number(/곡식 (\d+)말/.exec(choice.detail)[1]);
    const purse = s.families.player.purse;
    assert.ok(command(s, 'master', 'sell', choice.target).ok);
    tick(s, 5);
    assert.equal(s.families.player.purse - purse, total, 'trade ' + trade);
  }
});
