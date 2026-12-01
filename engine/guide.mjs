// 길잡이(7-4): 장(章) 완료를 1초마다 훑어 s.guide에 남긴다. 읽기 + 기록만 한다(규칙·난수·장부는 건드리지 않는다).
// s.guide = {chapter, done:[장 키], off, seen:[패널 키]}. off는 화면만 끈다(기록은 계속).
import {chapters, chapterKeys} from '../data/guide.mjs';
import {headOf, note} from './steps.mjs';

const LAST = chapters.length;          // 11: "다음 대"
const HEIR = chapterKeys.indexOf('heir');

// 열린 장 번호(1부터). 앞 10장은 순서와 무관하게 완료만 본다(뒤 장을 먼저 채울 수 있다). 11장은 10장이 끝나야 열린다.
export function chapterOf(g) {
  for (let i = 0; i < LAST; i++) if (!g.done.includes(chapterKeys[i])) return i + 1;
  return LAST;
}
const open = (g, i) => i !== LAST - 1 || g.done.includes(chapterKeys[HEIR]);

// tick 6-f: 정수 초가 바뀔 때만 돈다(1초에 한 번). off여도 기록한다.
export function guideTick(s, oldTime) {
  if (Math.floor(s.time) === Math.floor(oldTime)) return;
  const g = s.guide;
  if (g.done.length === LAST) return;
  for (let i = 0; i < LAST; i++) {
    const c = chapters[i];
    if (g.done.includes(c.key) || !open(g, i) || !c.done(s)) continue;
    g.done.push(c.key);
    note(s, (i + 1) + '장 완료: ' + c.title);
  }
  g.chapter = chapterOf(g);
}

// 읽기: 화면·테스트용. current = 지금 열린 장(모두 끝났으면 null).
export function guideView(s) {
  const g = s.guide, chapter = chapterOf(g), c = chapters[chapter - 1];
  const finished = g.done.length === LAST;
  return {
    off: g.off, chapter,
    chapters: chapters.map(x => ({key: x.key, title: x.title, done: g.done.includes(x.key)})),
    current: finished ? null : {key: c.key, title: c.title, goal: c.goal(s), step: c.step(s)}
  };
}

export function setGuide(s, on) {
  s.guide.off = !on;
  return {ok: true, message: on ? '길잡이를 켰습니다.' : '길잡이를 껐습니다.'};
}
export function markSeen(s, panelKey) {
  if (typeof panelKey !== 'string' || panelKey.length === 0) return {ok: false, message: '패널을 확인하세요.'};
  if (!s.guide.seen.includes(panelKey)) s.guide.seen.push(panelKey);
  return {ok: true, message: ''};
}

// 봇용: 승계 대기면 후계 지정, 아니면 열린 장의 hint, 기다리는 장(null)이면 뒤 장들의 hint 중 처음 null이 아닌 것(시간이 걸리는 장을 기다리는 동안 미리 준비).
export function botHint(s) {
  const wait = chapters[HEIR].hint(s);
  if (wait) return wait;
  if (!headOf(s, 'player')) return null;   // 가주가 없으면(대가 끊김) 쓸 명령이 없다
  const g = s.guide;
  for (let i = chapterOf(g) - 1; i < LAST; i++) {
    const c = chapters[i];
    if (g.done.includes(c.key) || !open(g, i)) continue;
    const h = c.hint(s);
    if (h) return h;
  }
  return null;
}
