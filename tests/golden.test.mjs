import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {render, scriptNames} from './golden/scripts.mjs';

// 대본마다 따로 비교해 어느 대본이 어긋났는지 바로 보이게 한다.
// 비교는 json 문자열 완전 일치(좌표·remaining은 스냅샷에서 소수 6자리 반올림).
for (const name of scriptNames) {
  test('golden script ' + name + ' replays to the recorded snapshots', () => {
    const recorded = readFileSync(new URL(`./golden/${name}.json`, import.meta.url), 'utf8');
    assert.equal(render(name), recorded, name + ' diverged from tests/golden/' + name + '.json');
  });
}
