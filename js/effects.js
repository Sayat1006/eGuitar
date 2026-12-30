import { clamp } from './geometry.js';

/** Ішектің көзге көрінетін дірілі мен ұшқындар. */
export class Effects {
  constructor() {
    this.waves = new Map();
    this.sparks = [];
  }

  pluck(s, velocity, t) {
    const time = performance.now();
    this.shake(s.id, velocity, t);
    this.onPluck?.(s, velocity);
    const x = s.a.x + (s.b.x - s.a.x) * t;
    const y = s.a.y + (s.b.y - s.a.y) * t;
    const n = Math.round(4 + 14 * velocity);
    for (let i = 0; i < n; i++) {
      const dir = Math.random() * Math.PI * 2;
      const v = (40 + Math.random() * 260) * (0.4 + velocity);
      this.sparks.push({
        x, y, vx: Math.cos(dir) * v, vy: Math.sin(dir) * v - 60,
        born: time, life: 350 + Math.random() * 700,
      });
    }
    if (this.sparks.length > 400) this.sparks.splice(0, this.sparks.length - 400);
  }

  /** Дыбыссыз діріл: ішек керілгенде, режим ауысқанда. */
  shake(id, velocity, t = 0.35) {
    this.waves.set(id, { time: performance.now(), velocity, t: clamp(t, 0.08, 0.92) });
  }

  /** Ішектің қазіргі дірілі: 0…1 күші және t нүктесіндегі ауытқу функциясы. */
  wave(id, now, sustain = 1) {
    const w = this.waves.get(id);
    if (!w) return null;
    const age = (now - w.time) / 1000;
    const power = w.velocity * Math.exp((-age * 2.4) / sustain);
    if (power < 0.012) { this.waves.delete(id); return null; }
    // Шертілген ішектің алғашқы гармоникалары – нақты физикадағыдай.
    const modes = [1, 2, 3, 4, 5].map((k) =>
      (Math.sin(k * Math.PI * w.t) / (k * k)) * Math.cos(age * 58 * k) * Math.exp(-age * k * 0.9));
    return {
      power,
      envelope: (t) => Math.sin(Math.PI * t) * Math.sin(Math.PI * w.t) * power,
      at: (t) => modes.reduce((sum, m, i) => sum + m * Math.sin((i + 1) * Math.PI * t), 0) * power,
    };
  }

  step(now, dt) {
    const k = dt / 1000;
    this.sparks = this.sparks.filter((p) => now - p.born < p.life);
    for (const p of this.sparks) {
      p.vy += 520 * k;
      p.x += p.vx * k;
      p.y += p.vy * k;
    }
  }
}
