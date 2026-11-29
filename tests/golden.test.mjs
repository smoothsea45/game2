import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {render, scriptNames} from './golden/scripts.mjs';

test('golden scripts replay to the recorded snapshots', () => {
  for (const name of scriptNames) {
    const recorded = readFileSync(new URL(`./golden/${name}.json`, import.meta.url), 'utf8');
    assert.equal(render(name), recorded, name + ' diverged from tests/golden/' + name + '.json');
  }
});
