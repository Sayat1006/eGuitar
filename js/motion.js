export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Серіппе: барлық морф пен қозғалыс осымен жүреді. */
export class Spring {
  constructor(x, stiffness = 60, damping = 12) {
    this.x = x;
    this.v = 0;
    this.to = x;
    this.k = stiffness;
    this.c = damping;
  }

  step(dt) {
    if (calm.matches) { this.x = this.to; this.v = 0; return this.x; }
    // Кадр кешіксе де тұрақты болуы үшін ұсақ қадамдармен есептейміз.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += (this.k * (this.to - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }

  set(x) { this.x = this.to = x; this.v = 0; }
  kick(v) { if (!calm.matches) this.v += v; }
}

export const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
export const mix = (a, b, k) => a + (b - a) * k;
