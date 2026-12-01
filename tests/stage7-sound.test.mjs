// 7-5 소리: 신호 → 소리 이름 순수 함수와 합성기의 무소음(no-op) 안전성.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh} from '../simulation.mjs';
import {words} from '../data/law.mjs';
import {fillText} from '../engine/steps.mjs';
import {CUE_NAMES, clickCue, murmurLevel, newLogLines, soundCues, soundSnapshot} from '../sound-cues.mjs';
import {createSound} from '../sound.js';
import {places as worldPlaces} from '../world.mjs';
import {loadSoundSettings, saveSoundSettings} from '../persistence.mjs';

const at = (g, minutes) => { g.time = (minutes - 7 * 60) / 4; return g; };   // minutes = 7*60 + floor(time*4)
const snap = (g, focus = null) => soundSnapshot(g, focus);
const lineOf = (g, text) => { g.log.unshift({time: g.time, text}); return g; };

test('snapshot is plain, small and does not change the game', () => {
  const g = fresh();
  const before = JSON.stringify(g);
  const s = snap(g, {x: 0, z: 0});
  assert.equal(JSON.stringify(g), before);
  assert.deepEqual(Object.keys(s).sort(), ['crafted', 'hour', 'incidents', 'logLen', 'logTop', 'murmur', 'purse', 'rain', 'time']);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(s))), JSON.stringify(s));
  assert.ok(CUE_NAMES.includes(clickCue));
});

test('hour crossings give paru at 6 and ingyeong at 18, once even over a big jump', () => {
  const g = fresh();
  const a = snap(at(g, 5 * 60 + 59 + 1440));
  const b = snap(at(g, 6 * 60 + 1 + 1440));
  assert.deepEqual(soundCues(a, b, []), ['paru']);
  assert.deepEqual(soundCues(snap(at(g, 17 * 60 + 30)), snap(at(g, 18 * 60 + 1)), []), ['ingyeong']);
  assert.deepEqual(soundCues(snap(at(g, 8 * 60)), snap(at(g, 9 * 60)), []), []);
  assert.deepEqual(soundCues(snap(at(g, 22 * 60)), snap(at(g, 22 * 60 + 8 * 60)), []), ['paru']);
  assert.deepEqual(soundCues(snap(at(g, 8 * 60)), snap(at(g, 8 * 60 + 5 * 1440)), []), ['paru', 'ingyeong']);
  assert.deepEqual(soundCues(snap(at(g, 8 * 60)), snap(at(g, 8 * 60)), []), []);
});

test('purse, crafted and new incident cues', () => {
  const g = fresh();
  const a = snap(g);
  g.families.player.purse += 5;
  assert.deepEqual(soundCues(a, snap(g), []), ['coins']);
  g.families.player.purse -= 9;
  assert.deepEqual(soundCues(snap(g), snap(g), []), []);
  const b = snap(g);
  g.counters.crafted += 1;
  assert.deepEqual(soundCues(b, snap(g), []), ['dung']);
  const c = snap(g);
  g.incidents.active.push({key: 'monsoon', town: null, from: 360, until: 720});
  const d = snap(g);
  assert.equal(d.rain, true);
  assert.deepEqual(soundCues(c, d, []), ['eventBell']);
  assert.deepEqual(soundCues(d, snap(g), []), []);
});

