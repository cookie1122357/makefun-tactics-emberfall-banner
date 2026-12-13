// Synthesized sound: every effect is an oscillator/noise envelope, so the
// game ships zero audio files and plays fully offline. The context is only
// created after the first user gesture, as browsers require.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, gain = 0.1, delay = 0, lowpass = 1200) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

// One named effect per game event; main.js calls sfx('hit') and friends.
export function sfx(name) {
  switch (name) {
    case 'select': tone(660, 0.08, 'triangle', 0.06); break;
    case 'move': noise(0.12, 0.05, 0, 700); tone(220, 0.1, 'sine', 0.04, 180); break;
    case 'swing': noise(0.14, 0.09, 0, 2600); break;
    case 'hit': noise(0.16, 0.16, 0, 900); tone(140, 0.18, 'square', 0.07, 70); break;
    case 'crit': tone(880, 0.22, 'sawtooth', 0.08, 440); noise(0.2, 0.14, 0, 1800); break;
    case 'miss': noise(0.18, 0.06, 0, 3200); break;
    case 'arrow': tone(1200, 0.16, 'sine', 0.05, 500); break;
    case 'fire': noise(0.4, 0.16, 0, 600); tone(90, 0.4, 'sawtooth', 0.08, 45); break;
    case 'heal': tone(523, 0.25, 'sine', 0.08); tone(784, 0.35, 'sine', 0.08, null, 0.12); break;
    case 'poison': tone(392, 0.3, 'triangle', 0.08, 262); break;
    case 'stun': tone(196, 0.35, 'square', 0.07, 98); break;
    case 'death': tone(330, 0.5, 'triangle', 0.1, 82); noise(0.3, 0.08, 0.05, 500); break;
    case 'levelup': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, null, i * 0.09)); break;
    case 'turn': tone(440, 0.12, 'triangle', 0.06); tone(587, 0.16, 'triangle', 0.06, null, 0.1); break;
    case 'victory': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.55, 'triangle', 0.1, null, i * 0.14)); break;
    case 'defeat': [392, 370, 349, 311].forEach((f, i) => tone(f, 0.6, 'triangle', 0.1, null, i * 0.2)); break;
    case 'denied': tone(185, 0.15, 'square', 0.05); break;
    default: break;
  }
}
