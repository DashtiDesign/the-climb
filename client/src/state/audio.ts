import type { BiomeId } from "../../../shared/renderer-contract";

/**
 * TV sound. Short recorded cues (public/assets/sfx) play through one master volume; a few
 * soft synthesised tones fill the gaps and stand in if a file fails to load. Silent when
 * muted or when the browser has no audio.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let volume = 0.7;

export function setMuted(m: boolean) {
  muted = m;
}
export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      preload(ctx);
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

const FILES = ["dice", "start", "tick", "timesup", "correct", "pass", "fail", "win", "drumroll", "applause", "aww"] as const;
type Sample = (typeof FILES)[number];
const buffers = new Map<Sample, AudioBuffer>();
function preload(c: AudioContext) {
  for (const name of FILES) {
    fetch(`/assets/sfx/${name}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject())
      .then(data => new Promise<AudioBuffer>((resolve, reject) => c.decodeAudioData(data, resolve, reject)))
      .then(buffer => buffers.set(name, buffer)).catch(() => { /* the synth fallback covers it */ });
  }
}

/** Plays a recorded cue; returns false if it is not available yet. */
function sample(name: Sample, gain = 1): boolean {
  const c = ac(), buffer = buffers.get(name);
  if (!c || !master || !buffer) return false;
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = buffer; g.gain.value = gain;
  src.connect(g).connect(master);
  src.onended = () => { src.disconnect(); g.disconnect(); };
  src.start();
  return true;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", gain = 0.12, endFreq?: number) {
  const c = ac();
  if (!c || !master) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  const t = c.currentTime + start;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// A short band of filtered noise: a soft paper swish for the card flip.
function swish() {
  const c = ac();
  if (!c || !master) return;
  const length = 0.32, buffer = c.createBuffer(1, Math.floor(c.sampleRate * length), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / data.length);
  const src = c.createBufferSource(), filter = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buffer; filter.type = "bandpass"; filter.Q.value = 0.7;
  const t = c.currentTime;
  filter.frequency.setValueAtTime(900, t); filter.frequency.exponentialRampToValueAtTime(3200, t + length);
  g.gain.value = 0.07;
  src.connect(filter).connect(g).connect(master);
  src.onended = () => { src.disconnect(); filter.disconnect(); g.disconnect(); };
  src.start();
}

export const sfx = {
  tap: () => tone(660, 0, 0.08, "sine", 0.05),
  turn: () => { tone(587, 0, 0.22, "sine", 0.06); tone(880, 0.12, 0.3, "sine", 0.05); },
  dice: () => sample("dice") || [0, 0.08, 0.16, 0.24].forEach((s, i) => tone(300 + i * 40, s, 0.05, "triangle", 0.03)),
  start: () => sample("start") || tone(784, 0, 0.3, "sine", 0.06),
  tick: () => sample("tick", 0.8) || tone(1200, 0, 0.04, "sine", 0.04),
  timesUp: () => sample("timesup") || tone(392, 0, 1.2, "sine", 0.07),
  correct: () => sample("correct") || tone(1046, 0, 0.25, "sine", 0.07),
  // Soft low "bonk": a short sine that drops in pitch. Deliberately no buzzer.
  wrong: () => tone(220, 0, 0.22, "sine", 0.09, 130),
  success: () => sample("pass") || [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.2, "sine", 0.06)),
  failure: () => sample("fail") || [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.25, "sine", 0.05)),
  card: swish,
  win: () => sample("win") || [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.3, "sine", 0.06)),
};
/** Host soundboard. "ding" reuses the correct-answer chime. */
export const soundboard: Record<string, () => void> = {
  drumroll: () => sample("drumroll"),
  applause: () => sample("applause"),
  aww: () => sample("aww"),
  ding: () => sfx.correct(),
};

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
  noise.connect(filter).connect(bus).connect(master ?? c.destination);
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
