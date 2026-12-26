// A small original loop for Wrapped, sequenced in code. pulse() lets the visuals follow the beat.
import { audioContext, isMuted } from './sound.js';

export const BPM = 104;
const STEP = 60 / BPM / 2; // eighth notes
// Four bars: D, B minor, G, A.
const BASS = [73.42, 61.74, 98, 110];
const CHORDS = [[293.66, 369.99, 440, 587.33], [246.94, 293.66, 369.99, 493.88], [246.94, 293.66, 392, 493.88], [277.18, 329.63, 440, 554.37]];
const LEAD = [0, 2, 1, 3, 2, 1, 3, 2];

export function createMusic() {
  let a = null;
  let master = null;
  let noise = null;
  let timer = 0;
  let next = 0;
  let step = 0;
  let origin = performance.now();
  let paused = false;

  function voice(freq, t, length, level, type) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  function kick(t) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  function hat(t, level) {
    const src = a.createBufferSource();
    const filter = a.createBiquadFilter();
    const gain = a.createGain();
    src.buffer = noise;
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    gain.gain.value = level;
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  function schedule() {
    while (next < a.currentTime + 0.2) {
      const bar = Math.floor(step / 8) % 4;
      const beat = step % 8;
      if (beat % 2 === 0) kick(next);
      else hat(next, 0.09);
      if (beat === 2 || beat === 6) hat(next, 0.2);
      if (beat === 0 || beat === 3 || beat === 6) voice(BASS[bar], next, STEP * 1.8, 0.22, 'triangle');
      if (beat === 0) for (const f of CHORDS[bar].slice(0, 3)) voice(f, next, STEP * 7, 0.025, 'sine');
      voice(CHORDS[bar][LEAD[beat]] * 2, next, STEP * 0.9, 0.035, 'square');
      next += STEP;
      step++;
    }
  }

  function start() {
    origin = performance.now();
    if (isMuted() || timer) return;
    a = audioContext();
    if (!a) return;
    if (!noise) {
      noise = a.createBuffer(1, Math.round(a.sampleRate * 0.05), a.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    master = a.createGain();
    master.gain.value = 0.5;
    master.connect(a.destination);
    next = a.currentTime + 0.05;
    step = 0;
    schedule();
    timer = setInterval(schedule, 60);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    if (master) {
      const old = master;
      old.gain.setTargetAtTime(0, a.currentTime, 0.05);
      setTimeout(() => old.disconnect(), 400);
      master = null;
    }
  }

  return {
    start,
    stop,
    setPaused(value) {
      paused = value;
      if (value) stop(); else start();
    },
    // 1 on the beat, falling towards 0 before the next one. Works with sound off too.
    pulse() {
      if (paused) return 0;
      const beat = ((performance.now() - origin) / 1000) * (BPM / 60);
      return (1 - (beat % 1)) ** 3;
    }
  };
}
