// Skyhook Courier — all sound is synthesised live with WebAudio.
// No audio files: a puttering engine bed plus short oscillator/noise
// one-shots for rings, thermals, warnings and landings.

let ctx = null;          // AudioContext, created on first user gesture
let master = null;       // master gain -> destination
let muted = false;

// Engine bed nodes (built once, then steered every frame).
let engineOsc = null;    // low sawtooth = crankshaft rumble
let engineSub = null;    // triangle an octave below for body
let engineFilter = null; // lowpass that opens with throttle
let engineGain = null;
let windSrc = null;      // looping filtered noise = slipstream
let windFilter = null;
let windGain = null;

function makeNoiseBuffer(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    // Slightly brown noise: softer than white, closer to rushing air.
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 3.2;
  }
  return buf;
}

function buildEngine() {
  engineFilter = ctx.createBiquadFilter();
  engineFilter.type = "lowpass";
  engineFilter.frequency.value = 420;
  engineFilter.Q.value = 2.2;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineFilter.connect(engineGain).connect(master);

  engineOsc = ctx.createOscillator();
  engineOsc.type = "sawtooth";
  engineOsc.frequency.value = 58;
  engineOsc.connect(engineFilter);
  engineOsc.start();

  engineSub = ctx.createOscillator();
  engineSub.type = "triangle";
  engineSub.frequency.value = 29;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.7;
  engineSub.connect(subGain).connect(engineFilter);
  engineSub.start();

  windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 700;
  windFilter.Q.value = 0.55;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  windFilter.connect(windGain).connect(master);

  windSrc = ctx.createBufferSource();
  windSrc.buffer = makeNoiseBuffer(2.5);
  windSrc.loop = true;
  windSrc.connect(windFilter);
  windSrc.start();
}

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    buildEngine();
  }
  if (ctx.state === "suspended") ctx.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(muted ? 0 : 0.85, t, 0.03);
  }
  return muted;
}

export function isMuted() {
  return muted;
}

// Called every frame while flying. throttle 0..1, speed in m/s,
// running=false silences the engine (crash / out of fuel / menu).
export function setEngine(throttle, speed, running) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const thr = Math.max(0, Math.min(1, throttle || 0));
  const spd = Math.max(0, speed || 0);
  const rpm = 52 + thr * 96 + spd * 0.35;          // putter rate, Hz
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.09);
  engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.09);
  engineFilter.frequency.setTargetAtTime(300 + thr * 1500, t, 0.12);
  engineGain.gain.setTargetAtTime(running ? 0.05 + thr * 0.11 : 0, t, 0.14);
  // Slipstream grows with airspeed even in a glide.
  windFilter.frequency.setTargetAtTime(420 + spd * 17, t, 0.2);
  windGain.gain.setTargetAtTime(Math.min(0.14, spd * 0.0016), t, 0.25);
}

// --- one-shot helpers -------------------------------------------------

function tone({ type = "sine", from, to = from, dur = 0.2, vol = 0.2,
                delay = 0, attack = 0.008 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ dur = 0.3, vol = 0.25, freq = 900, q = 0.8,
                      type = "lowpass", delay = 0, sweepTo = null }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(Math.max(0.4, dur + 0.1));
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

// --- game events ------------------------------------------------------

export function ringChime(combo = 1, centred = false) {
  // Pentatonic ladder: longer streaks ring higher.
  const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const semi = steps[Math.min(steps.length - 1, Math.max(0, combo - 1))];
  const base = 659.25 * Math.pow(2, semi / 12);   // E5 upward
  tone({ type: "sine", from: base, dur: 0.5, vol: 0.24 });
  tone({ type: "sine", from: base * 2, dur: 0.34, vol: 0.1, delay: 0.02 });
  tone({ type: "triangle", from: base * 1.5, dur: 0.4, vol: 0.12, delay: 0.07 });
  if (centred) {
    tone({ type: "sine", from: base * 3, dur: 0.55, vol: 0.08, delay: 0.12 });
    tone({ type: "sine", from: base * 1.25, dur: 0.6, vol: 0.14, delay: 0.14 });
  }
}

export function thermalRise(lift = 5) {
  const strength = Math.max(0.4, Math.min(1.4, lift / 7));
  // Warm updraft whoosh plus a soft rising fifth.
  noiseBurst({ dur: 0.9, vol: 0.1 * strength, freq: 480, sweepTo: 1500,
               type: "bandpass", q: 1.1 });
  tone({ type: "sine", from: 392, to: 587, dur: 0.75, vol: 0.1 * strength });
  tone({ type: "sine", from: 587, to: 784, dur: 0.6, vol: 0.07 * strength, delay: 0.28 });
}

export function missBuzz() {
  tone({ type: "square", from: 185, to: 146, dur: 0.26, vol: 0.07 });
  tone({ type: "square", from: 139, to: 110, dur: 0.3, vol: 0.06, delay: 0.05 });
}

export function clipThud() {
  noiseBurst({ dur: 0.22, vol: 0.32, freq: 380, sweepTo: 120 });
  tone({ type: "sine", from: 110, to: 48, dur: 0.28, vol: 0.3 });
  tone({ type: "triangle", from: 740, to: 520, dur: 0.12, vol: 0.05, delay: 0.02 });
}

export function crashBoom() {
  noiseBurst({ dur: 1.15, vol: 0.5, freq: 900, sweepTo: 70 });
  tone({ type: "sine", from: 96, to: 30, dur: 1.1, vol: 0.45 });
  noiseBurst({ dur: 0.5, vol: 0.18, freq: 2600, sweepTo: 500, delay: 0.06 });
}

export function stallHorn() {
  // Two short warning blasts; caller re-triggers while stalled.
  for (const delay of [0, 0.22]) {
    tone({ type: "sawtooth", from: 466, dur: 0.16, vol: 0.075, delay, attack: 0.02 });
    tone({ type: "sawtooth", from: 622, dur: 0.16, vol: 0.045, delay, attack: 0.02 });
  }
}

export function touchdownSqueak(smooth = true) {
  // Tyre chirp, then a gentle settling thump on a greaser.
  noiseBurst({ dur: smooth ? 0.16 : 0.3, vol: smooth ? 0.1 : 0.2,
               freq: 2100, sweepTo: 1300, type: "bandpass", q: 6 });
  tone({ type: "sine", from: 82, to: 44, dur: 0.32, vol: smooth ? 0.12 : 0.26, delay: 0.03 });
  if (smooth) tone({ type: "sine", from: 880, dur: 0.4, vol: 0.07, delay: 0.22 });
}

export function fanfare(grade = "C") {
  const good = grade === "S" || grade === "A";
  const notes = good ? [523.25, 659.25, 783.99, 1046.5]
                     : [392, 523.25, 659.25];
  notes.forEach((f, i) => {
    tone({ type: "triangle", from: f, dur: 0.55, vol: 0.18, delay: i * 0.13 });
    tone({ type: "sine", from: f * 2, dur: 0.4, vol: 0.05, delay: i * 0.13 });
  });
  if (grade === "S") {
    tone({ type: "triangle", from: 1318.5, dur: 0.9, vol: 0.16, delay: 0.55 });
    tone({ type: "sine", from: 1568, dur: 0.9, vol: 0.06, delay: 0.68 });
  }
}

export function uiClick() {
  tone({ type: "triangle", from: 1175, to: 880, dur: 0.07, vol: 0.09 });
  noiseBurst({ dur: 0.04, vol: 0.04, freq: 3200, type: "highpass" });
}
