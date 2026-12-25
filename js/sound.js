// Two short sounds made with Web Audio: a wave for slide changes and a ship bell.
let ctx;
const KEY = 'liburans-muted';

export const isMuted = () => localStorage.getItem(KEY) === '1';
export const setMuted = (v) => localStorage.setItem(KEY, v ? '1' : '0');

function audio() {
  if (isMuted()) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx ||= new AC();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function wave() {
  const a = audio();
  if (!a) return;
  const len = a.sampleRate * 0.7;
  const buffer = a.createBuffer(1, len, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len) ** 2;
  const src = a.createBufferSource();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  src.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.value = 600;
  gain.gain.value = 0.12;
  src.connect(filter).connect(gain).connect(a.destination);
  src.start();
}

export function bell() {
  const a = audio();
  if (!a) return;
  for (const [delay, freq] of [[0, 880], [0.28, 880]]) {
    for (const [mult, level] of [[1, 0.09], [2.4, 0.035]]) {
      const osc = a.createOscillator();
      const gain = a.createGain();
      const t = a.currentTime + delay;
      osc.frequency.value = freq * mult;
      gain.gain.setValueAtTime(level, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      osc.connect(gain).connect(a.destination);
      osc.start(t);
      osc.stop(t + 1.25);
    }
  }
}
