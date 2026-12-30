import { fretPos, noteName, solfege } from './music.js';
import { NECK_END } from './instrument.js';

const FONT = 'ui-monospace, Menlo, Consolas, monospace';

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.game = game;
  }

  draw(now, connections) {
    const { g, game } = this;
    const { w, h, mode } = game;
    g.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (mode !== game.air) this.#instrument(mode);
    this.#hands(game.memory.hands, connections);
    for (const s of mode.strings) this.#string(s, now);
    if (mode === game.air) this.#airLabels(mode);
    else this.#progress(mode);
    this.#sparks(now);
  }

  #text(str, x, y, size, color = '#fff', align = 'center') {
    const { g } = this;
    g.font = `700 ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineWidth = size / 4;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,.75)';
    g.strokeText(str, x, y);
    g.fillStyle = color;
    g.fillText(str, x, y);
  }

  #hands(hands, connections) {
    const { g } = this;
    for (const { pts, visible } of hands) {
      if (!visible) continue;
      g.strokeStyle = '#f0202a';
      g.lineWidth = 2.5;
      g.beginPath();
      for (const [a, b] of connections) {
        g.moveTo(pts[a].x, pts[a].y);
        g.lineTo(pts[b].x, pts[b].y);
      }
      g.stroke();
      g.fillStyle = '#8dff3a';
      g.beginPath();
      for (const p of pts) {
        g.moveTo(p.x + 5, p.y);
        g.arc(p.x, p.y, 5, 0, 7);
      }
      g.fill();
    }
  }

  #string(s, now) {
    const { g, game } = this;
    const air = game.mode === game.air;
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1;
    const nx = -(s.b.y - s.a.y) / len;
    const ny = (s.b.x - s.a.x) / len;
    const wave = game.effects.wave(s.id, now, air ? 1.6 : 0.8);
    const amp = air ? Math.min(len * 0.09, 46) : game.mode.gap * len * 0.42;
    const from = air ? 0 : (game.mode.pressedAt?.(s.i) ?? 0);

    const trace = (k) => {
      g.beginPath();
      g.moveTo(s.a.x, s.a.y);
      if (wave) {
        for (let i = 0; i <= 48; i++) {
          const q = i / 48;
          const t = from + (1 - from) * q;
          const d = wave.at(q) * amp * k;
          g.lineTo(s.a.x + (s.b.x - s.a.x) * t + nx * d, s.a.y + (s.b.y - s.a.y) * t + ny * d);
        }
      } else {
        g.lineTo(s.b.x, s.b.y);
      }
      g.stroke();
    };

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const base = air ? 2.6 : 1.4 + (s.count - 1 - s.i) * (s.count > 2 ? 0.35 : 0.8);
    g.strokeStyle = 'rgba(0,0,0,.35)';
    g.lineWidth = base + 2;
    trace(1);
    if (wave) {
      g.globalCompositeOperation = 'lighter';
      const glow = Math.min(1, wave.power * 1.6);
      for (const [width, alpha] of [[22, 0.1], [12, 0.2], [6, 0.4]]) {
        g.strokeStyle = `rgba(190,120,255,${alpha * glow})`;
        g.lineWidth = base + width * (air ? 1 : 0.5);
        trace(1);
      }
      g.strokeStyle = `rgba(255,255,255,${0.5 * glow})`;
      g.lineWidth = 1;
      trace(-0.7);
      trace(0.4);
    }
    g.strokeStyle = air ? '#fff' : '#fff6dc';
    g.lineWidth = base;
    trace(1);
    g.restore();
  }

  #airLabels(air) {
    const { g } = this;
    for (const s of air.strings) {
      g.fillStyle = '#fff';
      for (const p of [s.a, s.b]) {
        g.beginPath();
        g.arc(p.x, p.y, 5, 0, 7);
        g.fill();
      }
      this.#text(s.label, (s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2 - 26, 20);
    }
  }

  #sparks(now) {
    const { g } = this;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 1.8;
    for (const p of this.game.effects.sparks) {
      g.strokeStyle = `rgba(255,240,255,${1 - (now - p.born) / p.life})`;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 0.018, p.y - p.vy * 0.018);
      g.stroke();
    }
    g.restore();
  }

  #progress(ins) {
    if (!ins.progress || !ins.still) return;
    const { g } = this;
    g.strokeStyle = '#8dff3a';
    g.lineWidth = 5;
    for (const p of [ins.still.l, ins.still.r]) {
      g.beginPath();
      g.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + ins.progress * Math.PI * 2);
      g.stroke();
    }
  }

  // --- Домбыра мен гитараның суреті. Координата: x – мойын бойымен (0…1), y – көлденең. ---
  #instrument(ins) {
    const { g, game } = this;
    const { a, u, v, len } = ins;
    const guitar = ins === game.guitar;
    g.save();
    g.transform(u.x * len, u.y * len, v.x * len, v.y * len, a.x, a.y);
    const half = ins.gap * (ins.strings.length - 1) / 2 + 0.014;
    const wood = g.createLinearGradient(0, -0.2, 0, 0.2);
    for (const [stop, color] of guitar
      ? [[0, '#e9a95c'], [0.5, '#c9782f'], [1, '#7a3d14']]
      : [[0, '#f0c987'], [0.5, '#d99a4e'], [1, '#94571f']]) wood.addColorStop(stop, color);

    // Корпус
    g.globalAlpha = 0.62;
    g.fillStyle = wood;
    g.strokeStyle = '#4a2409';
    g.lineWidth = 0.006;
    g.beginPath();
    if (guitar) {
      g.moveTo(0.58, 0);
      for (const k of [-1, 1]) {
        const path = [[0.58, 0.17, 0.72, 0.175, 0.78, 0.125], [0.82, 0.1, 0.86, 0.115, 0.89, 0.15], [0.96, 0.24, 1.2, 0.23, 1.2, 0]];
        g.moveTo(0.58, 0);
        for (const c of path) g.bezierCurveTo(c[0], c[1] * k, c[2], c[3] * k, c[4], c[5] * k);
      }
    } else {
      for (const k of [-1, 1]) {
        g.moveTo(0.56, 0);
        g.lineTo(0.56, 0.022 * k);
        g.bezierCurveTo(0.68, 0.05 * k, 0.76, 0.2 * k, 0.95, 0.2 * k);
        g.bezierCurveTo(1.1, 0.2 * k, 1.16, 0.09 * k, 1.16, 0);
      }
    }
    g.fill();
    g.stroke();

    // Дыбыс ойығы
    g.globalAlpha = 0.75;
    g.fillStyle = '#2a1206';
    g.beginPath();
    g.arc(guitar ? 0.76 : 0.83, 0, guitar ? 0.062 : 0.026, 0, 7);
    g.fill();
    g.strokeStyle = '#f6dca6';
    g.lineWidth = 0.005;
    g.beginPath();
    g.arc(guitar ? 0.76 : 0.83, 0, guitar ? 0.074 : 0.036, 0, 7);
    g.stroke();
    if (!guitar) this.#ornament();

    // Мойын, бас, құлақтар
    g.globalAlpha = 0.72;
    g.fillStyle = guitar ? '#3a1e10' : '#8a4f1f';
    g.beginPath();
    g.rect(0, -half, guitar ? 0.66 : 0.6, half * 2);
    g.fill();
    g.fillStyle = guitar ? '#5b2f14' : '#a5652b';
    g.beginPath();
    g.moveTo(0, -half);
    g.lineTo(-0.04, -half * 1.35);
    g.lineTo(-0.15, -half * 1.15);
    g.lineTo(-0.15, half * 1.15);
    g.lineTo(-0.04, half * 1.35);
    g.lineTo(0, half);
    g.fill();
    g.fillStyle = '#f6e7c8';
    g.beginPath();
    for (const x of guitar ? [-0.045, -0.085, -0.125] : [-0.09]) {
      for (const k of [-1, 1]) {
        g.moveTo(x + 0.012, half * 1.7 * k);
        g.arc(x, half * 1.7 * k, 0.012, 0, 7);
      }
    }
    g.fill();

    // Перне, табалдырық, тиек
    g.globalAlpha = 0.9;
    g.fillStyle = '#efe6cf';
    for (let n = 1; n <= 12; n++) {
      if (guitar || ins.frets.includes(n)) g.fillRect(fretPos(n) - 0.002, -half, 0.004, half * 2);
    }
    g.fillRect(-0.006, -half, 0.008, half * 2);
    g.fillStyle = '#2a1206';
    g.fillRect(0.995, -half * 1.25, 0.012, half * 2.5);
    g.restore();

    const at = (t, d) => ({ x: a.x + (u.x * t + v.x * d) * len, y: a.y + (u.y * t + v.y * d) * len });
    const size = Math.max(13, Math.min(24, len * 0.026));
    if (guitar) {
      const n = ins.chords.length;
      ins.chords.forEach((name, i) => {
        const on = name === ins.chord;
        const t0 = (i / n) * NECK_END;
        if (on) {
          g.save();
          g.transform(u.x * len, u.y * len, v.x * len, v.y * len, a.x, a.y);
          g.fillStyle = 'rgba(141,255,58,.35)';
          g.fillRect(t0, -half, NECK_END / n, half * 2);
          g.restore();
        }
        const p = at(t0 + NECK_END / n / 2, -half - 0.035);
        this.#text(name, p.x, p.y, size * (on ? 1.5 : 1.1), on ? '#8dff3a' : '#fff');
      });
    } else {
      for (const n of ins.frets) {
        if (!n) continue;
        const p = at((fretPos(n - 1) + fretPos(n)) / 2, half + 0.03);
        const on = n === ins.fret;
        this.#text(ins.frets.length > 9 ? noteName(ins.tuning[1] + n).slice(0, -1) : solfege(ins.tuning[1] + n),
          p.x, p.y, size * (on ? 1.05 : 0.62), on ? '#8dff3a' : '#fff');
      }
      if (ins.fret) {
        const t = (fretPos(ins.fret - 1) + fretPos(ins.fret)) / 2;
        g.fillStyle = '#8dff3a';
        for (const i of ins.both ? [0, 1] : [1]) {
          const p = at(t, (i - 0.5) * ins.gap);
          g.beginPath();
          g.arc(p.x, p.y, size * 0.42, 0, 7);
          g.fill();
        }
      }
      const p = at(0.86, -0.24);
      this.#text(ins.label, p.x, p.y, size * 1.4);
    }
  }

  // Қошқар мүйіз өрнегі
  #ornament() {
    const { g } = this;
    g.save();
    g.strokeStyle = '#5c2a0c';
    g.lineWidth = 0.007;
    g.lineCap = 'round';
    for (const k of [-1, 1]) {
      g.beginPath();
      g.moveTo(1.12, 0);
      g.bezierCurveTo(1.07, 0.01 * k, 1.05, 0.04 * k, 1.055, 0.075 * k);
      g.bezierCurveTo(1.06, 0.12 * k, 1.005, 0.125 * k, 1.003, 0.092 * k);
      g.bezierCurveTo(1.002, 0.07 * k, 1.03, 0.068 * k, 1.03, 0.088 * k);
      g.stroke();
    }
    g.restore();
  }
}
