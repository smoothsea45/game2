import assert from 'node:assert/strict';
import {test} from 'node:test';
import {carrying, fresh, held, holdingsAtPlace, loadGame, personView, spots} from '../simulation.mjs';

const bark = 'player:workshop:shelf:bark';
const marketBark = 'market:market:seller:bark';
const pickup = 'player:market:pickup:bark:workshop';
const porterBark = 'player::porter:bark';

test('stock belongs to a specific market or workshop across a save, independently of title', () => {
  const s=fresh();
  const yangju='market:yangju:seller:bark';
  s.ledger.move(marketBark,yangju,4);
  const familiesBark='player:rival:shelf:bark';
  s.ledger.move(bark,familiesBark,2);
  const rivalBark='rival:rival:shelf:bark';
  s.ledger.move(familiesBark,rivalBark,1);

  const restored=loadGame(JSON.stringify(s));
  assert.ok(restored);
  assert.equal(held(restored, spots.marketBark),8);
  assert.equal(restored.ledger.get(yangju),4);
  assert.equal(restored.ledger.get(bark),2);
  assert.equal(restored.ledger.get(familiesBark),1);
  assert.equal(restored.ledger.get(rivalBark),5);   // 시작 선반 닥 4 + 옮긴 1
  const rows=holdingsAtPlace(restored,'yangju').filter(r=>r.item==='bark');
  assert.deepEqual(rows,[{owner:'market',placeId:'yangju',holder:'seller',item:'bark',quantity:4}]);
  rows[0].quantity=20;
  assert.equal(restored.ledger.get(yangju),4);
});

test('carried stock follows a person and does not appear at the nearby building', () => {
  const s=fresh();
  s.ledger.move(marketBark,pickup,3);
  s.ledger.move(pickup,porterBark,3);
  const restored=loadGame(JSON.stringify(s));
  assert.ok(restored);
  assert.equal(held(restored, carrying('player', 'porter', 'bark')),3);
  assert.equal(personView(restored,'porter').cargoItem,'bark');
  assert.deepEqual(holdingsAtPlace(restored,'home'),[]);
  assert.ok(holdingsAtPlace(restored,'market').every(row=>row.owner==='market'));
});

test('a transfer to the same balance conserves its full stock; invalid transfers debit nothing', () => {
  const s=fresh(), old=JSON.stringify(s.ledger);
  s.ledger.move(bark,bark,held(s, spots.shopBark));
  assert.equal(JSON.stringify(s.ledger),old);
  for (const to of [
    'unknown:market:seller:bark','player:unknown:shelf:bark','player:plot:shelf:bark',
    'player::unknown:bark','player:workshop:shelf:unknown','player:workshop:shelf:paper'
  ]) {
    assert.throws(()=>s.ledger.move(bark,to,1));
    assert.throws(()=>s.ledger.move(to,bark,1));
    assert.equal(JSON.stringify(s.ledger),old);
  }
  assert.throws(()=>s.ledger.move(bark,pickup,held(s, spots.shopBark)+1));
  assert.equal(JSON.stringify(s.ledger),old);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('restoring rejects a storage role unavailable at its address or a non-canonical balance', () => {
  const edit=fn=>{const raw=JSON.parse(JSON.stringify(fresh()));fn(raw.ledger);return loadGame(JSON.stringify(raw));};
  assert.ok(edit(()=>{}));
  assert.equal(edit(l=>{l['player:market:shelf:bark']=1;}),null);
  assert.equal(edit(l=>{l['player:workshop:shelf:bark']=0;}),null);
  assert.equal(edit(l=>{l['player:workshop:shelf:bark']=1.5;}),null);
  assert.equal(edit(l=>{l['player:workshop:shelf:bark:']=1;}),null);
  assert.equal(edit(l=>{l['unknown:workshop:shelf:bark']=1;}),null);
});
