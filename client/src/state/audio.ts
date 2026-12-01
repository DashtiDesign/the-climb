import type { BiomeId } from "../../../shared/renderer-contract";

/** Tiny synthesised sound cues. No asset files required; silent when muted or unsupported. */
let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean) {
  muted = m;
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", gain = 0.12) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sfx = {
  tap: () => tone(660, 0, 0.08, "sine", 0.06),
  dice: () => [0, 0.08, 0.16, 0.24, 0.32].forEach((s, i) => tone(300 + i * 40, s, 0.06, "square", 0.04)),
  success: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.2)),
  failure: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.25, "sawtooth", 0.06)),
  win: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.25)),
  turn: () => tone(880, 0, 0.15, "sine", 0.08),
};

/** Unlock audio on first user gesture (iOS). */
export function unlockAudioOnGesture() {
  const h = () => {
    ac();
    window.removeEventListener("pointerdown", h);
  };
  window.addEventListener("pointerdown", h);
}

// Quiet environmental beds sit behind speech and the existing game-show cues.
type Soundscape = { filter: BiquadFilterType; cutoff: number; volume: number; rate: number };
const beds: Record<BiomeId, Soundscape> = {
  MEADOWS: { filter: "lowpass", cutoff: 1250, volume: .035, rate: .18 },
  DESERT: { filter: "bandpass", cutoff: 650, volume: .07, rate: .27 },
  JUNGLE: { filter: "lowpass", cutoff: 3400, volume: .048, rate: .11 },
  SNOW: { filter: "bandpass", cutoff: 1050, volume: .039, rate: .14 },
  VOLCANO: { filter: "lowpass", cutoff: 190, volume: .13, rate: .32 },
  SKY_KINGDOM: { filter: "highpass", cutoff: 2900, volume: .018, rate: .10 },
};
let wind: AudioBuffer | null = null;
export function startBiomeAmbience(id: BiomeId) {
  const c = ac();
  if (!c) return () => {};
  const bed = beds[id];
  if (!wind) {
    wind = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const data = wind.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const noise = c.createBufferSource(), filter = c.createBiquadFilter();
  const gust = c.createOscillator(), depth = c.createGain(), bus = c.createGain();
  noise.buffer = wind; noise.loop = true;
  filter.type = bed.filter; filter.frequency.value = bed.cutoff; filter.Q.value = .8;
  gust.frequency.value = bed.rate; depth.gain.value = bed.cutoff * .24;
  gust.connect(depth).connect(filter.frequency);
  noise.connect(filter).connect(bus).connect(c.destination);
  bus.gain.value = .0001;
  bus.gain.linearRampToValueAtTime(bed.volume, c.currentTime + .65);
  gust.start(); noise.start();

  // A bird call, a forest reply, or a falling pair of chimes. All accents share the
  // same bus so switching scenes, hiding the tab or muting silences the whole bed.
  let timer: number | undefined;
  const accent = () => {
    if (id === "MEADOWS" || id === "JUNGLE" || id === "SKY_KINGDOM") {
      const notes = id === "MEADOWS" ? [1700,2190] : id === "JUNGLE" ? [620,420] : [1174.66,880];
      notes.forEach((frequency, i) => {
        const t = c.currentTime + .18*i, length = id === "SKY_KINGDOM" ? .85 : .15;
        const osc = c.createOscillator(), gain = c.createGain();
        osc.frequency.setValueAtTime(frequency, t);
        osc.frequency.exponentialRampToValueAtTime(frequency*(id === "SKY_KINGDOM" ? 1 : 1.15), t+length);
        gain.gain.setValueAtTime(.0001, t);
        gain.gain.exponentialRampToValueAtTime(.19, t+.018);
        gain.gain.exponentialRampToValueAtTime(.0001, t+length);
        osc.connect(gain).connect(bus); osc.start(t); osc.stop(t+length+.02);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      });
      timer = window.setTimeout(accent, 4700 + Math.random()*3700);
    }
  };
  timer = window.setTimeout(accent, 1900);
  return () => {
    window.clearTimeout(timer);
    const t = c.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setTargetAtTime(.0001, t, .035);
    noise.stop(t+.18); gust.stop(t+.18);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); bus.disconnect(); gust.disconnect(); depth.disconnect(); };
  };
}
