import { AirMode } from './air.js';
import { Sound } from './audio.js';
import { Effects } from './effects.js';
import { HandMemory } from './hands.js';
import { Dombra, Guitar } from './instrument.js';
import { AIR_NOTES } from './music.js';
import { Renderer } from './render.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const stage = $('stage');

const HINTS = {
  air: {
    cam: 'Екі қолмен шымшып, созыңыз – ішек пайда болады. Жіберіңіз де, саусақпен шертіңіз. Ұштарын біріктірсеңіз, ішек жойылады.',
    mouse: 'Басып тұрып созыңыз – ішек пайда болады. Содан кейін меңзермен кесіп өтіңіз. Телефонда ішекті екі саусақпен тартыңыз.',
  },
  dombra: {
    cam: 'Бір қолдың сұқ саусағы перне басады (шымшысаңыз – екі ішекті де), екінші қолдың сұқ саусағы корпус тұсында шертеді. Аспапты жылжыту: екі қолмен шымшып, сәл күтіңіз.',
    mouse: 'Мойнынан перне таңдаңыз, корпус тұсында ішектерді кесіп өтіңіз. Пернетақта: 0–7 – перне, бос орын – шерту.',
  },
  guitar: {
    cam: 'Бір қолды мойындағы аккордқа апарыңыз, екінші қолдың сұқ саусағымен ішектерді сыпыра тартыңыз. Аспапты жылжыту: екі қолмен шымшып, сәл күтіңіз.',
    mouse: 'Мойнынан аккорд таңдаңыз, корпус тұсында ішектерді кесіп өтіңіз. Пернетақта: 1–6 – аккорд, бос орын / ↑ – шерту.',
  },
};

const game = {
  w: innerWidth, h: innerHeight, dpr: 1, sensitivity: 1,
  sound: new Sound(), effects: new Effects(), memory: new HandMemory(),
  log,
};
game.air = new AirMode(game);
game.dombra = new Dombra(game);
game.guitar = new Guitar(game);
for (const m of [game.air, game.dombra, game.guitar]) {
  for (const s of m.strings) s.count = m.strings.length;
}
game.mode = game.air;
const renderer = new Renderer(stage, game);
window.eguitar = game; // тексеруге ыңғайлы

let tracker = null;
let connections = [];
const pointers = new Map();

// --- «live tracking» терезесі ---
const lines = [];
let logDirty = true;
function log(left, right, strong = false) {
  lines.push({ left, right, strong });
  if (lines.length > 10) lines.shift();
  logDirty = true;
}
let frames = 0;
let cost = 0;
let hudAt = 0;
function hud(now) {
  if (logDirty) {
    logDirty = false;
    $('log').replaceChildren(...lines.map(({ left, right, strong }) => {
      const row = document.createElement('div');
      if (strong) row.className = 'strong';
      const l = document.createElement('span');
      const r = document.createElement('span');
      l.textContent = `> ${left}`;
      r.textContent = `→ ${right}`;
      row.append(l, r);
      return row;
    }));
  }
  if (now - hudAt < 500) return;
  const fps = Math.round((frames * 1000) / (now - hudAt));
  $('fps').textContent = tracker ? `${fps} к/с · ${Math.round(cost)} мс` : 'камерасыз';
  const seen = game.memory.hands.filter((h) => h.visible).length;
  $('stats').textContent = `қол ${seen}   нүкте ${seen * 21}   ішек ${game.mode.strings.length}`;
  frames = 0;
  hudAt = now;
}

// --- Экран ---
function resize() {
  const kx = innerWidth / game.w;
  const ky = innerHeight / game.h;
  game.w = innerWidth;
  game.h = innerHeight;
  game.dpr = Math.min(devicePixelRatio || 1, 2);
  stage.width = Math.round(game.w * game.dpr);
  stage.height = Math.round(game.h * game.dpr);
  for (const m of [game.air, game.dombra, game.guitar]) m.resize(kx, ky);
}

/** Камера нүктесі (0…1) → экран пикселі: айна бейнесі, object-fit: cover. */
function toScreen(p) {
  const k = Math.max(game.w / video.videoWidth, game.h / video.videoHeight);
  const vw = video.videoWidth * k;
  const vh = video.videoHeight * k;
  return { x: (game.w - vw) / 2 + (1 - p.x) * vw, y: (game.h - vh) / 2 + p.y * vh };
}

let lastTick = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(now - lastTick, 100);
  lastTick = now;

  const seen = tracker?.read();
  if (seen) {
    frames++;
    cost += (seen.cost - cost) * 0.1;
    const hands = game.memory.update(seen.landmarks.map((l) => l.map(toScreen)), seen.time, game.h, log);
    game.mode.hands(hands, seen.time);
  }
  for (const p of pointers.values()) {
    if (p.x !== p.prev.x || p.y !== p.prev.y) game.mode.pointerMove(p, now - p.time, now);
    p.prev = { x: p.x, y: p.y };
    p.time = now;
  }
  game.effects.step(now, dt);
  renderer.draw(now, connections);
  hud(now);
}

