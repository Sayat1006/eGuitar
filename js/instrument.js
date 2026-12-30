import { clamp, crossing, dist } from './geometry.js';
import {
  CHORD_SETS, DOMBRA_TUNING, FRETS_ALL, FRETS_EASY, GUITAR_TUNING,
  chordNotes, fretAt, fretPos, noteName, solfege,
} from './music.js';
import { speedToVelocity } from './play.js';

export const NECK_END = 0.56; // мойын осы жерде бітеді, әрі қарай – шерту аймағы
const SETUP_MS = 450;

/**
 * 2 және 3-режим: мойны мен корпусы бар аспап.
 * Орны a (бас жағы) және b (тиек) нүктелерімен беріледі.
 */
class Instrument {
  constructor(game, timbre, tuning, gap) {
    this.game = game;
    this.timbre = timbre;
    this.tuning = tuning;
    this.gap = gap; // ішектер арасы, мойын ұзындығына қатынасы
    this.flipped = false;
    this.last = new Map();
    this.strings = tuning.map((midi, i) => ({ id: `${timbre}${i}`, i, midi, a: {}, b: {} }));
    this.reset();
  }

  reset() {
    const { w, h } = this.game;
    const [l, r] = [{ x: w * 0.18, y: h * 0.4 }, { x: w * 0.8, y: h * 0.47 }];
    if (h > w * 1.1) { // телефон: ұзынырақ болуы үшін қиғаш
      Object.assign(l, { x: w * 0.2, y: h * 0.21 });
      Object.assign(r, { x: w * 0.73, y: h * 0.57 });
    }
    this.a = this.flipped ? { x: w - l.x, y: l.y } : l;
    this.b = this.flipped ? { x: w - r.x, y: r.y } : r;
    this.#layout();
  }

  flip() {
    this.flipped = !this.flipped;
    this.reset();
  }

  clear() {
    this.game.sound.stopAll();
    this.reset();
  }

  resize() { this.reset(); }

