import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color,
  DirectionalLight, DoubleSide, FrontSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NeutralToneMapping, PMREMGenerator, PerspectiveCamera, PlaneGeometry, RingGeometry, Scene,
  ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
} from '../vendor/three/three.min.js';
import { mix, smooth, Spring, calm } from './motion.js';
import { fretPos } from './music.js';
import { LOOK, PARTS } from './shape.js';

const LINES = 24; // 24 нота = 24 ішек: домбырада 12+12, гитарада 4×6 болып бірігеді

/** Бірнеше сақинадан тұратын бет: әр сақина домбыра мен гитара арасында морф жасайды. */
class Loft {
  constructor(part, shellMaterial, topMaterial) {
    this.part = part;
    const { rings, side } = part;
    const make = (cols, material) => {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(rings * (cols + 1) * 3), 3));
      const uv = new Float32Array(rings * (cols + 1) * 2);
      const index = [];
      for (let i = 0; i < rings; i++) {
        for (let j = 0; j <= cols; j++) {
          const n = i * (cols + 1) + j;
          uv[n * 2] = i / (rings - 1);
          uv[n * 2 + 1] = j / cols;
          if (i < rings - 1 && j < cols) index.push(n, n + 1, n + cols + 1, n + 1, n + cols + 2, n + cols + 1);
        }
      }
      geo.setAttribute('uv', new BufferAttribute(uv, 2));
      geo.setIndex(index);
      const mesh = new Mesh(geo, material);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      return mesh;
    };
    this.side = side;
    this.shell = make(side, shellMaterial);
    this.top = make(12, topMaterial);
  }

  /** kindAt(x) – осы жердегі морф күйі: 0 – домбыра, 1 – гитара. */
  update(kindAt) {
    const { part, side } = this;
    const { dombra: D, guitar: G } = part;
    const shell = this.shell.geometry.attributes.position;
    const top = this.top.geometry.attributes.position;
    const pow = (v, p) => Math.sign(v) * Math.abs(v) ** p;
    for (let i = 0; i < part.rings; i++) {
      const [dx, dw] = D.line[i];
      const [gx, gw] = G.line[i];
      const k = kindAt(dx);
      const x = mix(dx, gx, k);
      const w = Math.max(0, mix(dw, gw, k));
      for (let j = 0; j <= side; j++) {
        const f = (j / side) * Math.PI;
        const y = mix(dw * pow(Math.cos(f), D.box), gw * pow(Math.cos(f), G.box), k);
        const z = -mix(D.depth(dw) * Math.sin(f) ** D.box, G.depth(gw) * Math.sin(f) ** G.box, k);
        shell.setXYZ(i * (side + 1) + j, x, y, part.top + z);
      }
      for (let j = 0; j <= 12; j++) {
        const q = 1 - (2 * j) / 12;
        top.setXYZ(i * 13 + j, x, w * q, part.top + part.dome * (1 - q * q) * Math.min(1, w * 12));
      }
    }
    for (const m of [this.shell, this.top]) {
      m.geometry.attributes.position.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }
}

function grain(contrast) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 190; i++) {
    const y = Math.random() * 256;
    g.strokeStyle = `rgba(70,30,5,${Math.random() * contrast})`;
    g.lineWidth = 0.4 + Math.random() * 1.8;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(340, y + Math.random() * 14 - 7, 680, y + Math.random() * 14 - 7, 1024, y);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Қошқар мүйіз
function ornament() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff';
  g.lineWidth = 26;
  g.lineCap = 'round';
  for (const k of [-1, 1]) {
    const y = (v) => 256 + v * k;
    g.beginPath();
    g.moveTo(470, 256);
    g.bezierCurveTo(330, y(10), 250, y(60), 262, y(140));
    g.bezierCurveTo(272, y(236), 110, y(240), 108, y(158));
    g.bezierCurveTo(107, y(100), 184, y(98), 184, y(150));
    g.stroke();
  }
  g.beginPath();
  g.moveTo(250, 256);
  g.lineTo(90, 256);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Студия жарығы: ағаш лагында жылтыр шағылысатын бірнеше жарық тақта. */
function studio(renderer) {
  const s = new Scene();
  const box = (w, h, d, x, y, z, v, side = FrontSide) => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(v, v, v), side }));
    m.position.set(x, y, z);
    s.add(m);
  };
  box(20, 20, 20, 0, 0, 0, 0.42, BackSide);
  box(9, 0.2, 5, -2, 9, 3, 9);
  box(0.2, 7, 3, -9, 1, 4, 6);
  box(0.2, 9, 1.2, 9, 0, 2, 5);
  const pm = new PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  return tex;
}

