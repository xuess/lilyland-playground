/**
 * Fully procedural audio: no samples, no downloads.
 * A gentle generative garden soundtrack plus a library of toy-like sound effects.
 */

type Bus = 'music' | 'sfx';

interface NoteOpts {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  bus?: Bus;
  filter?: number;
  pan?: number;
  detune?: number;
  vibrato?: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  musicBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  reverbInput: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private narrationBufferCache = new Map<string, AudioBuffer | null>();
  private narrationBus: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private bpm = 88;
  private mood: 'day' | 'night' = 'day';
  private started = false;
  muted = false;

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.72;
    this.master.connect(comp);

    // A small, warm room made from noise.
    const convolver = ctx.createConvolver();
    convolver.buffer = this.makeImpulse(2.4, 2.6);
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.34;
    convolver.connect(reverbGain);
    reverbGain.connect(this.master);
    this.reverbInput = ctx.createGain();
    this.reverbInput.gain.value = 1;
    this.reverbInput.connect(convolver);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);

    // Duck music while narration plays
    this.musicDuckGain = ctx.createGain();
    this.musicDuckGain.gain.value = 1;
    this.musicBus.disconnect();
    this.musicBus.connect(this.musicDuckGain);
    this.musicDuckGain.connect(this.master);

    this.narrationBus = ctx.createGain();
    this.narrationBus.gain.value = 1.4;
    this.narrationBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    this.noiseBuffer = this.makeNoise(2);
    await ctx.resume();
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private makeImpulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (1 - t * 0.15);
      }
    }
    return buffer;
  }

  get now() {
    return this.ctx?.currentTime ?? 0;
  }

  // ─── 语音旁白（预生成的 MP3 文件播放）────────────────────────────────────

  private async fetchNarrationBuffer(key: string): Promise<AudioBuffer | null> {
    if (this.narrationBufferCache.has(key)) {
      return this.narrationBufferCache.get(key) ?? null;
    }
    try {
      const base = import.meta.env.BASE_URL || '/';
      const res = await fetch(`${base}audio/narration/${key}.mp3`);
      if (!res.ok) {
        this.narrationBufferCache.set(key, null);
        return null;
      }
      const data = await res.arrayBuffer();
      if (!this.ctx) return null;
      const buffer = await this.ctx.decodeAudioData(data);
      this.narrationBufferCache.set(key, buffer);
      return buffer;
    } catch {
      this.narrationBufferCache.set(key, null);
      return null;
    }
  }

  private activeNarration: AudioBufferSourceNode | null = null;
  private activeNarrationKey = '';

  /** Plays a pre-generated narration MP3. Returns duration in seconds, or 0 if unavailable. */
  async narrate(key: string, opts: { interrupt?: boolean; duck?: number; volume?: number } = {}): Promise<number> {
    if (!this.ctx || this.muted) return 0;
    const buffer = await this.fetchNarrationBuffer(key);
    if (!buffer) return 0;
    if (this.activeNarration && opts.interrupt !== false) {
      this.stopNarration();
    }
    if (this.activeNarration && !opts.interrupt) return 0;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    const vol = opts.volume ?? 1;
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(this.narrationBus!);
    this.activeNarration = src;
    this.activeNarrationKey = key;

    // Duck background music
    const duckAmount = opts.duck ?? 0.35;
    if (this.musicDuckGain && duckAmount < 1) {
      const t = this.ctx.currentTime;
      this.musicDuckGain.gain.cancelScheduledValues(t);
      this.musicDuckGain.gain.setTargetAtTime(duckAmount, t, 0.08);
    }

    src.onended = () => {
      if (this.activeNarration === src) {
        this.activeNarration = null;
        this.activeNarrationKey = '';
        if (this.musicDuckGain) {
          const t = this.ctx!.currentTime;
          this.musicDuckGain.gain.setTargetAtTime(1, t, 0.3);
        }
      }
    };
    src.start();
    return buffer.duration;
  }

  stopNarration() {
    if (this.activeNarration) {
      try { this.activeNarration.stop(); } catch { /* already stopped */ }
      this.activeNarration = null;
      this.activeNarrationKey = '';
      if (this.musicDuckGain && this.ctx) {
        this.musicDuckGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.15);
      }
    }
  }

  get isNarrating() {
    return this.activeNarration !== null;
  }

  get narrationKey() {
    return this.activeNarrationKey;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(m ? 0 : 0.72, this.ctx.currentTime + 0.15);
    }
  }

  private busNode(bus: Bus) {
    return bus === 'music' ? this.musicBus : this.sfxBus;
  }

  private connectWithReverb(node: AudioNode, bus: Bus, wet = 0) {
    const dest = this.busNode(bus);
    if (!dest) return;
    node.connect(dest);
    if (wet > 0 && this.reverbInput) {
      const send = this.ctx!.createGain();
      send.gain.value = wet;
      node.connect(send);
      send.connect(this.reverbInput);
    }
  }

  /** A single shaped oscillator note. */
  note(freq: number, when: number, dur: number, opts: NoteOpts = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = Math.max(when, ctx.currentTime);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, t);
    if (opts.vibrato) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = opts.vibrato;
      lfoGain.gain.value = freq * 0.006;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }
    const attack = opts.attack ?? 0.008;
    const release = opts.release ?? Math.min(0.4, dur * 0.6);
    const peak = opts.gain ?? 0.2;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + Math.max(attack, dur - release));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    let tail: AudioNode = gain;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      gain.connect(f);
      tail = f;
    }
    if (opts.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(opts.pan, -1, 1);
      tail.connect(p);
      tail = p;
    }
    osc.connect(gain);
    this.connectWithReverb(tail, opts.bus ?? 'sfx', 0.12);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  pluck(freq: number, when = this.now, dur = 0.5, gain = 0.12, bus: Bus = 'music') {
    this.note(freq, when, dur, { type: 'triangle', gain, attack: 0.004, release: dur * 0.8, bus });
    this.note(freq * 2, when, dur * 0.45, { type: 'sine', gain: gain * 0.28, bus });
  }

  chord(freqs: number[], when: number, dur: number, gain = 0.05, bus: Bus = 'music') {
    freqs.forEach((f, i) => {
      this.note(f, when + i * 0.012, dur, {
        type: 'sine',
        gain,
        attack: 0.18,
        release: dur * 0.5,
        bus,
        pan: (i / Math.max(1, freqs.length - 1) - 0.5) * 0.4,
      });
    });
  }

  noise(when: number, dur: number, opts: { gain?: number; filter?: number; q?: number; type?: BiquadFilterType; bus?: Bus; pan?: number } = {}) {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = Math.max(when, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.frequency.value = opts.filter ?? 1200;
    filter.Q.value = opts.q ?? 0.8;
    const gain = ctx.createGain();
    const peak = opts.gain ?? 0.08;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    let tail: AudioNode = gain;
    if (opts.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = opts.pan;
      gain.connect(p);
      tail = p;
    }
    this.connectWithReverb(tail, opts.bus ?? 'sfx', 0.1);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  kick(when = this.now, gain = 0.35, bus: Bus = 'music') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.13);
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    osc.connect(g);
    this.connectWithReverb(g, bus, 0);
    osc.start(when);
    osc.stop(when + 0.22);
  }

  snare(when = this.now, gain = 0.13, bus: Bus = 'music') {
    this.noise(when, 0.11, { gain, filter: 1700, q: 0.6, type: 'bandpass', bus });
    this.note(190, when, 0.08, { type: 'triangle', gain: gain * 0.4, bus });
  }

  hat(when = this.now, gain = 0.035, bus: Bus = 'music') {
    this.noise(when, 0.035, { gain, filter: 7200, q: 0.7, type: 'highpass', bus });
  }

  // ---------- UI & game sound effects ----------

  sfx(name: string) {
    if (!this.ctx) return;
    const t = this.now + 0.001;
    switch (name) {
      case 'click':
        this.note(660, t, 0.07, { type: 'sine', gain: 0.08 });
        this.note(990, t + 0.03, 0.09, { type: 'sine', gain: 0.05 });
        break;
      case 'pop':
        this.note(520, t, 0.1, { type: 'sine', gain: 0.16 });
        this.note(260, t + 0.02, 0.08, { type: 'triangle', gain: 0.08 });
        this.noise(t, 0.02, { gain: 0.05, filter: 3000, q: 0.5 });
        break;
      case 'bubble':
        this.note(880, t, 0.06, { type: 'sine', gain: 0.05 });
        break;
      case 'chime':
        [1046.5, 1318.5, 1568].forEach((f, i) =>
          this.note(f, t + i * 0.045, 0.55, { type: 'sine', gain: 0.09, attack: 0.01, release: 0.5, bus: 'sfx' }),
        );
        break;
      case 'star':
        [1318.5, 1568, 2093, 2637].forEach((f, i) =>
          this.note(f, t + i * 0.055, 0.5, { type: 'sine', gain: 0.075, release: 0.4 }),
        );
        this.noise(t, 0.25, { gain: 0.03, filter: 5000, type: 'highpass' });
        break;
      case 'success':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this.pluck(f, t + i * 0.1, 0.7, 0.13, 'sfx'),
        );
        this.chord([261.63, 329.63, 392, 523.25], t, 1.8, 0.035, 'sfx');
        break;
      case 'jump':
        this.note(320, t, 0.18, { type: 'triangle', gain: 0.09 });
        if (this.ctx) {
          // tiny upward glide
          const ctx = this.ctx;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(360, t);
          osc.frequency.exponentialRampToValueAtTime(760, t + 0.16);
          g.gain.setValueAtTime(0.001, t);
          g.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
          osc.connect(g);
          this.connectWithReverb(g, 'sfx', 0.08);
          osc.start(t);
          osc.stop(t + 0.2);
        }
        break;
      case 'land':
        this.note(180, t, 0.12, { type: 'sine', gain: 0.12 });
        this.noise(t, 0.08, { gain: 0.03, filter: 500, type: 'lowpass' });
        break;
      case 'splash':
        this.noise(t, 0.25, { gain: 0.07, filter: 900, q: 0.7 });
        this.note(440, t, 0.14, { type: 'sine', gain: 0.06 });
        this.note(720, t + 0.03, 0.18, { type: 'sine', gain: 0.04 });
        break;
      case 'boing':
        this.note(220, t, 0.3, { type: 'sine', gain: 0.1, vibrato: 12 });
        break;
      case 'whoosh':
        this.noise(t, 0.4, { gain: 0.06, filter: 700, q: 0.5, type: 'bandpass' });
        break;
      case 'sparkle':
        for (let i = 0; i < 4; i++) {
          this.note(1600 + Math.random() * 1600, t + i * 0.04, 0.25, { type: 'sine', gain: 0.035 });
        }
        break;
      case 'giggle':
        [0, 0.1, 0.2].forEach((d, i) => {
          this.note(700 + i * 140, t + d, 0.09, { type: 'triangle', gain: 0.06 });
        });
        break;
      case 'snap':
        this.noise(t, 0.03, { gain: 0.08, filter: 2200, q: 1.3 });
        this.note(1200, t, 0.05, { type: 'sine', gain: 0.03 });
        break;
      case 'error':
        this.note(392, t, 0.15, { type: 'sine', gain: 0.055 });
        this.note(330, t + 0.13, 0.2, { type: 'sine', gain: 0.055 });
        break;
      case 'magic':
        [523, 659, 784, 1046, 1318].forEach((f, i) =>
          this.note(f, t + i * 0.06, 0.8, { type: 'sine', gain: 0.06, attack: 0.02, release: 0.7 }),
        );
        this.noise(t, 0.65, { gain: 0.025, filter: 4500, type: 'highpass' });
        break;
      case 'paint':
        this.noise(t, 0.06, { gain: 0.02, filter: 2600, q: 0.6 });
        break;
      case 'drum':
        this.kick(t, 0.2, 'sfx');
        break;
      default:
        this.note(660, t, 0.08, { gain: 0.06 });
    }
  }

  voice(kind: string) {
    if (!this.ctx) return;
    const t = this.now + 0.01;
    const map: Record<string, number[]> = {
      ladybug: [523, 659, 784],
      bee: [587, 698, 880],
      firefly: [440, 554, 659],
      worm: [392, 523, 659],
      snail: [349, 440, 523],
      butterfly: [698, 880, 1046],
    };
    const notes = map[kind] ?? map.ladybug;
    const pitch = 0.9 + Math.random() * 0.2;
    notes.forEach((f, i) => {
      this.note(f * pitch, t + i * 0.075, 0.13, {
        type: 'triangle',
        gain: 0.045,
        attack: 0.015,
        release: 0.09,
        vibrato: 9,
      });
    });
  }

  // ---------- Garden background music ----------

  startMusic(mood: 'day' | 'night' = 'day') {
    if (!this.ctx) return;
    this.mood = mood;
    this.bpm = mood === 'day' ? 88 : 68;
    if (this.musicTimer !== null) return;
    this.nextStepTime = this.now + 0.3;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 180);
    this.scheduleMusic();
  }

  setMood(mood: 'day' | 'night') {
    this.mood = mood;
    this.bpm = mood === 'day' ? 88 : 68;
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusic() {
    if (!this.ctx) return;
    const stepDur = 60 / this.bpm / 2; // eighth notes
    if (this.nextStepTime < this.now - 0.12) this.nextStepTime = this.now + 0.06;
    while (this.nextStepTime < this.now + 0.7) {
      this.playStep(this.step, this.nextStepTime);
      this.nextStepTime += stepDur;
      this.step++;
    }
  }

  private playStep(step: number, t: number) {
    const day = this.mood === 'day';
    const bar = Math.floor(step / 8) % 4;
    const s = step % 8;
    const roots = [130.81, 110, 87.31, 98]; // C A F G
    const chords = [
      [261.63, 329.63, 392, 493.88],
      [220, 261.63, 329.63, 392],
      [174.61, 220, 261.63, 329.63],
      [196, 246.94, 293.66, 329.63],
    ];
    const root = roots[bar];
    const chord = chords[bar];

    if (s === 0) {
      this.chord(chord.map((f) => (day ? f : f / 2)), t, 8 * (60 / this.bpm / 2) * 0.95, day ? 0.028 : 0.04, 'music');
    }
    if (s === 0 || s === 3) {
      this.note(root, t, 1.5, { type: 'sine', gain: day ? 0.1 : 0.12, attack: 0.03, release: 0.8, bus: 'music' });
    }
    if (s === 4) this.note(root * 1.5, t, 1.2, { type: 'triangle', gain: 0.04, bus: 'music' });
    if (s % 2 === 0) {
      this.hat(t, day ? 0.014 : 0.008, 'music');
    }
    if (day && (s === 2 || s === 6)) this.kick(t, 0.035, 'music');

    // A wandering music-box melody.
    const dayMelody = [0, 2, 4, 7, 9, 12];
    const nightMelody = [0, 4, 7, 9, 12, 16];
    const p = day ? 0.29 : 0.16;
    if (Math.random() < p) {
      const scale = day ? dayMelody : nightMelody;
      const degree = scale[Math.floor(Math.random() * scale.length)];
      const freq = chord[0] * Math.pow(2, degree / 12);
      this.note(freq * 2, t, day ? 0.7 : 0.9, {
        type: 'sine',
        gain: day ? 0.028 : 0.022,
        attack: 0.005,
        release: 0.6,
        pan: (Math.random() - 0.5) * 0.6,
        bus: 'music',
      });
    }
    if (step % 32 === 0) this.sfx('sparkle');
  }
}

export const audio = new AudioEngine();
