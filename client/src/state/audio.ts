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
    if (ctx.state === "suspended") void ctx.resume();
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