export class Stage3D {
  constructor(canvas, game) {
    this.game = game;
    this.kind = new Spring(0, 22, 7.6);
    this.solid = new Spring(0, 26, 8.6);
    this.gap = new Spring(0.034, 60, 14);
    this.play = new Spring(0, 30, 10);
    this.roll = new Spring(0, 70, 7);
    this.lift = new Spring(0, 90, 9);
    this.look = { x: new Spring(0, 30, 10), y: new Spring(0, 30, 10) };
    this.pose = Object.fromEntries(['x', 'y', 'len', 'angle'].map((k) => [k, new Spring(0, 55, 13)]));
    this.side = 1;
    this.colors = {};
    this.built = null;

    this.camera = new PerspectiveCamera(30, 1, 10, 9000);
    this.scene = new Scene();
    this.rig = new Group();
    this.rig.rotation.order = 'ZYX';
    this.solidGroup = new Group();
    this.rig.add(this.solidGroup);
    this.scene.add(this.rig);

    try {
      this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
      console.warn('WebGL қолжетімсіз, аспап жеңіл түрде салынады', err);
      return;
    }
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.#build();
  }

  #build() {
    const { scene } = this;
    scene.environment = studio(this.renderer);
    scene.environmentIntensity = 0.62;
    this.sun = new DirectionalLight('#fff3e0', 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.radius = 9;
    this.sun.shadow.bias = -0.002;
    scene.add(this.sun, this.sun.target);
    this.floor = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: '#10181c', opacity: 0.15 }));
    this.floor.receiveShadow = true;
    scene.add(this.floor);

    const fine = grain(0.09);
    const bold = grain(0.28);
    const lacquer = (map, extra) => new MeshPhysicalMaterial({
      map, roughness: 0.48, clearcoat: 0.75, clearcoatRoughness: 0.16, side: DoubleSide, ...extra,
    });
    this.mat = { top: lacquer(fine), shell: lacquer(bold), neckColor: lacquer(bold, { clearcoat: 0.2 }), head: lacquer(bold, { clearcoat: 0.2 }) };
    this.lofts = [
      new Loft(PARTS.body, this.mat.shell, this.mat.top),
      new Loft(PARTS.neck, this.mat.neckColor, this.mat.neckColor),
      new Loft(PARTS.head, this.mat.head, this.mat.head),
    ];
    for (const l of this.lofts) this.solidGroup.add(l.shell, l.top);
    this.lofts[0].top.receiveShadow = true;

    const brass = new MeshStandardMaterial({ color: '#e9dcc0', metalness: 0.75, roughness: 0.3 });
    const bone = new MeshStandardMaterial({ color: '#fbf4e4', roughness: 0.4 });
    const ebony = new MeshStandardMaterial({ color: '#23120b', roughness: 0.45 });
    const add = (geo, mat) => {
      const m = new Mesh(geo, mat);
      m.castShadow = true;
      this.solidGroup.add(m);
      return m;
    };
    const cube = new BoxGeometry(1, 1, 1);
    this.frets = Array.from({ length: 12 }, () => add(cube, brass));
    this.nut = add(cube, bone);
    this.bridge = add(cube, ebony);
    this.pegs = Array.from({ length: 6 }, () => add(new CapsuleGeometry(0.0085, 0.03, 5, 12), bone));
    this.hole = add(new CircleGeometry(1, 56), new MeshBasicMaterial({ color: '#170b06' }));
    this.rosette = add(new RingGeometry(1.16, 1.3, 64), new MeshStandardMaterial({ color: '#5a2a12', roughness: 0.6 }));
    this.horn = add(new PlaneGeometry(0.12, 0.17), new MeshStandardMaterial({ map: ornament(), color: '#6d2f10', transparent: true, roughness: 0.7 }));
    for (const m of [this.hole, this.rosette, this.horn]) m.castShadow = false;
  }

  resize() {
    const { w, h } = this.game;
    // Камера z = 0 жазықтығы экран пикселімен дәл сәйкес келетіндей тұрады.
    const D = Math.max(w, h) * 1.7;
    this.camera.fov = (2 * Math.atan(h / 2 / D) * 180) / Math.PI;
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, D);
    this.camera.near = D * 0.3;
    this.camera.far = D * 2;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.fresh = true; // өлшем өзгергенде орнына бірден тұрады
    if (!this.renderer) return;
    this.renderer.setPixelRatio(Math.min(this.game.dpr, 1.75));
    this.renderer.setSize(w, h, false);
    const m = Math.max(w, h);
    this.floor.scale.set(w * 1.6, h * 1.6, 1);
    this.floor.position.z = -m * 0.13;
    this.sun.position.set(-m * 0.35, m * 0.6, m * 0.9);
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -m * 0.75, right: m * 0.75, top: m * 0.75, bottom: -m * 0.75, near: 1, far: m * 2.6 });
    c.updateProjectionMatrix();
  }

  /** Шерту аспапты сәл тербейді. */
  kick(power) {
    this.roll.kick(0.9 * power);
    this.lift.kick(0.5 * power);
  }

  get settled() { return this.solid.x > 0.97 && this.play.x > 0.9 && Math.abs(this.kind.x - this.kind.to) < 0.03; }

  update(now, dt, { starting, camera, pointer }) {
    const { game, pose } = this;
    const { w, h, mode } = game;
    const sec = dt / 1000;
    const air = mode === game.air;
    const wide = w > h * 1.1;

    if (!air) {
      this.kind.to = mode === game.guitar ? 1 : 0;
      this.gap.to = mode.gap;
    }
    this.solid.to = air ? 0 : 1;
    this.play.to = starting ? 0 : 1;
    this.side = !starting && !air && mode.u.x < 0 ? -1 : 1;

    // Бастапқы экран: аспап тігінен, жартылай бұрылып тұрады. Ойын: ойналатын орнында.
    let to;
    if (starting) {
      const angle = wide ? 1.3 : 1.02;
      const len = wide ? Math.min(h * 0.8, w * 0.48) : Math.min(h * 0.47, w * 0.92);
      to = { x: wide ? w * 0.565 : w * 0.55, y: wide ? h * 0.45 : h * 0.3, len, angle };
    } else if (air) {
      to = { x: w / 2, y: h * 0.45, len: Math.min(w, h * 1.6) * 0.62, angle: 0.05 };
    } else {
      to = { x: (mode.a.x + mode.b.x) / 2, y: (mode.a.y + mode.b.y) / 2, len: mode.len, angle: Math.atan2(mode.u.y, mode.u.x) };
    }
    for (const k of Object.keys(to)) {
      if (k === 'angle') { // қысқа жолмен бұрылу
        while (to.angle - pose.angle.x > Math.PI) to.angle -= Math.PI * 2;
        while (to.angle - pose.angle.x < -Math.PI) to.angle += Math.PI * 2;
      }
      pose[k].to = to[k];
      if (this.fresh || (mode.moving && !starting)) pose[k].set(to[k]);
    }
    this.fresh = false;
    this.look.x.to = pointer ? pointer.x / w - 0.5 : 0;
    this.look.y.to = pointer ? pointer.y / h - 0.5 : 0;
    for (const s of [this.kind, this.solid, this.gap, this.play, this.roll, this.lift, this.look.x, this.look.y, ...Object.values(pose)]) s.step(sec);

    const p = smooth(this.play.x);
    const drift = calm.matches ? 0 : Math.sin(now / 2100);
    const turn = (this.solid.v + this.kind.v) * 0.16; // морф кезінде аспап айналып кетеді
    const { rig } = this;
    const lenMid = pose.len.x;
    rig.position.set(pose.x.x - w / 2, h / 2 - pose.y.x, this.lift.x * lenMid * 0.08);
    rig.rotation.set(
      mix(-0.5 + drift * 0.13, -0.24, p) * 1 + this.look.y.x * mix(0.7, 0.12, p) + this.roll.x * 0.35 + turn,
      mix(0.34 + drift * 0.05, 0.0, p) + this.look.x.x * mix(0.5, 0.06, p),
      -pose.angle.x,
    );
    rig.scale.setScalar(lenMid);
    // Ішектің ортасы (x = 0.5) – айналу орталығы
    rig.updateMatrix();
    const shift = new Vector3(0.5, 0, 0).applyMatrix4(rig.matrix).sub(rig.position);
    rig.position.sub(shift);
    rig.updateMatrixWorld();

    if (this.renderer) this.#draw(now, starting, camera, air);
  }

  #draw(now, starting, camera, air) {
    const solid = Math.max(0, this.solid.x);
    const g = this.solidGroup;
    g.visible = solid > 0.012;
    g.position.z = -0.022 * solid; // z = 0 – ішектер жазықтығы: шерту сызығымен дәл келеді
    g.scale.set(1, Math.max(solid, 0.001), Math.max(solid, 0.001));
    this.floor.visible = !camera;

    const { frets } = this.game.dombra;
    const key = `${this.kind.x.toFixed(4)}/${frets.length}`;
    if (key !== this.built && g.visible) {
      this.built = key;
      const kind = this.kind.x;
      const moving = this.kind.to > 0.5 ? kind : 1 - kind;
      // Морф толқын болып мойыннан корпусқа қарай жүреді.
      const wave = (x) => {
        const delay = Math.max(0, Math.min(1, (x + 0.2) / 1.4)) * 0.45;
        const k = moving >= 1 || moving <= 0 ? moving : smooth((moving - delay) / 0.55);
        return this.kind.to > 0.5 ? k : 1 - k;
      };
      for (const l of this.lofts) l.update(wave);
      this.#details(wave, frets);
    }
    this.renderer.render(this.scene, this.camera);
  }

  #details(wave, easy) {
    const { dombra: D, guitar: G } = LOOK;
    const k = Math.max(0, Math.min(1, this.kind.x));
    for (const name of Object.keys(this.mat)) {
      this.mat[name].color.set(D[name]).lerp(new Color(G[name]), k);
    }
    this.frets.forEach((m, i) => {
      const x = fretPos(i + 1);
      const f = wave(x);
      const shown = mix(easy.includes(i + 1) ? 1 : 0, 1, f);
      m.visible = shown > 0.02;
      m.position.set(x, 0, 0.0115);
      m.scale.set(0.0032, mix(D.neck, G.neck, f) * 2 * shown, 0.004);
    });
    const n = mix(D.neck, G.neck, wave(0));
    this.nut.position.set(-0.003, 0, 0.012);
    this.nut.scale.set(0.007, n * 2, 0.012);
    const e = wave(1);
    this.bridge.position.set(1.004, 0, 0.012);
    this.bridge.scale.set(mix(0.011, 0.026, e), mix(D.bridge, G.bridge, e) * 2, 0.016);
    const o = wave(0.8);
    const hx = mix(D.hole[0], G.hole[0], o);
    const r = mix(D.hole[1], G.hole[1], o);
    this.hole.position.set(hx, 0, 0.0092);
    this.hole.scale.set(r, r, 1);
    this.rosette.position.set(hx, 0, 0.0092);
    this.rosette.scale.set(r, r, 1);
    this.pegs.forEach((m, i) => {
      const f = wave(-0.1);
      const [dx, s] = D.pegs[i];
      m.position.set(mix(dx, G.pegs[i][0], f), s * mix(D.pegOut, G.pegOut, f), -0.008);
    });
    this.horn.position.set(1.075, 0, 0.0085);
    this.horn.material.opacity = 1 - Math.min(1, e * 2);
    this.horn.visible = e < 0.5;
  }

  /** Аспап координатасы (мойын бойымен t, көлденең d, биіктік z) → экран пикселі. */
  project(t, d, z = 0) {
    const v = this.tmp ??= new Vector3();
    v.set(t, -d * this.side, z).applyMatrix4(this.rig.matrixWorld).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.game.w, y: (0.5 - v.y * 0.5) * this.game.h };
  }

  /** Морф жасап тұрған 24 ішектің экрандағы ұштары. */
  lines(now) {
    const k = Math.max(0, Math.min(1, this.kind.x));
    const s = smooth(this.solid.x);
    const spin = calm.matches ? 0 : now / 5200;
    const out = [];
    for (let j = 0; j < LINES; j++) {
      // Ауа режимі: екі шеңбер арасына бұралып керілген ішектер (гиперболоид)
      const f = (j / LINES) * Math.PI * 2 + spin;
      const r = 0.21;
      const d = mix((Math.floor(j / 12) - 0.5) * this.gap.x, (Math.floor(j / 4) - 2.5) * this.gap.x, k);
      const point = (t, turn) => this.project(t, mix(Math.cos(f + turn) * r, d, s), mix(Math.sin(f + turn) * r, 0, s));
      out.push({ a: point(0, 0), b: point(1, 2.15), depth: (Math.sin(f + 1.07) + 1) / 2 });
    }
    return out;
  }
}
