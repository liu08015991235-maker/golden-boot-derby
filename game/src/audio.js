// GOLDEN BOOT DERBY — every sound is synthesized with WebAudio.
// No audio files, no network: whistle, kicks, crowd and the goal horn
// are all oscillators and filtered noise made on the spot.

export class DerbyAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.crowdLevel = 0.05;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startCrowd();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  startCrowd() {
    // A loop of brown-ish noise through a low filter reads as a crowd bed.
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = this.crowdLevel;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  setCrowd(level, rampSeconds = 0.6) {
    this.crowdLevel = level;
    if (!this.crowdGain) return;
    const t = this.ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, t);
    this.crowdGain.gain.linearRampToValueAtTime(level, t + rampSeconds);
  }

  tone(freq, dur, type = 'sine', gain = 0.15, slideTo = null, delay = 0) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, filterFreq, gain = 0.2, type = 'lowpass', delay = 0) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
  }

  whistle(blasts = 1) {
    for (let i = 0; i < blasts; i++) {
      // A referee whistle is a shrill tone wobbling very fast.
      if (!this.ensure()) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + i * 0.34;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      lfo.frequency.value = 42;
      lfoGain.gain.value = 320;
      lfo.connect(lfoGain).connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055, t + 0.02);
      g.gain.setValueAtTime(0.055, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
      osc.connect(g).connect(this.master);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.3);
      lfo.stop(t + 0.3);
    }
  }

  kick(power = 0.5) {
    this.noise(0.09, 420 + power * 500, 0.16 + power * 0.22);
    this.tone(95 + power * 40, 0.1, 'sine', 0.22, 45);
  }

  pass() {
    this.noise(0.06, 700, 0.1);
    this.tone(130, 0.07, 'sine', 0.1, 70);
  }

  tackle() {
    this.noise(0.14, 300, 0.24);
    this.tone(70, 0.14, 'triangle', 0.2, 40);
  }

  post() {
    this.tone(1180, 0.5, 'sine', 0.14);
    this.tone(1760, 0.34, 'sine', 0.07);
    this.setCrowd(0.22, 0.15);
    this.setCrowd(0.08, 1.6);
  }

  save() {
    this.noise(0.12, 900, 0.18, 'bandpass');
    this.setCrowd(0.2, 0.12);
    this.setCrowd(0.08, 1.4);
  }

  goal() {
    this.setCrowd(0.42, 0.1);
    this.setCrowd(0.1, 3.2);
    // Stadium horn: two stacked saws with a slow swell.
    this.tone(233, 1.15, 'sawtooth', 0.07);
    this.tone(466, 1.15, 'sawtooth', 0.045);
    this.tone(349, 1.15, 'triangle', 0.06);
    // A little terrace chant arpeggio over the roar.
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.07, null, 0.12 + i * 0.14));
  }

  groan() {
    this.setCrowd(0.16, 0.1);
    this.setCrowd(0.07, 1.5);
    this.tone(220, 0.5, 'triangle', 0.06, 164);
  }

  click() {
    this.tone(740, 0.05, 'triangle', 0.06);
  }

  select() {
    this.tone(587, 0.09, 'triangle', 0.08);
    this.tone(880, 0.12, 'triangle', 0.07, null, 0.07);
  }

  fulltime(win) {
    this.whistle(3);
    if (win) [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.09, null, 0.9 + i * 0.17));
  }
}
