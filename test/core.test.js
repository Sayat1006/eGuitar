import assert from 'node:assert/strict';
import test from 'node:test';
import { AirMode } from '../js/air.js';
import { crossing } from '../js/geometry.js';
import { HandMemory } from '../js/hands.js';
import { Dombra, Guitar } from '../js/instrument.js';
import { AIR_NOTES, CHORDS, airNoteIndex, chordNotes, fretAt, fretPos, FRETS_ALL, midiToFreq, noteName } from '../js/music.js';
import { pluck, TIMBRES } from '../js/synth.js';

const makeGame = () => {
  const g = {
    w: 1280, h: 720, sensitivity: 1, played: [], bends: [],
    effects: { pluck() {}, shake() {} }, log() {},
  };
  g.sound = {
    play: (key, timbre, midi, velocity, delay) => g.played.push({ key, midi, velocity, delay }),
    bend: (key, midi) => g.bends.push({ key, midi }), stop() {}, stopAll() {},
  };
  return g;
};

// Қарапайым қол: алақан белгілі орында, сұқ саусақ пен бас бармақ – берілген нүктелерде.
const hand = (tip, pinch, palm = { x: tip.x, y: tip.y + 200 }) => {
  const pts = Array.from({ length: 21 }, (_, i) => ({ x: palm.x + (i % 4) * 12, y: palm.y - (i % 5) * 8 }));
  pts[0] = { x: palm.x, y: palm.y + 60 };
  pts[9] = { x: palm.x, y: palm.y - 60 };
  pts[8] = { ...tip };
  pts[4] = pinch ? { x: tip.x + 5, y: tip.y + 5 } : { x: tip.x + 80, y: tip.y + 60 };
  return pts;
};
const player = (mode) => {
  const mem = new HandMemory();
  let t = 0;
  return (...raw) => { t += 33; mode.hands(mem.update(raw, t, 720), t); };
};

/** Автокорреляция: нақты жиілікті өлшейді. */
function measure(sig, sr, guess) {
  const from = Math.floor(sr * 0.15);
  const n = Math.floor(sr * 0.25);
  // Дәлдік үшін бірнеше период арақашықтығын аламыз.
  const k = Math.max(1, Math.floor((guess * 0.05)));
  const corr = (lag) => { let c = 0; for (let i = 0; i < n; i++) c += sig[from + i] * sig[from + i + lag]; return c; };
  let best = 0;
  let bestC = -Infinity;
  const mid = (k * sr) / guess;
  for (let lag = Math.floor(mid * 0.988); lag <= mid * 1.012; lag++) {
    const c = corr(lag);
    if (c > bestC) { bestC = c; best = lag; }
  }
  const [a, b, c] = [corr(best - 1), bestC, corr(best + 1)];
  return (k * sr) / (best + (a - c) / (2 * (a - 2 * b + c)));
}

test('барлық аспап пен нота дәл күйде (±6 цент)', () => {
  for (const [name, notes] of [['air', AIR_NOTES], ['dombra', [50, 55, 60, 67]], ['guitar', [40, 45, 52, 59, 64, 67]]]) {
    for (const m of notes) {
      for (const sr of [44100, 48000]) {
        const f = midiToFreq(m);
        const cents = 1200 * Math.log2(measure(pluck(f, sr, TIMBRES[name], 0.8), sr, f) / f);
        assert.ok(Math.abs(cents) < 6, `${name} ${noteName(m)} @${sr}: ${cents.toFixed(1)} цент`);
      }
    }
  }
});

test('дыбыс шектен аспайды және сөнеді', () => {
  for (const [name, timbre] of Object.entries(TIMBRES)) {
    const s = pluck(196, 48000, timbre, 0.9);
    const rms = (a, b) => Math.sqrt(s.slice(a, b).reduce((q, v) => q + v * v, 0) / (b - a));
    assert.ok(s.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.0001));
    assert.ok(rms(70000, 80000) < rms(1000, 11000) * 0.6, name);
    assert.ok(rms(24000, 34000) > 0.005, name);
  }
});

test('24 нота: ұзын ішек төмен, қысқа ішек жоғары', () => {
  assert.equal(new Set(AIR_NOTES).size, 24);
  assert.equal(noteName(AIR_NOTES[0]), 'C2');
  assert.equal(noteName(AIR_NOTES[23]), 'G6');
  assert.equal(airNoteIndex(0.9), 0);
  assert.equal(airNoteIndex(0.05), 23);
});

test('90 px секірген саусақ та ішекті қияды', () => {
  const hit = crossing({ x: 50, y: -45 }, { x: 50, y: 45 }, { x: 0, y: 0 }, { x: 200, y: 0 });
  assert.equal(hit.s, 0.5);
  assert.equal(hit.t, 0.25);
  assert.equal(crossing({ x: 50, y: 5 }, { x: 50, y: 45 }, { x: 0, y: 0 }, { x: 200, y: 0 }), null);
});

