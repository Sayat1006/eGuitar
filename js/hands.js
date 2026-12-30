import { clamp, dist, lerp } from './geometry.js';

const PINCH_ON = 0.24;
const PINCH_OFF = 0.38;
const KEEP_MS = 280; // жылдам қимылда қол бірнеше кадрға жоғалып кетуі мүмкін

const palm = (p) => ({ x: (p[0].x + p[5].x + p[17].x) / 3, y: (p[0].y + p[5].y + p[17].y) / 3 });
const handSize = (p) => Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.3, 1);

/** Кадрлар арасында қолдарды танып, шымшуды және саусақ қозғалысын есептейді. */
export class HandMemory {
  constructor() {
    this.hands = [];
    this.nextId = 1;
  }

  /** raw – экран пиксельдеріндегі [21 нүкте], now – мс, span – экран биіктігі. */
  update(raw, now, span, log = () => {}) {
    const found = [];
    for (const pts of raw) {
      const h = { pts, palm: palm(pts), size: handSize(pts) };
      // Модель кейде бір қолды екі рет табады.
      if (!found.some((f) => dist(f.palm, h.palm) < h.size * 0.35)) found.push(h);
    }

    const pairs = [];
    for (const hand of this.hands) {
      for (const f of found) {
        const d = dist(hand.palm, f.palm);
        if (d < Math.max(span * 0.45, f.size * 1.5)) pairs.push({ hand, f, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    const taken = new Set();
    for (const { hand, f } of pairs) {
      if (taken.has(hand) || taken.has(f)) continue;
      taken.add(hand).add(f);
      this.#move(hand, f, now, span, log);
    }

    for (const f of found) {
      if (taken.has(f)) continue;
      const hand = {
        id: `h${this.nextId++}`, pts: f.pts, prev: f.pts, palm: f.palm, size: f.size,
        time: now, dt: 0, pinch: false, releasedAt: -1e9, visible: true,
      };
      this.#pinch(hand, now, log);
      this.hands.push(hand);
      log('жаңа қол, 21 нүкте', 'бақылау');
    }

    this.hands = this.hands.filter((hand) => {
      if (hand.time === now) return true;
      hand.prev = hand.pts;
      hand.dt = 0;
      hand.visible = false;
      if (now - hand.time < KEEP_MS) return true;
      log('қол кадрдан шықты', 'жіберу');
      return false;
    });
    return this.hands;
  }

  #move(hand, f, now, span, log) {
    hand.prev = hand.pts;
    // Баяу қозғалыс тегістеледі, жылдам қозғалыс кідіріссіз өтеді.
    hand.pts = f.pts.map((p, i) => lerp(hand.prev[i], p, clamp(dist(hand.prev[i], p) / (span * 0.014), 0.35, 1)));
    hand.palm = palm(hand.pts);
    hand.size = handSize(hand.pts);
    hand.dt = now - hand.time;
    hand.time = now;
    hand.visible = true;
    this.#pinch(hand, now, log);
  }

  #pinch(hand, now, log) {
    const gap = dist(hand.pts[4], hand.pts[8]) / hand.size;
    hand.gap = gap;
    hand.pinchPos = lerp(hand.pts[4], hand.pts[8], 0.5);
    if (!hand.pinch && gap < PINCH_ON) {
      hand.pinch = true;
      hand.pinchedAt = now;
      log(`саусақтар түйісті, ара ${gap.toFixed(2)}`, 'шымшу');
    } else if (hand.pinch && gap > PINCH_OFF) {
      hand.pinch = false;
      hand.releasedAt = now;
    }
  }
}
