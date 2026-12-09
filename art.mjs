// 도트 그림 경로 규칙(순수). 파일 목록은 정적이라 네트워크로 확인하지 않는다. 그림이 없으면 null → 화면이 옛 선 아이콘으로 되돌아간다.
const ITEMS = ['rice', 'bark', 'paper', 'thickPaper', 'patternPaper', 'ricePaste', 'nuruk', 'liquor', 'clearWine', 'soju', 'charcoal',
  'riceCake', 'jeolpyeon', 'yakgwa', 'honey', 'sesame', 'sesameOil', 'cotton', 'cloth', 'fineCloth', 'dyedCloth'];
const itemSet = new Set(ITEMS);
export const itemArtKeys = () => [...ITEMS];
export const itemArt = item => itemSet.has(item) ? `./art/items/source/${item}-native-128x128.png` : null;

const NEW_FACES = ['headF', 'jumo', 'elder', 'cake', 'trader', 'maid', 'official', 'default'];
const OLD_FACES = ['head', 'apprentice', 'porter', 'rival'];
export const newFaceKeys = () => [...NEW_FACES];
export const isPixelFace = key => NEW_FACES.includes(key) || !OLD_FACES.includes(key);
// 초상 키 → 그림 경로. 새 키는 도트 원본, 옛 키는 webp, 모르는 키·빈 값은 기본 얼굴.
export function portraitSrc(key) {
  if (OLD_FACES.includes(key)) return `./portraits/${key}.webp`;
  return `./art/portraits/source/${NEW_FACES.includes(key) ? key : 'default'}-native-208x156.png`;
}
// 사람 → 초상 키(저장은 그대로 portrait ?? look). 여성 가족이 도제 모습이면 일꾼 여성 그림.
export const portraitKeyOf = p => p.portrait ?? (p.look === 'apprentice' && p.kin?.sex === 'f' ? 'maid' : p.look);

const SHOP_TYPES = ['paperShop', 'brewery', 'riceCake'];
const PLACE_ART = ['stall', 'lot', 'market', 'office', 'home'];
// 사업장 그림: 3단 업종은 type+tier, 나머지(좌판·빈터·시전·관아·본가)는 단 없음. 없으면 null.
export function shopArt(type, tier = 1) {
  if (SHOP_TYPES.includes(type)) {
    const t = Math.min(3, Math.max(1, Math.trunc(tier) || 1));
    return `./art/shops/source/${type}-${t}-native-384x256.png`;
  }
  return PLACE_ART.includes(type) ? `./art/shops/source/${type}-native-384x256.png` : null;
}

// 출신 가주 초상: 남 가주는 출신별, 여 가주는 headF(주막은 주모).
const MALE_HEAD = {artisan: 'head', tavern: 'head', cake: 'cake', trader: 'trader'};
export const originHeadPortrait = (origin, sex = 'm') => sex === 'f' ? (origin === 'tavern' ? 'jumo' : 'headF') : MALE_HEAD[origin] ?? 'head';
