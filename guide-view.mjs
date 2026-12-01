// 길잡이 화면용 순수 함수(DOM 없음). 목표 상자 뷰 모델·패널 첫 열기 안내·장 목록 행.
import {panelTips} from './data/guide.mjs';

export const SHOWN = 10;   // 목표 상자 점 수: 앞 10장. 11장 '다음 대'는 열리면 제목·문구만 바꾼다.

// guideView(game) → 상자 뷰 모델. off면 hidden.
export function goalBox(view) {
  const dots = view.chapters.slice(0, SHOWN).map(c => c.done);
  const count = dots.filter(Boolean).length;
  const c = view.current;
  if (view.off) return {hidden: true, title: '', count: '', text: '', dots, step: null, panel: null};
  if (!c) return {hidden: false, title: '길잡이', count: SHOWN + ' / ' + SHOWN, text: '모든 장을 마쳤습니다. 가문을 마음껏 키워 보세요.', dots, step: null, panel: null};
  const last = view.chapter > SHOWN;
  return {hidden: false, title: c.title, count: last ? '다음 대' : count + ' / ' + SHOWN, text: c.goal, dots, step: c.step ?? null, panel: c.step?.panel ?? null};
}
// 값이 같으면 DOM을 다시 쓰지 않으려는 서명.
export const boxSignature = b => b.hidden ? 'off' : [b.title, b.count, b.text, b.dots.map(Number).join('')].join('|');

// 강조할 하단 도구 버튼(data-pocket). 'building'은 내 건물 버튼, 'succession'은 모달이라 없음.
const pocketOf = {building: 'buildings', family: 'family', office: 'office', court: 'court'};
export const hintPocket = panel => pocketOf[panel] ?? null;

// 첫 열기 안내 문구: 길잡이가 꺼져 있거나 이미 본 패널이면 null.
export function panelTip(game, key) {
  if (game.guide.off || game.guide.seen.includes(key)) return null;
  return panelTips[key] ?? null;
}

// 도움말 장 목록: {num, title, done, current, locked}. 11장은 10장 완료 전 잠김.
export function chapterRows(view) {
  const heirDone = view.chapters[SHOWN - 1].done;
  return view.chapters.map((c, i) => ({num: i + 1, title: c.title, done: c.done, current: view.current?.key === c.key, locked: i === SHOWN && !heirDone}));
}
