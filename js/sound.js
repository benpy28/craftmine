// Tiny synthesized sound effects via WebAudio.
export class Sound {
  constructor() { this.ctx = null; this.volume = 0.5; this.last = {}; }
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  noise(dur, freq, q, vol, type = 'bandpass') {
    const ctx = this.ctx; if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = vol * this.volume;
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start();
  }
  tone(f0, f1, dur, vol, type = 'square') {
    const ctx = this.ctx; if (!ctx) return;
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol * this.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur);
  }
  play(name) {
    if (!this.ctx || this.volume <= 0) return;
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 40) return;
    this.last[name] = now;
    switch (name) {
      case 'break': this.noise(0.18, 600 + Math.random() * 400, 0.8, 0.9); break;
      case 'dig': this.noise(0.07, 900 + Math.random() * 500, 1.2, 0.35); break;
      case 'place': this.noise(0.1, 400 + Math.random() * 200, 1, 0.8); break;
      case 'step': this.noise(0.05, 500 + Math.random() * 300, 1, 0.18); break;
      case 'hit': this.tone(320, 140, 0.12, 0.25, 'sawtooth'); break;
      case 'hurt': this.tone(260, 90, 0.25, 0.3, 'square'); break;
      case 'pop': this.tone(500 + Math.random() * 300, 1200, 0.06, 0.12, 'sine'); break;
      case 'splash': this.noise(0.35, 1200, 0.4, 0.5, 'lowpass'); break;
      case 'eat': this.noise(0.12, 1500, 2, 0.4); break;
      case 'click': this.tone(900, 700, 0.04, 0.12, 'square'); break;
      case 'groan': this.tone(110, 70, 0.6, 0.12, 'sawtooth'); break;
      case 'grunt': this.tone(180, 120, 0.2, 0.12, 'triangle'); break;
      case 'baa': this.tone(420, 380, 0.35, 0.08, 'sawtooth'); break;
      case 'cluck': this.tone(900, 600, 0.08, 0.1, 'square'); break;
      case 'rattle': this.noise(0.15, 2500, 3, 0.4); break;
      case 'hiss': this.noise(1.2, 3000, 0.5, 0.35, 'highpass'); break;
      case 'explode': this.noise(1.1, 140, 0.4, 1.4, 'lowpass'); this.tone(90, 30, 0.8, 0.4, 'sawtooth'); break;
      case 'fizz': this.noise(0.4, 4000, 1, 0.3, 'highpass'); break;
      case 'door': this.noise(0.12, 300, 1.5, 0.7); break;
      case 'shear': this.noise(0.1, 3500, 2, 0.4); break;
      case 'xp': this.tone(1300 + Math.random() * 600, 1800, 0.08, 0.08, 'sine'); break;
      case 'levelup': this.tone(500, 1000, 0.5, 0.18, 'triangle'); break;
      case 'enchant': this.tone(700, 1400, 0.6, 0.12, 'sine'); this.tone(1050, 2100, 0.6, 0.08, 'sine'); break;
      case 'bow': this.noise(0.15, 800, 1, 0.5); break;
      case 'thunk': this.noise(0.08, 300, 2, 0.5); break;
      case 'ignite': this.noise(0.25, 2000, 0.8, 0.4); break;
      case 'fireball': this.noise(0.5, 400, 0.6, 0.6, 'lowpass'); break;
      case 'thunder': this.noise(2.5, 80, 0.3, 1.2, 'lowpass'); break;
      case 'portal': this.tone(120, 360, 1.5, 0.08, 'sine'); break;
      case 'burp': this.tone(160, 90, 0.2, 0.2, 'sawtooth'); break;
    }
  }
}
