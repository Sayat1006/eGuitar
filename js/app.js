import { AirMode } from './air.js';
import { Sound } from './audio.js';
import { Effects } from './effects.js';
import { HandMemory } from './hands.js';
import { Dombra, Guitar } from './instrument.js';
import { AIR_NOTES } from './music.js';
import { calm } from './motion.js';
import { Renderer } from './render.js';
import { Stage3D } from './scene.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const video = $('video');
const stage = $('stage');

const ABOUT = {
  air: 'Ішекті екі қолмен ауаға тартасыз. Ұзын ішек төмен, қысқа ішек жоғары дыбыс береді.',
  dombra: 'Бір қолыңыз перне басады, екінші қолыңыз ауада шертеді.',
  guitar: 'Бір қолыңыз аккорд таңдайды, екінші қолыңыз ішектерді сыпыра тартады.',
};
const HINTS = {
  air: {
    cam: 'Екі қолмен шымшып, созыңыз да жіберіңіз. Ішекті саусақпен кесіп өтіңіз.',
    mouse: 'Басып тұрып созыңыз, сосын ішекті меңзермен кесіп өтіңіз.',
    touch: 'Екі саусақпен ішек тартыңыз, сосын бір саусақпен кесіп өтіңіз.',
  },
  dombra: {
    cam: 'Сұқ саусақпен перне басыңыз, екінші қолмен шертіңіз. Жылжыту үшін екі қолмен шымшып, сәл күтіңіз.',
    mouse: 'Мойнынан перне таңдап, корпус тұсында ішектерді кесіп өтіңіз. Немесе 0–7 және бос орын пернесі.',
    touch: 'Бір саусақпен перне басып тұрып, екіншісімен шертіңіз.',
  },
  guitar: {
    cam: 'Бір қолды аккордқа апарып, екінші қолмен сыпыра тартыңыз. Жылжыту үшін екі қолмен шымшып, сәл күтіңіз.',
    mouse: 'Мойнынан аккорд таңдап, корпус тұсында ішектерді кесіп өтіңіз. Немесе 1–6 және бос орын пернесі.',
    touch: 'Мойнынан аккорд таңдап, корпус тұсында ішектерді сыпыра тартыңыз.',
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
game.mode = game.dombra;
const stage3d = new Stage3D($('scene'), game);
const renderer = new Renderer(stage, game, stage3d);
let starting = true;
let mouse = null;
game.effects.onPluck = (s, velocity) => {
  stage3d.kick(velocity);
  if (game.mode !== game.air) showNote(velocity);
};
window.eguitar = Object.assign(game, { stage3d }); // тексеруге ыңғайлы

let tracker = null;
let connections = [];
const pointers = new Map();

// --- Үлкен нота: шертілгенде қалыңдап, дыбыспен бірге жіңішкереді ---
const note = $('note').firstElementChild;
function showNote(velocity) {
  const { mode } = game;
  note.textContent = mode === game.guitar ? mode.label : mode.label.split(' ')[0];
  note.getAnimations().forEach((a) => a.cancel());
  note.animate([
    { fontWeight: 300 + 600 * velocity, transform: calm.matches ? 'none' : `scale(${1 + 0.14 * velocity})` },
    { fontWeight: 250, transform: 'none' },
  ], { duration: 900, easing: 'cubic-bezier(.15,.8,.3,1)' });
}

// --- Бақылау деректері ---
const lines = [];
function log(left, right) {
  lines.push(`${left} → ${right}`);
  if (lines.length > 8) lines.shift();
}
let frames = 0;
let cost = 0;
let fps = 0;
let hudAt = 0;
function hud(now) {
  if (now - hudAt > 500) {
    fps = Math.round((frames * 1000) / (now - hudAt));
    frames = 0;
    hudAt = now;
  }
  if ($('data').hidden) return;
  const seen = game.memory.hands.filter((h) => h.visible).length;
  const head = tracker ? `${fps} кадр/с, ${Math.round(cost)} мс, қол ${seen}, нүкте ${seen * 21}` : 'Камера өшірулі';
  const text = [head, ...lines].join('\n');
  if ($('data').textContent !== text) $('data').textContent = text;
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
  stage3d.resize();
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
    if (!starting) game.mode.hands(hands, seen.time);
  }
  for (const p of pointers.values()) {
    if (!starting && (p.x !== p.prev.x || p.y !== p.prev.y)) game.mode.pointerMove(p, now - p.time, now);
    p.prev = { x: p.x, y: p.y };
    p.time = now;
  }
  game.effects.step(now, dt);
  const camera = body.classList.contains('camera');
  stage3d.update(now, dt, { starting, camera, pointer: mouse });
  renderer.draw(now, dt, { connections, starting, camera, active: nav[body.dataset.mode] });
  hud(now);
}

// --- Режимдер мен баптаулар ---
const nav = Object.fromEntries([...document.querySelectorAll('[data-pick]')].map((b) => [b.dataset.pick, b]));
function setMode(name) {
  const same = body.dataset.mode === name && game.mode === game[name];
  game.sound.stopAll();
  game.mode = game[name];
  body.dataset.mode = name;
  for (const [key, b] of Object.entries(nav)) b.setAttribute('aria-pressed', key === name);
  if (!same) {
    game.effects.shake('nav', 0.9, 0.3);
    game.effects.shake('hero', 0.8, 0.4);
  }
  note.textContent = '';
  swapText($('about'), ABOUT[name]);
  if (!starting) hint();
  prepare();
}
function swapText(el, text) {
  if (el.textContent === text) return;
  el.textContent = text;
  if (!calm.matches) {
    el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}
function prepare() {
  if (!game.sound.ctx) return;
  if (game.mode === game.air) game.sound.prepare('air', AIR_NOTES);
  else game.sound.prepare(game.mode.timbre, game.mode.allNotes);
}
let hintTimer;
function hint() {
  const el = $('hint');
  el.textContent = HINTS[body.dataset.mode][tracker ? 'cam' : matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'];
  el.classList.remove('gone');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => el.classList.add('gone'), 9000);
}
for (const [name, b] of Object.entries(nav)) {
  b.onclick = () => {
    clearInterval(tour);
    setMode(name);
    if (!starting) stage.focus();
  };
}
// Таңдағанша бастапқы экран аспаптарды өзі көрсетіп тұрады.
const tour = setInterval(() => {
  if (!starting || document.hidden || calm.matches) return;
  const names = Object.keys(nav);
  setMode(names[(names.indexOf(body.dataset.mode) + 1) % names.length]);
}, 5200);

function sheet(open) {
  $('sheet').classList.toggle('open', open);
  $('tune').setAttribute('aria-expanded', open);
  $('tune').textContent = open ? 'Жабу' : 'Баптау';
  $('settings').inert = !open;
}
$('tune').onclick = () => sheet(!$('sheet').classList.contains('open'));
$('clear').onclick = () => { game.mode.clear(); sheet(false); stage.focus(); };
$('help').onclick = () => { hint(); sheet(false); stage.focus(); };
$('flip').onchange = () => { game.dombra.flip(); game.guitar.flip(); };
$('frets').onchange = (e) => game.dombra.setEasy(e.target.value === 'easy');
$('chords').onchange = (e) => { game.guitar.setChords(e.target.value); prepare(); };
$('sens').oninput = (e) => { game.sensitivity = Number(e.target.value); };
$('showdata').onchange = (e) => { $('data').hidden = !e.target.checked; };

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
  if (starting) return;
  sheet(false);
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
addEventListener('pointermove', (e) => { mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') sheet(false);
  if (e.repeat || starting || e.target.closest('button, select, input')) return;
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
  clearInterval(tour);
  // Үлкен сөздер жоғарыдағы қатарға ұшып барады (FLIP).
  const before = Object.values(nav).map((b) => b.getBoundingClientRect());
  starting = false;
  body.dataset.phase = 'play';
  body.classList.toggle('camera', Boolean(tracker));
  $('start').inert = true;
  $('ui').hidden = false;
  if (!calm.matches) {
    Object.values(nav).forEach((b, i) => {
      const to = b.getBoundingClientRect();
      const from = before[i];
      b.animate([
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.height / to.height})` },
        { transform: 'none' },
      ], { duration: 950, delay: i * 60, fill: 'backwards', easing: 'cubic-bezier(.3,.9,.2,1)' });
    });
  }
  stage.focus();
  hint();
  prepare();
}

$('go').onclick = async () => {
  const status = $('status');
  for (const b of [$('go'), $('nocam')]) b.disabled = true;
  status.textContent = 'Жүктелуде. Алғашқы рет шамамен 20 МБ.';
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
setMode('dombra');
requestAnimationFrame(tick);
