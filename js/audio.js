import { midiToFreq } from './music.js';
import { pluck, TIMBRES } from './synth.js';

// Аспап корпусының резонансы: [жиілік, күшейту дБ, Q]
const BODIES = {
  air: { gain: 0.5, wet: 0.45, peaks: [] },
  dombra: { gain: 0.95, wet: 0.12, peaks: [[210, 5, 2], [480, 4, 2.5], [1500, 3, 1.5]], cut: 5200 },
  guitar: { gain: 0.6, wet: 0.2, peaks: [[105, 4, 2], [215, 3, 2], [2600, 2, 1]], cut: 9000 },
};
const LEVELS = 4;

export class Sound {
  constructor() {
    this.cache = new Map();
    this.voices = new Map();
  }

  /** Браузер дыбысты тек батырма басылғаннан кейін қосуға рұқсат береді. */
  async start() {
    if (!this.ctx) this.#build();
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  #build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new Ctx({ latencyHint: 'interactive' });
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -12;
    out.ratio.value = 6;
    out.attack.value = 0.002;
    out.release.value = 0.15;
    out.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.#room(2.2);
    reverb.connect(out);

    this.buses = {};
    for (const [name, body] of Object.entries(BODIES)) {
      const input = ctx.createGain();
      input.gain.value = body.gain;
      let node = input;
      for (const [f, dB, q] of body.peaks) {
        const eq = ctx.createBiquadFilter();
        eq.type = 'peaking';
        eq.frequency.value = f;
        eq.gain.value = dB;
        eq.Q.value = q;
        node = node.connect(eq);
      }
      if (body.cut) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = body.cut;
        node = node.connect(lp);
      }
      const wet = ctx.createGain();
      wet.gain.value = body.wet;
      node.connect(out);
      node.connect(wet).connect(reverb);
      this.buses[name] = input;
    }
  }

  #room(seconds) {
    const { ctx } = this;
    const n = Math.floor(seconds * ctx.sampleRate);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < n; i++) {
        y += 0.45 * ((Math.random() * 2 - 1) - y);
        d[i] = y * (1 - i / n) ** 3;
      }
    }
    return buf;
  }

  #buffer(timbre, midi, level) {
    const key = `${timbre}/${midi}/${level}`;
    let buf = this.cache.get(key);
    if (!buf) {
      const data = pluck(midiToFreq(midi), this.ctx.sampleRate, TIMBRES[timbre], (level + 1) / LEVELS);
      buf = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      buf.copyToChannel(data, 0);
      this.cache.set(key, buf);
    }
    return buf;
  }

  /** Ноталарды алдын ала есептеу: алғашқы шерту кешікпейді. */
  prepare(timbre, midis) {
    const jobs = midis.flatMap((m) => Array.from({ length: LEVELS }, (_, l) => [m, l]));
    clearTimeout(this.job);
    const step = () => {
      const end = performance.now() + 4;
      while (jobs.length && performance.now() < end) this.#buffer(timbre, ...jobs.shift());
      if (jobs.length) this.job = setTimeout(step, 12);
    };
    step();
  }

  /** key – ішектің аты: бір ішекте бір мезетте бір ғана дыбыс болады. */
  play(key, timbre, midi, velocity, delay = 0) {
    if (this.ctx?.state !== 'running') return;
    const when = this.ctx.currentTime + delay;
    this.stop(key, when);
    const src = this.ctx.createBufferSource();
    const level = Math.min(LEVELS - 1, Math.floor(velocity * LEVELS));
    src.buffer = this.#buffer(timbre, midi, level);
    const gain = this.ctx.createGain();
    gain.gain.value = 0.18 + 0.82 * velocity;
    src.connect(gain).connect(this.buses[timbre]);
    src.start(when);
    const voice = { src, gain, midi };
    this.voices.set(key, voice);
    src.onended = () => {
      gain.disconnect();
      if (this.voices.get(key) === voice) this.voices.delete(key);
    };
  }

  /** Саусақ перне бойымен сырғығанда дыбыс үзілмей өзгереді. */
  bend(key, midi) {
    const v = this.voices.get(key);
    if (v) v.src.playbackRate.setTargetAtTime(2 ** ((midi - v.midi) / 12), this.ctx.currentTime, 0.018);
  }

  stop(key, when = this.ctx?.currentTime, fade = 0.012) {
    const v = this.voices.get(key);
    if (!v) return;
    this.voices.delete(key);
    v.gain.gain.setTargetAtTime(0, when, fade);
    v.src.stop(when + fade * 8);
  }

  stopAll() {
    for (const key of [...this.voices.keys()]) this.stop(key, undefined, 0.05);
  }
}