// --- Режимдер мен баптаулар ---
function setMode(name) {
  game.sound.stopAll();
  game.mode = game[name];
  document.body.dataset.mode = name;
  for (const b of document.querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', b.dataset.pick === name);
  hint();
  prepare();
}
function prepare() {
  if (!game.sound.ctx) return;
  if (game.mode === game.air) game.sound.prepare('air', AIR_NOTES);
  else game.sound.prepare(game.mode.timbre, game.mode.allNotes);
}
let hintTimer;
function hint() {
  const el = $('hint');
  el.textContent = HINTS[document.body.dataset.mode][tracker ? 'cam' : 'mouse'];
  el.classList.remove('gone');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => el.classList.add('gone'), 14000);
}
for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => { setMode(b.dataset.pick); stage.focus(); };
$('clear').onclick = () => { game.mode.clear(); stage.focus(); };
$('flip').onclick = () => { game.mode.flip(); stage.focus(); };
$('help').onclick = hint;
$('frets').onchange = (e) => { game.dombra.setEasy(e.target.value === 'easy'); stage.focus(); };
$('chords').onchange = (e) => { game.guitar.setChords(e.target.value); prepare(); stage.focus(); };
$('sens').oninput = (e) => { game.sensitivity = Number(e.target.value); };

// --- Тінтуір, саусақ, пернетақта ---
const track = (e) => {
  let p = pointers.get(e.pointerId);
  if (!p) {
    p = { id: `p${e.pointerId}`, type: e.pointerType, x: e.clientX, y: e.clientY, prev: { x: e.clientX, y: e.clientY }, time: performance.now() };
    pointers.set(e.pointerId, p);
  }
  p.x = e.clientX;
  p.y = e.clientY;
  return p;
};
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  const p = track(e);
  game.mode.pointerDown(p, [...pointers.values()]);
});
stage.addEventListener('pointermove', track);
const up = (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  game.mode.pointerUp(p);
  if (e.pointerType !== 'mouse' || e.type === 'pointercancel') pointers.delete(e.pointerId);
};
stage.addEventListener('pointerup', up);
stage.addEventListener('pointercancel', up);
stage.addEventListener('pointerleave', (e) => pointers.delete(e.pointerId));
addEventListener('keydown', (e) => {
  if (e.repeat || !$('start').hidden || e.target.closest('button, select, input')) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  game.mode.key(e.code);
});

// --- Бастау ---
const CAMERA_ERRORS = {
  NotAllowedError: 'Камераға рұқсат берілмеді. Браузердің мекенжай жолындағы камера белгісін басып, рұқсат беріңіз.',
  NotFoundError: 'Камера табылмады. Камераны қосып көріңіз немесе камерасыз ойнаңыз.',
  NotReadableError: 'Камераны басқа бағдарлама қолданып тұр. Оны жауып, қайта көріңіз.',
  InsecureContextError: 'Камера тек HTTPS мекенжайында жұмыс істейді.',
};

function begin() {
  $('start').hidden = true;
  $('ui').hidden = false;
  stage.focus();
  hint();
  prepare();
}

$('go').onclick = async () => {
  const status = $('status');
  for (const b of [$('go'), $('nocam')]) b.disabled = true;
  status.textContent = 'Камера мен қол моделі жүктелуде… (алғаш рет шамамен 20 МБ)';
  try {
    const audio = game.sound.start();
    const module = import('./tracker.js');
    module.catch(() => {});
    const { Tracker, CONNECTIONS } = await module;
    const t = new Tracker(video);
    await t.openCamera();
    await Promise.all([t.loadModel(), audio]);
    tracker = t;
    connections = CONNECTIONS;
    begin();
  } catch (err) {
    console.error(err);
    video.srcObject?.getTracks().forEach((tr) => tr.stop());
    status.textContent = CAMERA_ERRORS[err.name] ?? 'Жүктеу сәтсіз аяқталды. Интернетті тексеріп, қайта көріңіз.';
  } finally {
    for (const b of [$('go'), $('nocam')]) b.disabled = false;
  }
};
$('nocam').onclick = async () => {
  await game.sound.start();
  begin();
};

// iOS қосымша ауысқанда дыбысты тоқтатып қояды.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && game.sound.ctx) {
    game.sound.start().catch(() => {});
    if (tracker) video.play().catch(() => {});
  }
});
addEventListener('resize', resize);
resize();
setMode('air');
requestAnimationFrame(tick);
