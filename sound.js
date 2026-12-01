// 합성 효과음(Web Audio만, 파일 없음). AudioContext가 없으면 전부 아무 일도 하지 않는다.
const volumes = {low: 0.15, mid: 0.35, high: 0.6};

export function createSound({getSettings = () => ({on: true, volume: 'mid'})} = {}) {
  let ctx = null, master = null, bg = null, unlocked = false;
  const Ctor = () => globalThis.AudioContext ?? globalThis.webkitAudioContext;

  const safe = fn => (...a) => { try { return fn(...a); } catch { return undefined; } };

  function noiseBuffer() {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function startBackground() {
    const mk = (type, freq, q) => {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = noiseBuffer(); src.loop = true;
      filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(master); src.start();
      return gain;
    };
    bg = {murmur: mk('bandpass', 500, 0.8), rain: mk('highpass', 3500, 0.5)};
  }

  // t0 시작, 사인 계열 한 음. 감쇠 지수.
  function tone(t0, freq, dur, peak, type = 'sine', {slideTo, vibrato} = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    if (vibrato) {
      const l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = 5.5; lg.gain.value = freq * 0.012; l.connect(lg); lg.connect(o.frequency);
      l.start(t0); l.stop(t0 + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  const bell = (t0, base, dur, peak) => { for (const [r, a] of [[1, 1], [2.4, 0.5], [3.7, 0.3], [5.1, 0.15]]) tone(t0, base * r, dur / (0.6 + r * 0.4), peak * a); };
  function burst(t0, dur, peak, freq) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuffer(); f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(peak, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t0); src.stop(t0 + dur + 0.05);
  }

  const cues = {
    moktak: t => tone(t, 800, 0.08, 0.5),
    coins: t => { for (let i = 0; i < 3; i++) tone(t + i * 0.06, 2400 + i * 450, 0.18, 0.25, 'triangle'); },
    dung: t => tone(t, 110, 0.6, 0.9, 'sine', {slideTo: 80}),
    paru: t => { for (let i = 0; i < 3; i++) bell(t + i * 1.2, 330, 1.6, 0.35); },
    ingyeong: t => bell(t, 300, 1.8, 0.4),
    drum: t => { burst(t, 0.25, 0.7, 900); tone(t, 140, 0.35, 0.9, 'sine', {slideTo: 60}); },
    gong: t => { for (const [r, a] of [[1, 1], [1.51, 0.6], [2.2, 0.4], [2.93, 0.25]]) tone(t, 150 * r, 2, 0.5 * a, 'triangle'); },
    flute: t => { tone(t, 523, 0.45, 0.4, 'triangle', {vibrato: true}); tone(t + 0.4, 659, 0.7, 0.4, 'triangle', {vibrato: true}); },
    eventBell: t => bell(t, 196, 1.8, 0.45),
  };

  function applySettings() {
    if (!master) return;
    const s = getSettings() ?? {};
    const v = s.on === false ? 0 : (volumes[s.volume] ?? volumes.mid);
    master.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
  }
  const unlock = safe(() => {
    if (unlocked) { ctx?.state === 'suspended' && ctx.resume(); return; }
    const C = Ctor();
    if (!C) return;
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    startBackground();
    unlocked = true;
    applySettings();
    if (ctx.state === 'suspended') ctx.resume();
  });
  const play = safe(name => {
    if (!unlocked || !cues[name] || getSettings()?.on === false) return;
    cues[name](ctx.currentTime + 0.01);
  });
  const setBackground = safe(({murmur = 0, rain = false} = {}) => {
    if (!unlocked || !bg) return;
    const on = getSettings()?.on !== false;
    bg.murmur.gain.setTargetAtTime(on ? 0.5 * Math.max(0, Math.min(1, murmur)) : 0, ctx.currentTime, 0.4);
    bg.rain.gain.setTargetAtTime(on && rain ? 0.12 : 0, ctx.currentTime, 0.6);
  });
  return {unlock, play, setBackground, applySettings: safe(applySettings), state: () => ({unlocked, ctx: ctx?.state ?? null})};
}
