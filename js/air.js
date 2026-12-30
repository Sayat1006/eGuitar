import { crossing, dist } from './geometry.js';
import { AIR_NOTES, airNoteIndex, noteName } from './music.js';
import { speedToVelocity, TIPS_ALL } from './play.js';

const MAX_STRINGS = 8;

/** 1-режим: екі қолмен шымшып, ауаға ішек тарту. */
export class AirMode {
  constructor(game) {
    this.game = game;
    this.strings = [];
    this.gone = []; // жойылып бара жатқан ішектер – жиырылу анимациясы үшін
    this.nextId = 1;
  }

  get ref() { return Math.min(this.game.w, this.game.h * 1.6); }

  add(a, b) {
    const s = { id: `air${this.nextId++}`, a: { ...a }, b: { ...b }, holders: new Set(), last: new Map(), note: null };
    this.strings.push(s);
    while (this.strings.length > MAX_STRINGS) this.remove(this.strings[0]);
    this.#tune(s);
    return s;
  }

  remove(s) {
    this.strings = this.strings.filter((o) => o !== s);
    this.gone.push({ s, at: performance.now() });
    this.game.sound.stop(s.id, undefined, 0.05);
  }

  clear() {
    for (const s of [...this.strings]) this.remove(s);
  }

  resize(kx, ky) {
    for (const s of this.strings) {
      for (const p of [s.a, s.b]) { p.x *= kx; p.y *= ky; }
      this.#tune(s);
    }
  }

  #tune(s) {
    s.note = airNoteIndex(dist(s.a, s.b) / this.ref, s.note);
    s.midi = AIR_NOTES[s.note];
    s.label = noteName(s.midi);
  }

  /** Нүктеге жақын ішек ұшын табады. */
  endNear(p, radius = this.ref * 0.045) {
    let best = null;
    for (const s of this.strings) {
      for (const end of ['a', 'b']) {
        const d = dist(s[end], p);
        if (d < radius) { radius = d; best = { s, end }; }
      }
    }
    return best;
  }

  hold(holder, grab) {
    grab.s.holders.add(holder);
    holder.grab = grab;
  }

  drag(holder, p) {
    const { s, end } = holder.grab;
    s[end].x = p.x;
    s[end].y = p.y;
    this.#tune(s);
  }

  drop(holder) {
    const s = holder.grab?.s;
    holder.grab = null;
    if (!s) return;
    s.holders.delete(holder);
    if (s.holders.size) return;
    if (dist(s.a, s.b) < this.ref * 0.07) {
      this.remove(s); // ұштарын біріктірсе, ішек жойылады
      this.game.log('ұштары бірікті', 'ішек жойылды');
    } else {
      this.game.effects.shake(s.id, 0.35, 0.5);
      this.game.log('саусақ жіберілді', `ішек ілінді ${s.label}`);
    }
  }

  hands(hands, now) {
    // Кадрдан жоғалған қол ішекті босатады.
    for (const s of this.strings) {
      for (const h of [...s.holders]) if (h.palm && !hands.includes(h)) this.drop(h);
    }
    for (const h of hands) {
      if (h.pinch && !h.wasPinched) {
        const grab = this.endNear(h.pinchPos);
        if (grab) this.hold(h, grab);
      }
      if (!h.pinch && h.grab) this.drop(h);
      h.wasPinched = h.pinch;
    }

    const free = hands.filter((h) => h.pinch && !h.grab);
    if (free.length === 2 && dist(free[0].pinchPos, free[1].pinchPos) > this.ref * 0.04) {
      const s = this.add(free[0].pinchPos, free[1].pinchPos);
      this.hold(free[0], { s, end: 'a' });
      this.hold(free[1], { s, end: 'b' });
      this.game.log('екі қол шымшыды', 'ішек тарту');
    }
    for (const h of hands) if (h.grab && h.visible) this.drag(h, h.pinchPos);

    for (const h of hands) {
      if (h.pinch || !h.dt || now - h.releasedAt < 220) continue;
      for (const i of TIPS_ALL) this.sweep(h.id, h.prev[i], h.pts[i], h.dt, now);
    }
  }

  /** Саусақ ұшының жолы ішектерді қиса – дыбыс. */
  sweep(who, p0, p1, dt, now) {
    const speed = dist(p0, p1) / (dt / 1000);
    const velocity = speedToVelocity(speed / this.game.h, this.game.sensitivity);
    if (velocity === null) return;
    for (const s of this.strings) {
      const hit = crossing(p0, p1, s.a, s.b);
      if (!hit || hit.t < 0.03 || hit.t > 0.97) continue;
      if (now - (s.last.get(who) ?? -1e9) < 120) continue;
      s.last.set(who, now);
      this.pluck(s, velocity, hit.t, Math.min(hit.s * dt, 40) / 1000, speed);
    }
  }

  pluck(s, velocity, t = 0.5, delay = 0, speed = 0) {
    this.game.sound.play(s.id, 'air', s.midi, velocity, delay);
    this.game.effects.pluck(s, velocity, t);
    this.game.log(`шерту ${Math.round(speed)} px/с`, `дыбыс ${s.label}`, true);
  }

  // --- Тінтуір мен сенсорлы экран ---
  pointerDown(p, all) {
    if (p.type === 'mouse') {
      const grab = this.endNear(p, this.ref * 0.03);
      if (grab) this.hold(p, grab);
      else p.anchor = { x: p.x, y: p.y };
    } else if (all.length === 2 && !all.some((o) => o.grab)) {
      const s = this.add(all[0], all[1]);
      this.hold(all[0], { s, end: 'a' });
      this.hold(all[1], { s, end: 'b' });
    }
  }

  pointerMove(p, dt, now) {
    if (p.anchor && dist(p.anchor, p) > this.ref * 0.04) {
      const s = this.add(p.anchor, p);
      p.anchor = null;
      this.hold(p, { s, end: 'b' });
    }
    if (p.grab) this.drag(p, p);
    else if (!p.anchor) this.sweep(p.id, p.prev, p, dt, now);
  }

  pointerUp(p) {
    p.anchor = null;
    if (p.grab) this.drop(p);
  }

  key(code) {
    if (code !== 'Space') return;
    [...this.strings].sort((a, b) => a.midi - b.midi)
      .forEach((s, i) => this.pluck(s, 0.6, 0.4, i * 0.09));
  }
}