  #layout() {
    const { a, b } = this;
    this.len = Math.max(1, dist(a, b));
    this.u = { x: (b.x - a.x) / this.len, y: (b.y - a.y) / this.len };
    // v әрқашан төмен қарайды: жуан ішек жоғарыда тұрады.
    this.v = this.u.x >= 0 ? { x: -this.u.y, y: this.u.x } : { x: this.u.y, y: -this.u.x };
    const n = this.strings.length;
    for (const s of this.strings) {
      const d = (s.i - (n - 1) / 2) * this.gap * this.len;
      s.a.x = a.x + this.v.x * d; s.a.y = a.y + this.v.y * d;
      s.b.x = b.x + this.v.x * d; s.b.y = b.y + this.v.y * d;
    }
  }

  /** Экран нүктесі → аспап координатасы: t – мойын бойымен, d – көлденең. */
  local(p) {
    const x = p.x - this.a.x;
    const y = p.y - this.a.y;
    return { t: (x * this.u.x + y * this.u.y) / this.len, d: (x * this.v.x + y * this.v.y) / this.len };
  }

  onNeck(p) {
    const { t, d } = this.local(p);
    return t > -0.1 && t < NECK_END && Math.abs(d) < 0.2;
  }

  hands(hands, now) {
    if (this.#setup(hands, now)) return;
    let press = null;
    for (const h of hands) {
      const tip = h.pts[8];
      if (this.onNeck(tip)) {
        const d = Math.abs(this.local(tip).d);
        if (!press || d < press.d) press = { t: this.local(tip).t, d, both: h.pinch };
      } else if (h.dt) {
        this.sweep(h.id, h.prev[8], tip, h.dt, now);
      }
    }
    if (press) {
      this.handOnNeck = true;
      this.press(press.t, press.both);
    } else if (this.handOnNeck) {
      this.handOnNeck = false;
      this.release();
    }
  }

  /** Екі қол шымшып, қозғалмай тұрса – аспап қолға «ілінеді». */
  #setup(hands, now) {
    const pinched = hands.filter((h) => h.pinch);
    if (pinched.length < 2) {
      if (this.moving) this.game.log('саусақ жіберілді', 'аспап ілінді');
      this.moving = false;
      this.still = null;
      this.progress = 0;
      return false;
    }
    const [l, r] = pinched.map((h) => h.pinchPos).sort((p, q) => p.x - q.x);
    if (!this.moving) {
      const near = this.game.h * 0.04;
      if (!this.still || dist(l, this.still.l) > near || dist(r, this.still.r) > near) {
        this.still = { l, r, since: now };
      }
      this.progress = clamp((now - this.still.since) / SETUP_MS);
      if (this.progress < 1 || dist(l, r) < this.game.w * 0.25) return false;
      this.moving = true;
      this.progress = 0;
      this.game.log('екі қол шымшыды', 'аспапты жылжыту');
    }
    if (dist(l, r) > this.game.w * 0.2) {
      const [head, bridge] = this.flipped ? [r, l] : [l, r];
      this.a = { ...head };
      this.b = { ...bridge };
      this.#layout();
    }
    return true;
  }

  sweep(who, p0, p1, dt, now) {
    const speed = dist(p0, p1) / (dt / 1000);
    const velocity = speedToVelocity(speed / this.game.h, this.game.sensitivity);
    if (velocity === null) return;
    const hits = [];
    for (const s of this.strings) {
      const hit = crossing(p0, p1, s.a, s.b);
      if (!hit || hit.t < NECK_END || hit.t > 1.1) continue;
      const key = `${who}/${s.i}`;
      if (now - (this.last.get(key) ?? -1e9) < 70) continue;
      this.last.set(key, now);
      hits.push({ i: s.i, t: hit.t, at: hit.s });
    }
    if (!hits.length) return;
    hits.sort((x, y) => x.at - y.at);
    const down = hits.length > 1 ? hits[0].i < hits.at(-1).i : null;
    this.strum(hits.map(({ i, t, at }) => ({ i, t, delay: Math.min(at * dt, 60) / 1000 })), velocity, speed, down);
  }

  strum(hits, velocity, speed = 0, down = null) {
    const played = [];
    for (const { i, t, delay } of hits) {
      const s = this.strings[i];
      const midi = this.noteOf(i);
      if (midi === null) continue;
      s.sounding = midi;
      this.game.sound.play(s.id, this.timbre, midi, velocity, delay);
      this.game.effects.pluck(s, velocity, t);
      played.push(midi);
    }
    if (!played.length) return;
    const arrow = down === null ? '' : down ? '↓ ' : '↑ ';
    this.game.log(`${arrow}шерту ${Math.round(speed)} px/с`, this.describe(played), true);
  }

  strumAll(down = true, velocity = 0.7) {
    const order = this.strings.map((s) => s.i);
    if (!down) order.reverse();
    this.strum(order.map((i, k) => ({ i, t: 0.8, delay: k * 0.014 })), velocity, 0, down);
  }

  /** Перне өзгерсе, діріл тұрған ішектің дыбысы сырғиды. */
  retune(slide) {
    for (const s of this.strings) {
      const midi = this.noteOf(s.i);
      if (s.sounding == null || midi === s.sounding) continue;
      if (slide && midi !== null) {
        this.game.sound.bend(s.id, midi);
        s.sounding = midi;
      } else {
        this.game.sound.stop(s.id, undefined, 0.06);
        s.sounding = null;
      }
    }
  }

  // --- Тінтуір мен сенсорлы экран ---
  pointerDown(p) {
    if (this.onNeck(p)) {
      p.neck = true;
      this.press(this.local(p).t, false);
      return;
    }
    const { t, d } = this.local(p);
    const row = d / this.gap + (this.strings.length - 1) / 2;
    const i = Math.round(row);
    if (t > NECK_END && t < 1.1 && this.strings[i] && Math.abs(row - i) < 0.5) {
      this.last.set(`${p.id}/${i}`, performance.now());
      this.strum([{ i, t, delay: 0 }], 0.65);
    }
  }

  pointerMove(p, dt, now) {
    if (p.neck) {
      if (this.onNeck(p)) this.press(this.local(p).t, false);
    } else if (!this.onNeck(p)) {
      this.sweep(p.id, p.prev, p, dt, now);
    }
  }

  pointerUp(p) {
    // Тінтуір біреу ғана: перне басулы қалады, сонда шертуге болады.
    if (p.neck && p.type !== 'mouse') this.release();
    p.neck = false;
  }

  key(code) {
    if (code === 'Space' || code === 'ArrowDown') this.strumAll(true);
    else if (code === 'ArrowUp') this.strumAll(false);
    else if (/^Digit\d$/.test(code)) this.choose(Number(code.at(-1)));
  }
}

