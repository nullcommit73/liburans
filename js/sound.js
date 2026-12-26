// Interface and story sounds, all synthesised with Web Audio.
let ctx;
const KEY = 'liburans-muted';

export const isMuted = () => localStorage.getItem(KEY) === '1';
export const setMuted = (v) => {
  localStorage.setItem(KEY, v ? '1' : '0');
  window.dispatchEvent(new Event('mute'));
};

export function audioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx ||= new AC();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(a, { from, to = from, at = 0, length = 0.12, level = 0.08, type = 'sine' }) {
  const osc = a.createOscillator();
  const gain = a.createGain();
  const t = a.currentTime + at;
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(level, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

const SFX = {
  click: [{ from: 520, to: 300, length: 0.07, level: 0.07, type: 'triangle' }],
  pop: [{ from: 300, to: 760, length: 0.11, level: 0.1 }],
  success: [{ from: 523, length: 0.1 }, { from: 659, at: 0.09, length: 0.1 }, { from: 988, at: 0.18, length: 0.28 }]
};

export function sfx(name) {
  if (isMuted()) return;
  // Browsers only allow audio after a tap or key press.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const a = audioContext();
  if (a) for (const note of SFX[name] || []) tone(a, note);
}
