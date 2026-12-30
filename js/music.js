// Ноталар, гаммалар, күйлер және аккордтар.

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const SOLFEGE = ['до', 'до♯', 'ре', 'ми♭', 'ми', 'фа', 'фа♯', 'соль', 'ля♭', 'ля', 'си♭', 'си'];

export const midiToFreq = (m) => 440 * 2 ** ((m - 69) / 12);
export const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const solfege = (m) => SOLFEGE[((m % 12) + 12) % 12];

// «Ауадағы ішек»: C, D, E♭, G, A♭ гаммасынан 24 нота (C2 … G6).
export const AIR_NOTES = Array.from({ length: 24 }, (_, i) =>
  36 + 12 * Math.floor(i / 5) + [0, 2, 3, 7, 8][i % 5]);

const AIR_SHORT = 0.12; // ең қысқа ішек – ең жоғары нота
const AIR_LONG = 0.75; // ең ұзын ішек – ең төмен нота

/** Ішек ұзындығы (экран еніне қатынасы) → нота нөмірі. prev берілсе, шекарада дірілдемейді. */
export function airNoteIndex(rel, prev = null) {
  const last = AIR_NOTES.length - 1;
  const exact = ((AIR_LONG - rel) / (AIR_LONG - AIR_SHORT)) * last;
  if (prev !== null && Math.abs(exact - prev) < 0.7) return prev;
  return Math.max(0, Math.min(last, Math.round(exact)));
}

// Домбыра: үстіңгі ішек – ре (D3), астыңғы ішек – соль (G3).
export const DOMBRA_TUNING = [50, 55];
export const FRETS_ALL = Array.from({ length: 13 }, (_, i) => i);
export const FRETS_EASY = [0, 2, 3, 5, 7, 9, 10, 12];

/** n-перненің мойындағы орны: 0 – бас жағы, 1 – тиек. */
export const fretPos = (n) => 1 - 2 ** (-n / 12);

/** Саусақтың мойындағы орны → перне. */
export function fretAt(t, frets, prev = null) {
  if (t <= 0.012) return 0;
  const centre = (n) => (fretPos(n - 1) + fretPos(n)) / 2;
  let best = 0;
  let bestD = Infinity;
  for (const n of frets) {
    if (n === 0) continue;
    // Алдыңғы перне сәл «жабысқақ»: қол дірілдегенде нота секірмейді.
    const d = Math.abs(t - centre(n)) - (n === prev ? 0.006 : 0);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export const GUITAR_TUNING = [40, 45, 50, 55, 59, 64];

// Әр ішектің пернесі, жуаннан жіңішкеге; null – ішек тартылмайды.
const x = null;
export const CHORDS = {
  C: [x, 3, 2, 0, 1, 0],
  D: [x, x, 0, 2, 3, 2],
  Dm: [x, x, 0, 2, 3, 1],
  E: [0, 2, 2, 1, 0, 0],
  Em: [0, 2, 2, 0, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  G: [3, 2, 0, 0, 0, 3],
  A: [x, 0, 2, 2, 2, 0],
  Am: [x, 0, 2, 2, 1, 0],
  Bm: [x, 2, 4, 4, 3, 2],
};

export const CHORD_SETS = {
  easy: ['Am', 'F', 'C', 'G'],
  am: ['Am', 'Dm', 'E', 'C', 'G', 'F'],
  g: ['G', 'Em', 'C', 'D', 'Am', 'Bm'],
};

export const chordNotes = (name) =>
  CHORDS[name].map((f, i) => (f === null ? null : GUITAR_TUNING[i] + f));