export class Dombra extends Instrument {
  constructor(game) {
    super(game, 'dombra', DOMBRA_TUNING, 0.034);
    this.frets = FRETS_EASY;
    this.fret = 0;
    this.both = false;
  }

  setEasy(easy) {
    this.frets = easy ? FRETS_EASY : FRETS_ALL;
    this.fret = 0;
  }

  // Сұқ саусақ соль ішегін басады, шымшыса – екі ішекті де.
  press(t, both) {
    const fret = fretAt(t, this.frets, this.fret);
    if (fret === this.fret && both === this.both) return;
    const slide = fret > 0 && this.fret > 0;
    this.fret = fret;
    this.both = both;
    this.retune(slide);
    this.game.log(`перне ${fret}`, this.label);
  }

  release() {
    if (!this.fret) return;
    this.fret = 0;
    this.both = false;
    this.retune(false);
  }

  choose(n) {
    if (n < this.frets.length) {
      const slide = n > 0 && this.fret > 0;
      this.fret = this.frets[n];
      this.both = false;
      this.retune(slide);
    }
  }

  /** Басылған ішектің дірілі перне тұсынан басталады. */
  pressedAt(i) { return i === 1 || this.both ? fretPos(this.fret) : 0; }

  noteOf(i) { return this.tuning[i] + (i === 1 || this.both ? this.fret : 0); }

  get label() {
    const m = this.noteOf(1);
    return `${solfege(m)} ${noteName(m)}`;
  }

  describe(notes) { return notes.map(noteName).join(' '); }

  get allNotes() { return this.tuning.flatMap((m) => FRETS_ALL.map((f) => m + f)); }
}

export class Guitar extends Instrument {
  constructor(game) {
    super(game, 'guitar', GUITAR_TUNING, 0.021);
    this.setChords('easy');
  }

  setChords(name) {
    this.chords = CHORD_SETS[name];
    this.chord = this.chords[0];
    this.notes = chordNotes(this.chord);
  }

  #set(name) {
    if (!name || name === this.chord) return;
    this.chord = name;
    this.notes = chordNotes(name);
    this.retune(false);
    this.game.log('мойындағы қол', `аккорд ${name}`);
  }

  press(t) {
    const n = this.chords.length;
    const pos = clamp(t / NECK_END, 0, 0.999) * n;
    const cur = this.chords.indexOf(this.chord);
    // Шекарада аккорд ары-бері секірмейді.
    if (pos > cur - 0.12 && pos < cur + 1.12) return;
    this.#set(this.chords[Math.floor(pos)]);
  }

  release() {} // қол кетсе де, соңғы аккорд сақталады

  choose(n) { this.#set(this.chords[n - 1]); }

  noteOf(i) { return this.notes[i]; }

  get label() { return this.chord; }

  describe() { return `аккорд ${this.chord}`; }

  get allNotes() { return [...new Set(this.chords.flatMap(chordNotes))].filter((m) => m !== null); }
}
