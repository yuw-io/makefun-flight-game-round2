// WebAudio synthesis: engine hum, wind, ring chimes, thermal whoosh,
// touchdown and crash. Everything is generated; no audio files ship.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  ctx._master = master;

  // Propeller engine: two detuned saws through a lowpass, pitch follows RPM.
  engineOsc = ctx.createOscillator();
  engineOsc.type = "sawtooth";
  const engineOsc2 = ctx.createOscillator();
  engineOsc2.type = "square";
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = "lowpass";
  engineFilter.frequency.value = 520;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter);
  engineOsc2.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(master);
  engineOsc.start();
  engineOsc2.start();
  ctx._engineOsc2 = engineOsc2;

  // Wind: looping filtered noise, loudness follows airspeed.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 900;
  windFilter.Q.value = 0.6;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  noise.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(master);
  noise.start();
  ctx._noiseBuffer = buffer;
}

export function setEngine(throttle, speed, running) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const rpm = running ? 52 + throttle * 78 + speed * 0.35 : 0;
  engineOsc.frequency.setTargetAtTime(Math.max(1, rpm), t, 0.08);
  ctx._engineOsc2.frequency.setTargetAtTime(Math.max(1, rpm * 1.5 + 3), t, 0.08);
  engineGain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.05 : 0, t, 0.12);
  windGain.gain.setTargetAtTime(running ? Math.min(0.09, speed * 0.0011) : 0, t, 0.2);
}

function tone(freq, dur, type = "sine", vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(ctx._master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function ringChime(combo, centred) {
  const base = 660 * Math.pow(1.059, Math.min(combo, 8));
  tone(base, 0.32, "sine", 0.18);
  tone(base * 1.5, 0.4, "sine", 0.14, null, 0.07);
  if (centred) tone(base * 2, 0.55, "triangle", 0.16, null, 0.14);
}

// Entering a thermal: a rising filtered-noise whoosh plus a soft major
// arpeggio, pitch scaled by how strong the lift is.
export function thermalRise(lift) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = ctx._noiseBuffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(420, t0);
  filter.frequency.exponentialRampToValueAtTime(420 + lift * 170, t0 + 0.85);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(0.13, t0 + 0.18);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx._master);
  src.start(t0);
  src.stop(t0 + 1.15);
  const base = 392 + lift * 22;
  tone(base, 0.4, "triangle", 0.1, null, 0.05);
  tone(base * 1.26, 0.45, "triangle", 0.09, null, 0.16);
  tone(base * 1.5, 0.55, "triangle", 0.09, null, 0.27);
}

export function missBuzz() { tone(196, 0.28, "triangle", 0.12, 147); }
export function clipThud() {
  tone(82, 0.3, "sine", 0.3, 44);
  tone(240, 0.12, "square", 0.06, 90);
}
export function stallHorn() { tone(880, 0.16, "square", 0.045); }
export function uiClick() { tone(520, 0.07, "triangle", 0.1, 700); }
export function touchdownSqueak(smooth) {
  tone(smooth ? 1250 : 900, 0.22, "sine", 0.1, smooth ? 900 : 520);
  tone(98, 0.35, "sine", 0.22, 55, 0.03);
}
export function crashBoom() {
  tone(64, 0.9, "sine", 0.4, 30);
  tone(320, 0.5, "sawtooth", 0.1, 60);
  tone(1200, 0.3, "square", 0.05, 200, 0.05);
}
export function fanfare(grade) {
  const notes = grade === "S" ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
  notes.forEach((n, i) => tone(n, 0.5, "triangle", 0.16, null, i * 0.13));
}
export function toggleMute() {
  muted = !muted;
  if (ctx && muted) { engineGain.gain.value = 0; windGain.gain.value = 0; }
  return muted;
}
export function isMuted() { return muted; }
