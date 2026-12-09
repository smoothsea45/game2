// 아이콘 세트: 24 viewBox, 선 SVG(currentColor). 한옥·조선 소재로 새로 그린 것이다.
// 엔진 데이터(물품·건물)에는 icon 필드를 달지 않고(저장·골든 보호) 아래 매핑표로 잇는다.
export const glyphs = {
  // 공통·기존
  book:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1ZM12 6v14',
  sun:'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  pause:'M8 5v14M16 5v14',play:'m8 4 10 8-10 8Z',flag:'M5 22V3q4-3 8 0t7 0l-2 5 2 4q-4 3-8 0t-7 0',
  target:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 2v5m0 10v5M2 12h5m10 0h5',
  frame:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',rotateLeft:'m9 3-4 4 4 4M5 7h8a7 7 0 1 1-6 11',
  rotateRight:'m15 3 4 4-4 4m4-4h-8a7 7 0 1 0 6 11',plus:'M12 5v14M5 12h14',minus:'M5 12h14',
  pointer:'m4 3 5 17 3-6 6 5 2-2-6-5 6-2Z',arrowRight:'m9 5 7 7-7 7',
  feather:'M4 21 16 9m-9 9q-2-7 4-12 4-4 10-4 0 9-6 14-4 3-8 2Z',
  close:'m5 5 14 14M19 5 5 19',
  sheet:'m2 8 10-5 10 5-10 5Zm1 5 9 5 9-5M3 17l9 5 9-5',stall:'M4 10v10h16V10M2 10l3-6h14l3 6q-2 3-5 0-2 3-5 0-2 3-5 0-3 3-5 0Zm5 10v-5h4v5',
  price:'M3 19h18M4 14l5-5 4 3 7-8m-5 0h5v5',haul:'M2 6h3l3 10h10l3-7H6m3 11h1m7 0h1',
  hand:'M6 11V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6q0 6-6 6-3 0-5-3l-4-6q-1-3 2-2Z',
  heart:'M12 20q-8-6-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1q0 5-8 11Z',
  star:'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7Z',
  coin:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m7-2h4v4h-4Z',
  // 하단 도구
  family:'M7 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 20q0-6 6-6t6 6M16 9.5a2.5 2.5 0 1 1 0 5M17 14q5 0 5 6',
  hanok:'M2 11q6-1 10-7 4 6 10 7M5 11v9h14v-9M10 20v-5h4v5',
  scroll:'M7 4h11a2 2 0 0 1 2 2v11H9a2 2 0 0 0-2 2ZM7 4a2 2 0 0 0-2 2v2h2M7 19a2 2 0 0 1-2-2v-1M11 9h6M11 13h6',
  menu:'M4 7h16M4 12h16M4 17h16',
  // 행동
  make:'m13 11 7 7-2 2-7-7M10 4l6 6-3 3-6-6ZM4 20l5-5',
  load:'M3 15h18v5H3ZM12 11V3m-3 3 3-3 3 3M7 15v-2m10 2v-2',
  unload:'M3 15h18v5H3ZM12 3v8m-3-3 3 3 3-3',
  buy:'M5 8h14l-1 12H6ZM9 8a3 3 0 0 1 6 0M12 12v5m-2-2 2 2 2-2',
  sell:'M5 8h14l-1 12H6ZM9 8a3 3 0 0 1 6 0M12 17v-5m-2 2 2-2 2 2',
  move:'M4 19q4-9 8-6t8-9m-4 0h4v4',
  hire:'M6 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 20q0-6 6-6t6 6M18 8v6m-3-3h6',
  fire:'M6 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 20q0-6 6-6t6 6M15 11h6',
  expand:'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  delegate:'M8 3h8v6a4 4 0 0 1-8 0ZM6 21h12M12 13v8',
  propose:'M2 13a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 13a5 5 0 1 0 10 0 5 5 0 1 0-10 0M10 6l2-3 2 3',
  gift:'M4 11h16v9H4ZM3 7h18v4H3ZM12 7v13M12 7q-5-4-5 0M12 7q5-4 5 0',
  wedding:'M12 20q-8-6-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1q0 5-8 11Z',
  teach:'M2 9l10-5 10 5-10 5ZM6 11v5q6 4 12 0v-5M22 9v6',
  // 물품
  bark:'m4 17 12-13 4 3L8 21Zm3-5-3-3m10 0 1-6m0 12 6-1',
  grain:'M12 22V6m0 11q-7-1-7-7 6 0 7 7Zm0-6q7-1 7-7-6 0-7 7Zm0-4q-4-3 0-6 4 3 0 6Z',
  paper:'M6 3h9l4 4v14H6ZM15 3v4h4M9 12h7M9 16h7',
  cotton:'M7 14a3 3 0 0 1 0-6 3 3 0 0 1 5-2 3 3 0 0 1 5 2 3 3 0 0 1 0 6ZM8 21l4-7 4 7',
  cloth:'M4 6q4-3 8 0t8 0v12q-4 3-8 0t-8 0ZM4 12q4-3 8 0t8 0',
  rice:'M4 12h16q0 7-8 7t-8-7ZM6 12q0-6 6-6t6 6M9 21h6',
  liquor:'M9 3h6M10 3v3q-5 2-5 8 0 6 7 6t7-6q0-6-5-8V3M7 13q5 2 10 0',
  // E-4 core 물품 13종(닥·한지·탁주는 위 글리프): 서로 겹치지 않는 그림
  riceSack:'M8 3q4 2 8 0l-1 3q5 2 5 8 0 7-8 7t-8-7q0-6 5-8ZM9 6h6M9 14q3 2 6 0',
  honeyJar:'M7 6h10M8 6v1q-3 2-3 7 0 6 7 6t7-6q0-5-3-7V6M5 12q7 2 14 0M15 2l-2 7',
  sesamePod:'M6 20q-2-10 6-16 8 6 6 16-6 2-12 0ZM12 4v15M9 10h.01M9 14h.01M15 10h.01M15 14h.01',
  charcoal:'M3 19l2-6 5-1 3 5-2 3ZM13 15l2-8 6 2 1 9-6 2ZM15 7l2 8',
  pasteBowl:'M3 13h15q0 6-7.500 6T3 13ZM6 22h9M21 3l-8 9m0 0q-2 0-2 3 3 0 4-2Z',
  nurukCake:'M3 11a9 5 0 1 0 18 0 9 5 0 1 0-18 0M3 11v4q0 4 9 4t9-4v-4M8 9l8 4m0-4-8 4',
  oilBottle:'M10 2h4M11 2v6q-4 2-4 7v5q0 2 2 2h6q2 0 2-2v-5q0-5-4-7V2M7 14h10',
  thickPaper:'M4 8h12v13H4ZM8 4h12v13M7 12h6M7 16h6',
  wineCup:'M4 8h16q0 8-8 8T4 8ZM12 16v4M8 20h8M7 5q2-2 4 0',
  gourd:'M12 2v2m-2 1h4q3 1 3 4 0 2-2 3 3 1 3 5 0 4-6 4t-6-4q0-4 3-5-2-1-2-3 0-3 3-4Z',
  layerCake:'M4 6h16v13H4ZM4 10.500h16M4 14.500h16M9 3v3m6-3v3',
  stampCakes:'M3 15a5 5 0 1 0 10 0 5 5 0 1 0-10 0M11 9a5 5 0 1 0 10 0 5 5 0 1 0-10 0M6 15h4M8 13v4M14 9h4M16 7v4',
  flowerCake:'M8.500 6a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M14.500 10.500a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M12 18a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M5 18a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M2.500 10.500a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M12 12h.01',
  // 건물 유형
  paperShop:'M3 10l9-6 9 6M5 10v10h14V10M9 14h6M9 17h6',
  clothShop:'M4 4v16M20 4v16M4 8h16M4 16h16M9 8v8M15 8v8',
  brewery:'M3 12l9-6 9 6M5 12v8h14v-8M10 20v-4a2 2 0 0 1 4 0v4',
  village:'M2 20h20M4 20v-7l4-3 4 3v7M12 20v-5l4-4 4 4v5',
  lot:'M4 4h4M10 4h4M16 4h4M4 20h4M10 20h4M16 20h4M4 4v4M4 10v4M4 16v4M20 4v4M20 10v4M20 16v4',
  // 4단계 관계: 선물(보자기)·헐뜯기(가시 말풍선)·약속(손가락 고리)·납품(지게 짐)·평판 얼굴 3종·소문(말풍선)
  bojagi:'M4 20q-2-8 8-9 10 1 8 9ZM12 11q-6-1-6-6 4 0 6 3 2-3 6-3 0 5-6 6M10 15q2 1.5 4 0',
  thorn:'M3 4l3 2 3-2 3 2 3-2 3 2 3-2-1 5 1 4-4 1-1 3H10l-5 4v-4l-2-1 1-4Z',
  pinky:'M3 14q0-4 4-4h4a2 2 0 0 1 0 4H8M21 10q0 4-4 4h-4a2 2 0 0 1 0-4h3M7 18v3M17 6V3',
  jige:'M6 3v16M6 19h9M15 19v-4M9 4h9v9H9ZM9 8.5h9M13.5 4v9M4 22l2-3',
  faceUp:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M9 10h.01M15 10h.01M8.5 14.5q3.5 3.5 7 0',
  faceMid:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M9 10h.01M15 10h.01M9 15h6',
  faceDown:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M9 10h.01M15 10h.01M8.5 16.5q3.5-3.5 7 0',
  rumor:'M3 5h18v11H12l-5 4v-4H3ZM8 9h8M8 12h5',
  // 능력
  skill:'M5 20 19 6m-3-3 5 5M7 17l-2 2M9 11l4 4',
  calc:'M4 4h16v16H4ZM4 9h16M8 9v11M12 9v11M16 9v11',
  stamina:'M13 2 5 14h6l-1 8 8-12h-6Z',
  speech:'M4 5h16v11H11l-5 4v-4H4Z',
  strength:'M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12',
  eye:'M2 12q10-9 20 0-10 9-20 0M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  sword:'M5 19 17 7V3h4v4L9 19M3 21l4-4M6 14l4 4',
  // 5단계 신분·관직: 관인·곡식 섬(납속)·금줄(금난전)·방문(고시)·관모 내려놓기(사직)·붓(낙점)
  seal:'M9 3h6v4l2 4H7l2-4ZM5 14h14v6H5ZM9 17h6',
  napsok:'M6 8q0-4 6-4t6 4v10q0 3-6 3t-6-3ZM6 8q6 3 12 0M9 13h6M9 17h6',
  ban:'M2 5q10 5 20 0M7 8.5 6 15h3ZM12 10l-1 6h3ZM17 8.5 16 15h3Z',
  notice:'M4 4h16v10H4ZM8 14v7M16 14v7M8 8h8M8 11h5',
  resign:'M6 12q0-7 6-7t6 7ZM3 12h18M12 15v6m-3-3 3 3 3-3',
  brush:'M20 3 11 12M9 12q-4 0-4 5-1 3-3 4 6 1 9-2 2-3-1-5ZM11 12l2 2',
  // 6단계 공작·송사: 송사 두루마리+도장·주먹(구타)·빼앗는 손과 보따리(강탈)·깨진 항아리(훼방)·귀(탐문)·돋보기와 상처(검험)·신문고(고소)·곡식 꾸러미와 동전(속전)·방패(호위)
  scrollSeal:'M4 4h11a2 2 0 0 1 2 2v6H6a2 2 0 0 0-2 2ZM4 4a2 2 0 0 0-2 2v2h2M4 18a2 2 0 0 1-2-2M4 18h8M8 8h5M8 11h3M14 18a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M16 18h3',
  fist:'M5 11V8a1.5 1.5 0 0 1 3 0 1.5 1.5 0 0 1 3 0 1.5 1.5 0 0 1 3 0 1.5 1.5 0 0 1 3 0v6q0 6-6 6h-1q-5 0-5-5ZM8 8v4m3-4v4m3-4v4M3 6l2 1.5M2 11h2',
  snatch:'M13 11q-6 0-6 5.5t6 4.5 6-4.5-6-5.5ZM10.500 11 9.500 7.500h7L15.500 11M3 5l4 3M2 10l5 0M21 4l-3 3',
  jar:'M9 3h6M10 3v3q-5 2-5 8 0 4 4 6h1l-1-4 3-3-2-3M14 3v3q5 2 5 8 0 4-4 6M12 20l1-4 2 2M19 4l1-2m-1 3 3 0',
  ear:'M8 10a4 4 0 1 1 8 0q0 3-2 5t-1 4a2.500 2.500 0 0 1-5 0M11 10a1 1 0 1 1 2 0q0 1-1 2M3 7l2 1m-2 4 2 0M20 4v1',
  lens:'M4 10a6 6 0 1 0 12 0 6 6 0 1 0-12 0M14.500 14.500 21 21M7.500 7.500l5 5m0-5-5 5',
  drum:'M4 9q8-4 16 0v7q-8 4-16 0ZM4 9q8 4 16 0M8 19l-2 3m12-3 2 3M18 2l-4 5',
  ransom:'M3 12q0-4 5-4t5 4v6q0 2-5 2t-5-2ZM3 12q5 2 10 0M8 8V5m-2 1 2-1 2 1M14 15.500a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M16 15.500h3',
  // E-5 개선 나무
  vat:'M3 11h18l-2 9H5ZM3 11q9-5 18 0M7 8l-2-4m12 4 2-4',shelves:'M4 4v16M20 4v16M4 9h16M4 15h16M7 9V6h3v3m3 6v-3h4v3',
  bench:'M3 10h18v3H3ZM5 13v7m14-7v7M8 10V6h8v4',stampPaper:'M5 3h10l4 4v14H5ZM15 3v4h4M8 12h8M8 16h8M10 10v8m4-8v8',
  rain:'M7 14a4 4 0 0 1 0-8 5 5 0 0 1 10 1 3.500 3.500 0 0 1 0 7ZM8 17l-1 3m5-3-1 3m5-3-1 3',
  shield:'M12 3l7 3v6q0 6-7 9-7-3-7-9V6ZM12 8v8M8 11h8',
  // E-6 출신 화면
  lock:'M6 11h12v9H6ZM8 11V8a4 4 0 0 1 8 0v3M12 15v2'
};
// 물품·건물 정의에 icon을 달지 않고 여기서 잇는다. 새 물품·건물은 tests/icons.test.mjs가 빠짐을 잡는다.
export const itemIcons = {bark:'bark',paper:'paper',cotton:'cotton',cloth:'cloth',rice:'riceSack',liquor:'liquor',thickPaper:'thickPaper',patternPaper:'stampPaper',fineCloth:'cloth',dyedCloth:'cloth',clearWine:'wineCup',soju:'gourd',herb:'cotton',riceCake:'layerCake',jeolpyeon:'stampCakes',yakgwa:'flowerCake',decoction:'liquor',pill:'bark',cheongsim:'bark',copybook:'paper',eonhae:'paper',jokbo:'paper',ricePaste:'pasteBowl',nuruk:'nurukCake',honey:'honeyJar',sesame:'sesamePod',sesameOil:'oilBottle',charcoal:'charcoal'};
export const buildingIcons = {home:'hanok',stall:'stall',paperShop:'paperShop',clothShop:'clothShop',brewery:'brewery',riceCake:'layerCake',apothecary:'paperShop',scribe:'paperShop',guardHouse:'hanok',market:'stall',countryMarket:'village',office:'seal',lot:'lot'};
export const abilityIcons = {craft:'skill',trade:'calc',vigor:'strength',stamina:'stamina',charm:'speech',insight:'eye',letters:'book',martial:'sword'};
import {itemArt, portraitSrc, isPixelFace} from './art.mjs';
export const itemIcon = key => itemIcons[key]??'coin';
export const buildingIcon = type => buildingIcons[type]??'hanok';

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','glyph');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',glyphs[name]??glyphs.flag);svg.append(path);return svg;
}
// 정적 HTML의 data-icon 자리표시자를 SVG로 바꾼다.
export function installIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(node => node.replaceWith(icon(node.dataset.icon)));
}

// 물품 그림: 도트 그림이 있으면 <img class="glyph item-art">(같은 .glyph 크기 규칙을 따른다), 없으면 옛 선 아이콘.
export function itemGlyph(item) {
  const src = itemArt(item);
  if (!src) return icon(itemIcon(item));
  const img = document.createElement('img');
  img.className = 'glyph item-art'; img.src = src; img.alt = ''; img.draggable = false;
  img.setAttribute('aria-hidden', 'true');
  return img;
}
// 초상 <img>에 그림을 넣는다(새 도트 그림만 최근접 확대 표시).
export function setFace(img, key) {
  img.src = portraitSrc(key); img.alt = ''; img.draggable = false;
  img.classList.add('face-art'); img.classList.toggle('px', isPixelFace(key));
  return img;
}
// 사업장 그림 칸(3:2). 그림이 없으면 null.
export function artImg(src, cls = 'shop-art') {
  const img = document.createElement('img');
  img.className = cls; img.src = src; img.alt = ''; img.draggable = false;
  return img;
}
