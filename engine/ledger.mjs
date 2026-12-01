// 재고 장부. 주소 문자열 'owner:place:role:item:tag' -> 수량 (Map).
// 장소 칸을 비우면 인물이 든 짐이다: 'owner::personId:item'.
// tag는 수탁 건물 구분용이며 보통 비어 있다. 정식 표기는 tag가 비면 생략한다.
// 장부는 월드 정보를 모른다. 알려진 주소인지는 생성 때 받은 validate가 판단한다.

// 같은 주소는 매 단계 수천 번 만들어진다(위임·시장·짐). 만든 문자열을 칸별 Map에 기억해 두고 같은 문자열을 돌려준다(7-3 성능).
const made = new Map();
let madeCount = 0;
const badPart = part => typeof part !== 'string' || part.includes(':');
export function address(owner, place, role, item, tag = '') {
  const known = made.get(owner)?.get(place)?.get(role)?.get(item)?.get(tag);
  if (known !== undefined) return known;
  if (badPart(owner) || badPart(place) || badPart(role) || badPart(item) || badPart(tag)) throw new Error('Invalid address part');
  if (!owner || !role || !item) throw new Error('Invalid address part');
  const text = tag ? `${owner}:${place}:${role}:${item}:${tag}` : `${owner}:${place}:${role}:${item}`;
  if (++madeCount > 100000) { made.clear(); madeCount = 1; }
  const at = (m, k) => { let next = m.get(k); if (!next) m.set(k, next = new Map()); return next; };
  at(at(at(at(made, owner), place), role), item).set(tag, text);
  return text;
}

export function parseAddress(text) {
  if (typeof text !== 'string') throw new Error('Invalid address');
  const p = text.split(':');
  if (p.length !== 4 && p.length !== 5) throw new Error('Invalid address');
  const [owner, place, role, item, tag = ''] = p;
  if (!owner || !role || !item) throw new Error('Invalid address');
  if (p.length === 5 && !tag) throw new Error('Invalid address'); // 정식 표기는 빈 tag를 쓰지 않는다
  return {owner, place, role, item, tag};
}

// 정식 표기 변환은 같은 주소 문자열로 매 tick 수천 번 불린다. 결과를 기억해 둔다(잘못된 주소는 던지므로 기억하지 않는다).
const canonical = new Map();
function canon(text) {
  const known = canonical.get(text);
  if (known !== undefined) return known;
  const a = parseAddress(text);
  const key = address(a.owner, a.place, a.role, a.item, a.tag);
  if (canonical.size > 50000) canonical.clear();
  canonical.set(text, key);
  return key;
}

const isCount = n => Number.isSafeInteger(n) && n >= 0;

export class Ledger {
  // validate(parsedAddress) -> boolean, 생략하면 형식만 검사
  constructor({validate = null} = {}) {
    this.rows = new Map();
    this.held = new Map();   // 인물 짐 색인 'owner::personId' -> Map(item -> 수량). rows와 같이 바뀐다(carried가 매 단계 부른다).
    this.validate = validate;
  }

  check(text) {
    const key = canon(text);
    if (this.validate && !this.validate(parseAddress(key))) throw new Error('Unknown stock address');
    return key;
  }

  // 정식 표기는 입력과 같으므로(canon은 형식 검사만 한다) 있는 칸은 바로 찾는다. 없을 때만 형식을 검사한다.
  get(text) {
    const n = this.rows.get(text);
    if (n !== undefined) return n;
    return canonical.get(text) === text ? 0 : this.rows.get(canon(text)) ?? 0;   // 정식 표기로 이미 확인한 빈 칸은 바로 0
  }

  // from/to 가 null이면 생산·소비. 검사를 모두 마친 뒤에만 바꾼다.
  move(from, to, count) {
    if (!isCount(count)) throw new Error('Invalid stock quantity');
    if (from === null && to === null) throw new Error('Missing stock address');
    const a = from === null ? null : this.check(from);
    const b = to === null ? null : this.check(to);
    if (a && b && parseAddress(a).item !== parseAddress(b).item) throw new Error('Cannot change item in transit');
    if (count === 0 || a === b) return 0;
    if (a && this.get(a) < count) throw new Error('Insufficient stock');
    if (b && !Number.isSafeInteger(this.get(b) + count)) throw new Error('Stock overflow');
    if (a) this.#set(a, this.get(a) - count);
    if (b) this.#set(b, this.get(b) + count);
    return count;
  }

