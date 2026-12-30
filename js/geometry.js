export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

/**
 * p0→p1 (саусақтың екі кадр арасындағы жолы) a–b ішегін қия ме?
 * Жылдам саусақ бір кадрда 90 пиксельге дейін «секіреді», сондықтан
 * нүктенің ішекке жақындығын емес, жолдың қиылысуын тексереміз.
 * s – жолдағы орны (0…1), t – ішектегі орны (a = 0, b = 1).
 */
export function crossing(p0, p1, a, b) {
  const rx = p1.x - p0.x;
  const ry = p1.y - p0.y;
  const qx = b.x - a.x;
  const qy = b.y - a.y;
  const det = rx * qy - ry * qx;
  if (Math.abs(det) < 1e-9) return null;
  const ax = a.x - p0.x;
  const ay = a.y - p0.y;
  const s = (ax * qy - ay * qx) / det;
  // s = 0 алынбайды: дәл ішек үстінде тоқтаған саусақ екі рет саналмайды.
  if (s <= 0 || s > 1) return null;
  return { s, t: (ax * ry - ay * rx) / det };
}
