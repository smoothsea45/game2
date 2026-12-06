import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {items} from '../data/items.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {abilityKeys} from '../data/kin.mjs';
import {tiers} from '../data/core-economy.mjs';
import {glyphs, itemIcons, buildingIcons, abilityIcons} from '../icons.js';

test('모든 물품·건물 유형에 아이콘이 있다', () => {
  for (const key of Object.keys(items)) assert.ok(glyphs[itemIcons[key]], '물품 ' + key);
  for (const key of Object.keys(buildingTypes)) assert.ok(glyphs[buildingIcons[key]], '건물 ' + key);
  assert.deepEqual(Object.keys(abilityIcons), abilityKeys);   // 능력 8종 모두
  for (const name of Object.values(abilityIcons)) assert.ok(glyphs[name], name);
});

test('요구한 행동·도구 아이콘이 모두 정의되어 있다', () => {
  for (const name of ['family','hanok','stall','scroll','menu','make','load','unload','buy','sell','move','hire','fire','expand','delegate','propose','gift','wedding','teach','village'])
    assert.match(glyphs[name] ?? '', /^[Mm]/, name);
});

test('index.html의 data-icon과 하단 도구 aria-label', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, name] of html.matchAll(/data-icon="(\w+)"/g)) assert.ok(glyphs[name], name);
  const bar = html.match(/<nav class="pocket-bar".*?<\/nav>/s)[0];
  const buttons = [...bar.matchAll(/<button[^>]*>/g)].map(m => m[0]);
  assert.equal(buttons.length, 9);   // 5-4: 관직 버튼, 6-4: 송사 버튼, C-1: 핵심 모드 전용 금고 버튼, 고용인 버튼(둘 다 full에서는 hidden)
  assert.equal(buttons.filter(b => b.includes(' hidden')).length, 2);
  for (const b of buttons) assert.match(b, /aria-label="[^"]+"/);
});

test('E-4·E-5: core 물품 17개 글리프가 모두 다르고 glyphs에 있다', () => {
  const core = [...tiers.raw, ...tiers.middle, ...tiers.final];
  assert.equal(core.length, 17);
  const names = core.map(key => itemIcons[key]);
  for (const [i, name] of names.entries()) assert.ok(glyphs[name], core[i]);
  assert.equal(new Set(names).size, 17);
  assert.equal(new Set(names.map(name => glyphs[name])).size, 17);
});