  // 가진 만큼만 옮긴다(steps의 max). 옮긴 수량을 돌려준다.
  moveUpTo(from, to, max) {
    if (!isCount(max)) throw new Error('Invalid stock quantity');
    const n = from === null ? max : Math.min(max, this.get(from));
    return this.move(from, to, n);
  }

  produce(to, count) { return this.move(null, to, count); }
  consume(from, count) { return this.move(from, null, count); }

  #set(key, qty) {
    if (qty === 0) this.rows.delete(key); else this.rows.set(key, qty);
    this.#index(key, qty);
  }

  // 짐 칸('owner::personId:item', tag 없음)만 색인한다.
  #index(key, qty) {
    const i = key.indexOf(':');
    if (key[i + 1] !== ':') return;
    const j = key.indexOf(':', i + 2);
    if (key.indexOf(':', j + 1) !== -1) return;
    const holder = key.slice(0, j), item = key.slice(j + 1);
    let m = this.held.get(holder);
    if (qty === 0) { if (m) { m.delete(item); if (!m.size) this.held.delete(holder); } return; }
    if (!m) this.held.set(holder, m = new Map());
    m.set(item, qty);
  }

  // 인물이 든 짐 {item -> 수량}(읽기 전용, 없으면 undefined).
  heldBy(owner, person) { return this.held.get(owner + '::' + person); }

  // 조건에 맞는 칸의 [주소 객체, 수량] 목록
  entries(filter = null) {
    const out = [];
    for (const [key, quantity] of this.rows) {
      const a = parseAddress(key);
      if (!filter || Object.entries(filter).every(([k, v]) => a[k] === v)) out.push({...a, key, quantity});
    }
    return out;
  }

  // 물품별 총량 {item: qty}. filter로 일부만 합산 가능.
  totals(filter = null) {
    const out = {};
    for (const e of this.entries(filter)) out[e.item] = (out[e.item] ?? 0) + e.quantity;
    return out;
  }

  total(item) { return this.totals({item})[item] ?? 0; }

  toObject() { return Object.fromEntries(this.rows); }

  // JSON.stringify(ledger)가 {주소:수량} 객체를 만든다.
  toJSON() { return this.toObject(); }

  static fromObject(obj, opts = {}) {
    const ledger = new Ledger(opts);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Invalid stock');
    for (const [key, qty] of Object.entries(obj)) {
      if (!Number.isSafeInteger(qty) || qty <= 0) throw new Error('Invalid stock quantity');
      if (canon(key) !== key) throw new Error('Invalid address');
      ledger.check(key);
      ledger.rows.set(key, qty);
      ledger.#index(key, qty);
    }
    return ledger;
  }

  clone() {
    const c = new Ledger({validate: this.validate});
    c.rows = new Map(this.rows);
    for (const [key, qty] of c.rows) c.#index(key, qty);
    return c;
  }
}

// 총량 보존 검사: 이동은 총량을 바꾸지 않는다. 생산·소비만 expected로 허용한다.
// before: ledger.totals() 스냅샷, expected: {item: 순증감}. 어긋난 물품 목록을 돌려준다(비면 정상).
export function conservationErrors(before, ledger, expected = {}) {
  const after = ledger.totals();
  const errors = [];
  for (const item of new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(expected)])) {
    const want = (before[item] ?? 0) + (expected[item] ?? 0);
    const got = after[item] ?? 0;
    if (want !== got) errors.push({item, want, got});
  }
  return errors;
}

export function assertConserved(before, ledger, expected = {}) {
  const errors = conservationErrors(before, ledger, expected);
  if (errors.length) throw new Error('Stock not conserved: ' + JSON.stringify(errors));
}
