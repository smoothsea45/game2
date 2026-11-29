// node tests/golden/record.mjs — regenerate the golden files from the current engine.
import {writeFileSync} from 'node:fs';
import {render, scriptNames} from './scripts.mjs';

for (const name of scriptNames) {
  const text = render(name);
  writeFileSync(new URL(`./${name}.json`, import.meta.url), text);
  console.log(name, JSON.parse(text).snapshots.length, 'snapshots');
}
