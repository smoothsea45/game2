// A single record commits the family, camera and appointment together.
import {fresh, loadGame} from './simulation.mjs';

export const familySlot = 'hanseong-garok-family';
export const backupSlot = familySlot + '-previous';
// 핵심 모드(C-1)는 전체 게임과 저장 칸을 나눈다(?full 로 열어도 핵심 기록을 덮지 않는다).
export const coreSlot = familySlot + '-core';
export const slotOf = mode => (mode === 'core' ? coreSlot : familySlot);

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function restoreCheckpoint(raw, game) {
  if (!raw || game.events.yangjuAppointment.startedAt === null) return null;
  const before = loadGame(raw);
  return before && before.events.yangjuAppointment.startedAt === null && before.time === game.events.yangjuAppointment.startedAt
    ? raw : null;
}

function readRecord(raw) {
  const record = parse(raw);
  if (record?.format !== 1 || typeof record.game !== 'string') return null;
  const game = loadGame(record.game);
  if (!game) return null;
  return {game, view:record.view ?? null, checkpoint:restoreCheckpoint(record.checkpoint, game)};
}

function newerThanReader(raw, version) {
  const record = parse(raw);
  return record?.format > 1 || parse(record?.game)?.version > version;
}

export function openFamilyStore(getStorage, exclusiveWrite, mode = 'full') {
  const slot = slotOf(mode), backupKey = slot + '-previous';
  let storage, expected, lastGood, recovery = '', needsArchive = false, frozen = false;
  let loaded = null;
  try {
    storage = getStorage();
    expected = storage.getItem(slot);
    loaded = readRecord(expected);
    if (loaded) lastGood = expected;
    else {
      const backupRaw = storage.getItem(backupKey);
      const backup = readRecord(backupRaw);
      const currentVersion = fresh(undefined, mode).version;
      loaded = backup;
      lastGood = backup ? backupRaw : null;
      const priorData = expected !== null || backupRaw !== null;
      const future = newerThanReader(expected, currentVersion);
      if (future) {
        frozen = true;
        recovery = '더 최신 버전의 저장 기록이 있습니다. 게임을 새로고침해 주세요.';
      } else if (backup || expected !== null || (priorData && !loaded)) {
        recovery = loaded ? '읽을 수 있는 이전 저장본으로 복구했습니다.' : '기존 기록을 읽지 못해 새 가문을 열었습니다. 원본 기록은 보존합니다.';
      }
      needsArchive = expected !== null;
    }
  } catch {
    storage = null;
    recovery = '이 브라우저에서 저장 공간을 열 수 없습니다.';
  }

  function stale() {
    if (!storage || frozen) return false;
    // Do not let a denied read masquerade as a deleted or empty save.
    try { return storage.getItem(slot) !== expected; } catch { return false; }
  }

  function write(record) {
    if (frozen) return 'blocked';
    const actual = storage.getItem(slot);
    if (actual !== expected) {
      if (record === actual) { expected = lastGood = actual; return 'saved'; }
      frozen = true;
      return 'conflict';
    }
    if (actual === record) return 'saved';
    if (needsArchive) {
      // Never discard an unrecognized primary, even when storage quota is full.
      let suffix = 1;
      while (storage.getItem(slot + '-damaged-' + suffix) !== null) suffix++;
      storage.setItem(slot + '-damaged-' + suffix, actual);
      needsArchive = false;
    }
    if (lastGood && lastGood === expected) storage.setItem(backupKey, lastGood);
    storage.setItem(slot, record);
    expected = record;
    lastGood = record;
    return 'saved';
  }

  // Snapshot before entering the write queue: a user may start rehearsing
  // immediately after clicking "other choice". Only the main snapshot belongs here.
  function save(game, view, checkpoint) {
    if (!storage) return Promise.resolve('unavailable');
    if (frozen) return Promise.resolve('blocked');
    const gameRaw = JSON.stringify(game);
    if (!loadGame(gameRaw)) return Promise.resolve('invalid');
    const record = JSON.stringify({format:1, game:gameRaw, view, checkpoint});
    try {
      return Promise.resolve(exclusiveWrite(() => write(record))).catch(() => 'unavailable');
    } catch {
      return Promise.resolve('unavailable');
    }
  }
  // isNew: 불러올 저장이 없어 새 판을 열었다(E-6 출신 화면이 이 때만 뜬다).
  return {loaded:loaded ?? {game:fresh(undefined, mode), view:null, checkpoint:null}, isNew:!loaded, recovery, frozen, save, stale};
}

// Web Locks serialize compare-and-write across tabs on HTTPS. Browsers lacking
// Web Locks can use IndexedDB's exclusive read/write transactions on this one store.
export function browserSaveLock() {
  if (globalThis.navigator?.locks) return write => navigator.locks.request(familySlot, write);
  if (!globalThis.indexedDB) return () => Promise.reject(new Error('저장 잠금을 열 수 없습니다.'));
  let database;
  return async write => {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open(familySlot + '-lock', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('writer');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('저장 잠금 대기 중'));
      }).catch(error => { database = null; throw error; });
    }
    const db = await database;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('writer', 'readwrite');
      const guard = transaction.objectStore('writer').get('family');
      let result;
      guard.onsuccess = () => {
        try { result = write(); } catch (error) { transaction.abort(); reject(error); }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  };
}

// 소리 설정은 브라우저 설정이라 게임 저장(v14)과 별도 키에 둔다.
export const soundKey = 'hanseong-sound';
const soundDefault = {on: true, volume: 'mid'};
export function loadSoundSettings() {
  try {
    const v = JSON.parse(globalThis.localStorage.getItem(soundKey));
    return {on: v?.on !== false, volume: ['low', 'mid', 'high'].includes(v?.volume) ? v.volume : 'mid'};
  } catch { return {...soundDefault}; }
}
export function saveSoundSettings(v) {
  try { globalThis.localStorage.setItem(soundKey, JSON.stringify({on: v.on !== false, volume: v.volume})); } catch { /* 저장소 없음 */ }
}