test('ауадағы ішек: шымшу, созу, жіберу, шерту', () => {
  const g = makeGame();
  const air = new AirMode(g);
  const step = player(air);
  step(hand({ x: 500, y: 300 }, true), hand({ x: 700, y: 300 }, true));
  assert.equal(air.strings.length, 1);
  for (let k = 1; k <= 12; k++) step(hand({ x: 500 - k * 15, y: 300 }, true), hand({ x: 700 + k * 15, y: 300 }, true));
  for (let k = 0; k < 12; k++) step(hand({ x: 320, y: 420 }, false), hand({ x: 880, y: 420 }, false));
  assert.equal(air.strings.length, 1, 'жіберген соң ішек ілулі тұрады');
  g.played.length = 0;
  step(hand({ x: 600, y: 340 }, false), hand({ x: 1100, y: 420 }, false));
  step(hand({ x: 600, y: 250 }, false), hand({ x: 1100, y: 420 }, false));
  assert.equal(g.played.length, 1);
  assert.equal(g.played[0].midi, air.strings[0].midi);
  assert.ok(g.played[0].velocity > 0.5, 'жылдам шерту – қатты дыбыс');
  // Баяу өту дыбыс шығармайды
  g.played.length = 0;
  for (let k = 0; k < 20; k++) step(hand({ x: 600, y: 250 + k * 4 }, false), hand({ x: 1100, y: 420 }, false));
  assert.equal(g.played.length, 0);
});

test('домбыра: перне басу, шерту реті, сырғыту', () => {
  const g = makeGame();
  const d = new Dombra(g);
  assert.equal(fretAt(-0.1, FRETS_ALL), 0);
  for (const n of FRETS_ALL.slice(1)) assert.equal(fretAt((fretPos(n - 1) + fretPos(n)) / 2, FRETS_ALL), n);

  const at = (t, off) => ({ x: d.a.x + d.u.x * d.len * t + d.v.x * off, y: d.a.y + d.u.y * d.len * t + d.v.y * off });
  const t5 = (fretPos(4) + fretPos(5)) / 2;
  const step = player(d);
  step(hand(at(t5, 0), false), hand(at(0.8, -60), false));
  step(hand(at(t5, 0), false), hand(at(0.8, 60), false));
  assert.deepEqual(g.played.map((p) => p.midi), [50, 60], 'ре бос, соль 5-пернеде → до');
  assert.ok(g.played[0].delay < g.played[1].delay, 'үстіңгі ішек бірінші');
  d.press((fretPos(6) + fretPos(7)) / 2, false);
  assert.deepEqual(g.bends, [{ key: 'dombra1', midi: 62 }]);
});

test('аспап екі қол қозғалмай шымшығанда ғана жылжиды', () => {
  const g = makeGame();
  const d = new Dombra(g);
  const step = player(d);
  const old = { ...d.a };
  for (let k = 0; k < 8; k++) step(hand({ x: 200, y: 200 }, true), hand({ x: 1000, y: 250 }, true));
  assert.deepEqual(d.a, old);
  for (let k = 0; k < 10; k++) step(hand({ x: 200, y: 200 }, true), hand({ x: 1000, y: 250 }, true));
  assert.ok(Math.abs(d.a.x - 202.5) < 1 && Math.abs(d.b.x - 1002.5) < 1);
});

test('гитара: аккордтар дұрыс, соғу бағыты сақталады', () => {
  const pitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  for (const name of Object.keys(CHORDS)) {
    const root = pitch[name[0]];
    const triad = [root, root + (name.endsWith('m') ? 3 : 4), root + 7].map((n) => n % 12).sort((a, b) => a - b);
    const got = [...new Set(chordNotes(name).filter((n) => n !== null).map((n) => n % 12))].sort((a, b) => a - b);
    assert.deepEqual(got, triad, name);
    assert.equal(chordNotes(name).find((n) => n !== null) % 12, root, `${name} басы`);
  }
  const g = makeGame();
  const gt = new Guitar(g);
  gt.sweep('x', { x: 950, y: 300 }, { x: 900, y: 700 }, 33, 1000);
  assert.deepEqual(g.played.map((p) => p.midi), [45, 52, 57, 60, 64], 'Am төмен қарай');
  g.played.length = 0;
  gt.sweep('x', { x: 900, y: 700 }, { x: 950, y: 300 }, 33, 2000);
  assert.deepEqual(g.played.map((p) => p.midi), [64, 60, 57, 52, 45], 'Am жоғары қарай');
  gt.press(0.5);
  assert.equal(gt.chord, 'G');
});

test('солақай режимде де жуан ішек жоғарыда', () => {
  for (const flip of [false, true]) {
    const d = new Dombra(makeGame());
    if (flip) d.flip();
    assert.ok(d.strings[0].a.y < d.strings[1].a.y);
  }
});
