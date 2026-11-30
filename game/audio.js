// Ember Clash — synthesised sound effects. WebAudio only, no audio files.
// Every sound is a short oscillator or filtered-noise burst built at call
// time, so the game ships no samples and makes no network request.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Browsers only let audio start after a user gesture: call this from the
  // first key or click and the context wakes up. Failing silently is fine —
  // the game stays fully playable with no sound at all.
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    } catch (err) {
      this.ctx = null;
    }
  }

  get ready() {
    return !!this.ctx && !this.muted;
  }

  // One oscillator note with an exponential decay. `to` slides the pitch.
  tone({ freq = 440, to = 0, dur = 0.1, type = 'sine', vol = 0.2, delay = 0 }) {
    if (!this.ready) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (to > 0) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (err) {
      /* silent */
    }
  }

  // A burst of white noise through a low-pass filter — the "thock" of a hit.
  noise({ dur = 0.1, vol = 0.2, freq = 1000, delay = 0 }) {
    if (!this.ready) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t0);
    } catch (err) {
      /* silent */
    }
  }

  punch() {
    this.tone({ freq: 160, to: 60, dur: 0.09, type: 'sine', vol: 0.5 });
    this.noise({ dur: 0.06, vol: 0.25, freq: 1400 });
  }

  kick() {
    this.tone({ freq: 100, to: 40, dur: 0.14, type: 'sine', vol: 0.6 });
    this.noise({ dur: 0.09, vol: 0.3, freq: 800 });
  }

  block() {
    this.tone({ freq: 1500, dur: 0.05, type: 'square', vol: 0.1 });
    this.tone({ freq: 2300, dur: 0.06, type: 'sine', vol: 0.08 });
  }

  fireball() {
    this.tone({ freq: 900, to: 180, dur: 0.28, type: 'sawtooth', vol: 0.15 });
    this.noise({ dur: 0.25, vol: 0.13, freq: 2400 });
  }

  jump() {
    this.tone({ freq: 280, to: 540, dur: 0.09, type: 'sine', vol: 0.1 });
  }

  land() {
    this.noise({ dur: 0.05, vol: 0.12, freq: 500 });
  }

  start() {
    this.tone({ freq: 660, dur: 0.08, type: 'triangle', vol: 0.18 });
    this.tone({ freq: 990, dur: 0.12, type: 'triangle', vol: 0.18, delay: 0.08 });
  }

  bell() {
    this.tone({ freq: 880, dur: 0.4, type: 'sine', vol: 0.22 });
    this.tone({ freq: 880, dur: 0.4, type: 'sine', vol: 0.18, delay: 0.18 });
  }

  ko() {
    this.tone({ freq: 220, to: 50, dur: 0.6, type: 'sawtooth', vol: 0.28 });
    this.noise({ dur: 0.4, vol: 0.2, freq: 600 });
  }

  win() {
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.2, delay: i * 0.11 });
    });
  }
}
