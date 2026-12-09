import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {items} from '../data/items.mjs';
import {itemArt, itemArtKeys, portraitSrc, isPixelFace, portraitKeyOf, shopArt, originHeadPortrait} from '../art.mjs';
import {fresh, personView} from '../simulation.mjs';
import {originCards} from '../origin-view.mjs';
import {buildSheet} from '../build-view.mjs';

const exists = p => fs.existsSync(new URL('../' + p.replace('./', ''), import.meta.url));

test('물품 그림 21종은 모두 있는 파일이고 데이터 키와 맞는다', () => {
  const keys = itemArtKeys();
  assert.equal(keys.length, 21);
  for (const k of keys) { assert.ok(items[k], k); assert.ok(exists(itemArt(k)), k); }
  assert.equal(itemArt('herb'), null);
  assert.equal(itemArt(undefined), null);
  assert.equal(itemArt('../x'), null);
});
test('초상 키: 새 키는 도트 원본, 옛 키는 webp, 모르는 키는 기본 얼굴', () => {
  for (const k of ['headF', 'jumo', 'elder', 'cake', 'trader', 'maid', 'official', 'default']) { assert.ok(exists(portraitSrc(k)), k); assert.ok(isPixelFace(k)); }
  for (const k of ['head', 'apprentice', 'porter', 'rival']) { assert.equal(portraitSrc(k), './portraits/' + k + '.webp'); assert.ok(exists(portraitSrc(k))); assert.equal(isPixelFace(k), false); }
  assert.equal(portraitSrc('master'), portraitSrc('default'));
  assert.equal(portraitSrc(undefined), portraitSrc('default'));
});
test('portraitKeyOf: 저장된 portrait 우선, 여성 가족 도제 모습은 maid', () => {
  assert.equal(portraitKeyOf({portrait: 'cake', look: 'master'}), 'cake');
  assert.equal(portraitKeyOf({look: 'apprentice', kin: {sex: 'f'}}), 'maid');
  assert.equal(portraitKeyOf({look: 'apprentice', kin: {sex: 'm'}}), 'apprentice');
  assert.equal(portraitKeyOf({look: 'porter'}), 'porter');
});
test('사업장 그림: 3단 업종은 type+tier, 공통 장소는 단 없음, 모르면 null', () => {
  for (const t of ['paperShop', 'brewery', 'riceCake']) for (const n of [1, 2, 3]) assert.ok(exists(shopArt(t, n)), t + n);
  for (const t of ['stall', 'lot', 'market', 'office', 'home']) assert.ok(exists(shopArt(t)), t);
  assert.equal(shopArt('paperShop', 9), shopArt('paperShop', 3));
  assert.equal(shopArt('apothecary', 1), null);
});
test('출신 가주 초상: 남 출신별, 여 headF(주막은 주모)', () => {
  assert.deepEqual(['artisan', 'tavern', 'cake', 'trader'].map(o => originHeadPortrait(o, 'm')), ['head', 'head', 'cake', 'trader']);
  assert.deepEqual(['artisan', 'tavern', 'cake', 'trader'].map(o => originHeadPortrait(o, 'f')), ['headF', 'jumo', 'headF', 'headF']);
});
test('새 판 가주 초상이 출신·성별을 따르고 저장이 그대로 로드된다', () => {
  const s = fresh(undefined, 'core', {origin: 'cake', head: {name: '가', sex: 'f', bonus: {}}});
  assert.equal(s.people.find(p => p.head && p.family === 'player').portrait, 'headF');
  const t = fresh(undefined, 'core', {origin: 'trader', head: {name: '나', sex: 'm', bonus: {}}});
  assert.equal(t.people.find(p => p.head && p.family === 'player').portrait, 'trader');
});
test('출신 카드·짓기 카드가 그림 경로를 준다', () => {
  const cards = originCards();
  assert.deepEqual(cards.map(c => c.portrait), ['head', 'head', 'cake', 'trader']);
  assert.deepEqual(cards.map(c => c.shop.art), ['./art/shops/source/paperShop-1-native-384x256.png', './art/shops/source/brewery-1-native-384x256.png', './art/shops/source/riceCake-1-native-384x256.png', './art/shops/source/stall-native-384x256.png']);
  for (const c of cards) assert.ok(exists(c.shop.art));
});
