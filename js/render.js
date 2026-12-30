import { clamp } from './geometry.js';
import { NECK_END } from './instrument.js';
import { mix, smooth, Spring } from './motion.js';
import { fretPos, noteName, solfege } from './music.js';

const FONT = '"Geologica", system-ui, sans-serif';
const FINGERTIPS = [4, 8, 12, 16, 20];

/** 3D көріністің үстіндегі 2D қабат: ішектер, діріл, қол, белгілер. */
export class Renderer {
  constructor(canvas, game, stage3d) {
    this.g = canvas.getContext('2d');
    this.game = game;
    this.s3 = stage3d;
    this.under = { x: new Spring(0, 90, 15), y: new Spring(0, 90, 15), w: new Spring(0, 90, 15) };
  }

  /** dark – камера қосулы: ақ түс; әйтпесе ашық студия: қара сия. */
  draw(now, dt, { connections, starting, camera, active }) {
    const { g, game, s3 } = this;
    const { mode } = game;
    this.camera = camera;
    this.rgb = camera ? '255,255,255' : '16,24,28';
    g.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
    g.clearRect(0, 0, game.w, game.h);

    const air = mode === game.air;
    this.#morphLines(now, air);
    if (!starting) {
      if (!air && s3.settled) this.#instrument(mode, now);
      this.#hands(game.memory.hands, connections);
      if (air) this.#air(mode, now);
      else this.#progress(mode);
    }
    this.#sparks(now);
    this.#underline(active, now, dt / 1000);
  }

  color(alpha) { return `rgba(${this.rgb},${alpha})`; }