test('log lines from the real law and wedding words map to gong, drum, flute', () => {
  const g = fresh();
  const cases = [
    [fillText(words.trialGuilty, {accused: '최씨', crime: '구타', grade: '곤장'}), 'gong'],
    [fillText(words.trialFalse, {accused: '최씨', plaintiff: '박씨', grade: '장형'}), 'gong'],
    [fillText(words.trialDismissed, {plaintiff: '박씨'}), 'gong'],
    [fillText(words.beatWon, {name: '박씨', target: '최씨', harm: 10}), 'drum'],
    [fillText(words.beatLost, {name: '박씨', target: '최씨'}), 'drum'],
    [fillText(words.robWon, {name: '박씨', target: '최씨'}), 'drum'],
    [fillText(words.robLost, {name: '박씨', target: '최씨'}), 'drum'],
    ['박씨와 한씨가 혼례를 올렸다. 곡식 20말.', 'flute'],
  ];
  for (const [text, cue] of cases) {
    const h = fresh();
    const prev = snap(h);
    lineOf(h, text);
    const next = snap(h);
    const lines = newLogLines(prev, next, h);
    assert.equal(lines.length, 1, text);
    assert.deepEqual(soundCues(prev, next, lines), [cue], text);
  }
  assert.deepEqual(soundCues(snap(g), snap(g), [{text: '평범한 하루였다.'}]), []);
});

test('newLogLines returns only lines added after the old top, at most 10', () => {
  const g = fresh();
  const prev = snap(g);
  for (let i = 0; i < 15; i++) lineOf(g, '줄 ' + i);
  assert.equal(newLogLines(prev, snap(g), g).length, 10);
  const p2 = snap(g);
  lineOf(g, 'a'); lineOf(g, 'b');
  assert.deepEqual(newLogLines(p2, snap(g), g).map(l => l.text), ['b', 'a']);
  assert.deepEqual(newLogLines(null, p2, g), []);
});

test('priority, four-cue cap and null prev', () => {
  const g = fresh();
  const prev = snap(at(g, 17 * 60 + 50));
  g.families.player.purse += 3; g.counters.crafted += 1;
  g.incidents.active.push({key: 'fire', town: 'hanseong', from: 1, until: 361});
  at(g, 18 * 60 + 10);
  const lines = [{text: fillText(words.trialGuilty, {accused: 'a', crime: 'b', grade: 'c'})}, {text: fillText(words.beatWon, {name: 'a', target: 'b', harm: 1})}, {text: '가와 나가 혼례를 올렸다.'}];
  const next = snap(g);
  const cues = soundCues(prev, next, lines);
  assert.deepEqual(cues, ['gong', 'drum', 'flute', 'eventBell']);
  assert.deepEqual(soundCues(prev, next, []), ['eventBell', 'ingyeong', 'coins', 'dung']);
  assert.deepEqual(soundCues(null, next, lines), []);
});

test('murmurLevel: market 1, far 0, linear between, night x0.2, null 0', () => {
  const g = fresh();
  at(g, 12 * 60);
  const m = Object.values(worldPlaces).find(p => p.initialType === 'market').model;
  assert.equal(murmurLevel({x: m.x, z: m.z}, g), 1);
  assert.equal(murmurLevel(null, g), 0);
  assert.equal(murmurLevel({x: m.x + 500, z: m.z + 500}, g), 0);
  const mid = murmurLevel({x: m.x + 34, z: m.z}, g);
  assert.ok(mid > 0 && mid < 1);
  at(g, 23 * 60);
  assert.ok(Math.abs(murmurLevel({x: m.x, z: m.z}, g) - 0.2) < 1e-9);
});


test('sound.js is a silent no-op without AudioContext, and sound settings survive missing localStorage', () => {
  const s = createSound({getSettings: () => ({on: true, volume: 'high'})});
  assert.doesNotThrow(() => { s.play('moktak'); s.unlock(); s.play('gong'); s.setBackground({murmur: 1, rain: true}); s.applySettings(); });
  assert.equal(s.state().unlocked, false);
  assert.deepEqual(loadSoundSettings(), {on: true, volume: 'mid'});
  assert.doesNotThrow(() => saveSoundSettings({on: false, volume: 'low'}));
  globalThis.localStorage = {v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; }};
  try {
    saveSoundSettings({on: false, volume: 'low'});
    assert.deepEqual(loadSoundSettings(), {on: false, volume: 'low'});
    globalThis.localStorage.v = '{bad';
    assert.deepEqual(loadSoundSettings(), {on: true, volume: 'mid'});
  } finally { delete globalThis.localStorage; }
});