  #text(str, x, y, size, alpha = 1, weight = 500) {
    const { g } = this;
    g.font = `${Math.round(weight)} ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (this.camera) {
      g.shadowColor = 'rgba(0,0,0,.6)';
      g.shadowBlur = 10;
    }
    g.fillStyle = this.color(alpha);
    g.fillText(str, x, y);
    g.shadowBlur = 0;
  }

  // Режим ауысқанда 24 ішек бірігіп, ажырайды.
  #morphLines(now, air) {
    const { g, s3, game } = this;
    if (!air && s3.settled) return;
    const fade = air ? 1 - smooth(s3.play.x * 1.6) : 1;
    if (fade < 0.01) return;
    const solid = clamp(s3.solid.x);
    g.lineWidth = 1.5;
    g.lineCap = 'round';
    const w = game.effects.wave('hero', now, 1.4);
    s3.lines(now).forEach((l, j) => {
      // Аспап үстінде ішек ашық түсті, ауада – сия түсті.
      const c = this.camera ? 255 : null;
      const mixc = (ink, light) => Math.round(c ?? mix(ink, light, solid));
      g.strokeStyle = `rgba(${mixc(16, 255)},${mixc(24, 246)},${mixc(28, 226)},${fade * mix(0.25 + 0.75 * l.depth, 1, solid)})`;
      this.#curve(l.a, l.b, w ? (q) => w.at(q) * 60 * Math.cos(j * 1.7) * (1 - solid) : null);
      g.stroke();
    });
  }

  #curve(a, b, offset, from = 0) {
    const { g } = this;
    g.beginPath();
    g.moveTo(a.x, a.y);
    if (!offset) { g.lineTo(b.x, b.y); return; }
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    for (let i = 0; i <= 44; i++) {
      const q = i / 44;
      const t = from + (1 - from) * q;
      const d = offset(q);
      g.lineTo(a.x + (b.x - a.x) * t + nx * d, a.y + (b.y - a.y) * t + ny * d);
    }
  }

  /** Дірілдеген ішек: көз көретін бұлдыр «ұршық» пен оның ішіндегі ішектің өзі. */
  #string(a, b, wave, { amp, width, line, from = 0 }) {
    const { g } = this;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (wave) {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const env = (q) => wave.envelope(q) * amp;
      g.beginPath();
      for (const side of [1, -1]) {
        for (let i = 0; i <= 44; i++) {
          const q = side > 0 ? i / 44 : 1 - i / 44;
          const t = from + (1 - from) * q;
          const d = env(q) * side;
          g.lineTo(a.x + (b.x - a.x) * t + n.x * d, a.y + (b.y - a.y) * t + n.y * d);
        }
      }
      g.fillStyle = line.replace(/[\d.]+\)$/, '.16)');
      g.fill();
      if (this.camera) {
        g.globalCompositeOperation = 'lighter';
        for (const [extra, alpha] of [[18, 0.12], [8, 0.28]]) {
          g.strokeStyle = `rgba(178,200,255,${alpha * Math.min(1, wave.power * 1.8)})`;
          g.lineWidth = width + extra;
          this.#curve(a, b, (q) => wave.at(q) * amp, from);
          g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.strokeStyle = line;
    g.lineWidth = width;
    this.#curve(a, b, wave && ((q) => wave.at(q) * amp), from);
    g.stroke();
    g.restore();
  }

  #air(air, now) {
    const { g, game } = this;
    const drawOne = (s, k) => {
      const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
      const at = (p) => ({ x: mix(mid.x, p.x, k), y: mix(mid.y, p.y, k) });
      const [a, b] = [at(s.a), at(s.b)];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const wave = game.effects.wave(s.id, now, 1.6);
      this.#string(a, b, wave, { amp: Math.min(len * 0.1, 48), width: 2.4, line: this.color(k) });
      g.fillStyle = this.color(k);
      for (const p of [a, b]) {
        g.beginPath();
        g.arc(p.x, p.y, 4 * k, 0, 7);
        g.fill();
      }
      // Нота аты шертілгенде қалыңдап, қайта жіңішкереді.
      const hot = wave ? wave.power : 0;
      this.#text(s.label, mid.x, mid.y - 30 - hot * 10, 18 + hot * 12, k, 400 + hot * 450);
    };
    for (const s of air.strings) drawOne(s, 1);
    air.gone = air.gone.filter((o) => now - o.at < 260);
    for (const o of air.gone) drawOne(o.s, 1 - smooth((now - o.at) / 260));
  }

  #instrument(ins, now) {
    const { g, game, s3 } = this;
    const guitar = ins === game.guitar;
    const n = ins.strings.length;
    const half = ins.gap * (n - 1) / 2 + 0.014;
    const size = clamp(ins.len * 0.022, 11, 19);
    const at = (t, d) => s3.project(t, d);

    if (guitar) {
      const count = ins.chords.length;
      this.zone ??= new Spring(0, 120, 16);
      this.zone.to = ins.chords.indexOf(ins.chord);
      this.zone.step(1 / 60);
      const span = NECK_END / count;
      const x0 = this.zone.x * span + 0.006;
      const x1 = x0 + span - 0.012;
      g.beginPath();
      for (const [t, d] of [[x0, -half], [x1, -half], [x1, half], [x0, half]]) {
        const p = at(t, d);
        g.lineTo(p.x, p.y);
      }
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,.26)';
      g.fill();
      ins.chords.forEach((name, i) => {
        const on = clamp(1 - Math.abs(this.zone.x - i));
        const p = at((i + 0.5) * span, -half - 0.04);
        this.#text(name, p.x, p.y, size * (1.1 + on * 0.55), 0.6 + on * 0.4, 400 + on * 350);
      });
    } else {
      for (const f of ins.frets) {
        if (!f) continue;
        const on = f === ins.fret;
        // Тығыз перне аттары бір-біріне мінбесін.
        const prev = ins.frets[ins.frets.indexOf(f) - 1];
        const room = (fretPos(f) + fretPos(f - 1) - (prev ? fretPos(prev) + fretPos(prev - 1) : 0)) * ins.len / 2;
        if (!on && room < size * 1.4 && f % 12) continue;
        const p = at((fretPos(f - 1) + fretPos(f)) / 2, half + 0.036);
        const m = ins.tuning[1] + f;
        this.#text(ins.frets.length > 9 ? noteName(m).slice(0, -1) : solfege(m), p.x, p.y,
          size * (on ? 1.25 : 0.82), on ? 1 : 0.65, on ? 750 : 400);
      }
    }

    for (const s of ins.strings) {
      const d = (s.i - (n - 1) / 2) * ins.gap;
      const width = guitar ? 1.1 + (n - 1 - s.i) * 0.28 : 2.2 - s.i * 0.7;
      this.#string(at(0, d), at(1, d), game.effects.wave(s.id, now, 0.8), {
        amp: ins.gap * ins.len * 0.75, width, line: 'rgba(255,248,232,1)', from: ins.pressedAt?.(s.i) ?? 0,
      });
    }

    if (!guitar && ins.fret) {
      const t = (fretPos(ins.fret - 1) + fretPos(ins.fret)) / 2;
      g.fillStyle = '#fff';
      for (const i of ins.both ? [0, 1] : [1]) {
        const p = at(t, (i - 0.5) * ins.gap);
        g.beginPath();
        g.arc(p.x, p.y, size * 0.5, 0, 7);
        g.fill();
      }
    }
  }

  #hands(hands, connections) {
    const { g } = this;
    for (const { pts, visible, pinch, pinchPos } of hands) {
      if (!visible) continue;
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.lineWidth = 1.5;
      g.beginPath();
      for (const [a, b] of connections) {
        g.moveTo(pts[a].x, pts[a].y);
        g.lineTo(pts[b].x, pts[b].y);
      }
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      pts.forEach((p, i) => {
        const r = FINGERTIPS.includes(i) ? 5 : 2;
        g.moveTo(p.x + r, p.y);
        g.arc(p.x, p.y, r, 0, 7);
      });
      g.fill();
      if (pinch) {
        g.lineWidth = 2;
        g.strokeStyle = '#fff';
        g.beginPath();
        g.arc(pinchPos.x, pinchPos.y, 15, 0, 7);
        g.stroke();
      }
    }
  }

  #progress(ins) {
    if (!ins.progress || !ins.still) return;
    const { g } = this;
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    for (const p of [ins.still.l, ins.still.r]) {
      g.beginPath();
      g.arc(p.x, p.y, 28, -Math.PI / 2, -Math.PI / 2 + ins.progress * Math.PI * 2);
      g.stroke();
    }
  }

  #sparks(now) {
    const { g } = this;
    g.lineWidth = 1.5;
    g.lineCap = 'round';
    for (const p of this.game.effects.sparks) {
      g.strokeStyle = this.color(1 - (now - p.born) / p.life);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
      g.stroke();
    }
  }

  // Таңдалған режимнің астындағы сызық та – ішек: ауысқанда дірілдейді.
  #underline(el, now, dt) {
    const r = el.getBoundingClientRect();
    const { x, y, w } = this.under;
    x.to = r.left;
    y.to = r.bottom + Math.min(4, r.height * 0.02);
    w.to = r.width;
    if (!w.x) for (const s of [x, y, w]) s.set(s.to);
    for (const s of [x, y, w]) s.step(dt);
    const a = { x: x.x, y: y.x };
    const b = { x: x.x + w.x, y: y.x };
    const wave = this.game.effects.wave('nav', now, 1);
    this.g.strokeStyle = this.color(1);
    this.g.lineWidth = 2;
    this.g.lineCap = 'round';
    this.#curve(a, b, wave && ((q) => wave.at(q) * 16));
    this.g.stroke();
  }
}
