// Домбыра мен гитараның пішіні. Өлшем бірлігі – ішектің ұзындығы:
// x = 0 – табалдырық, x = 1 – тиек. Екі пішіннің нүктелері саны бірдей,
// сондықтан бірінен-біріне морф жасауға болады.
import { CatmullRomCurve3, Vector3 } from '../vendor/three/three.min.js';

const outline = (points, n) => new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y, 0)), false, 'centripetal')
  .getSpacedPoints(n - 1).map((p) => [p.x, Math.max(0, p.y)]);

const line = (points, n) => {
  const total = points.at(-1)[0] - points[0][0];
  return Array.from({ length: n }, (_, i) => {
    const x = points[0][0] + (total * i) / (n - 1);
    const k = Math.max(1, points.findIndex((p) => (total > 0 ? p[0] >= x - 1e-9 : p[0] <= x + 1e-9)));
    const [a, b] = [points[k - 1], points[k]];
    return [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  });
};

export const PARTS = {
  // box: 1 – көлденең қимасы дөңгелек (домбыра шарасы), кішірейген сайын – қорап (гитара)
  body: {
    rings: 90, side: 32, top: 0, dome: 0.006,
    dombra: { line: outline([[0.545, 0], [0.55, 0.026], [0.62, 0.036], [0.72, 0.088], [0.84, 0.168], [0.96, 0.196], [1.07, 0.166], [1.13, 0.107], [1.158, 0.052], [1.165, 0]], 90), depth: (w) => 0.02 + w * 0.62, box: 1 },
    guitar: { line: outline([[0.6, 0], [0.602, 0.06], [0.62, 0.118], [0.665, 0.153], [0.72, 0.156], [0.785, 0.13], [0.845, 0.128], [0.91, 0.166], [0.99, 0.204], [1.08, 0.2], [1.155, 0.145], [1.192, 0.07], [1.2, 0]], 90), depth: () => 0.105, box: 0.16 },
  },
  neck: {
    rings: 6, side: 14, top: 0.01, dome: 0.001,
    dombra: { line: line([[0, 0.03], [0.62, 0.034]], 6), depth: () => 0.032, box: 1 },
    guitar: { line: line([[0, 0.064], [0.665, 0.07]], 6), depth: () => 0.036, box: 0.8 },
  },
  head: {
    rings: 26, side: 14, top: 0.004, dome: 0,
    dombra: { line: line([[0.004, 0.03], [-0.03, 0.036], [-0.13, 0.027], [-0.15, 0.018], [-0.156, 0]], 26), depth: () => 0.026, box: 0.5 },
    guitar: { line: line([[0.004, 0.064], [-0.035, 0.078], [-0.165, 0.066], [-0.178, 0.05], [-0.182, 0]], 26), depth: () => 0.024, box: 0.3 },
  },
};

export const LOOK = {
  dombra: { neck: 0.031, hole: [0.83, 0.021], bridge: 0.045, pegs: [[-0.085, 1], [-0.085, -1], [-0.085, 1], [-0.085, -1], [-0.085, 1], [-0.085, -1]], pegOut: 0.046, top: '#e3a75c', shell: '#8a4318', neckColor: '#7a3b18', head: '#8a4318' },
  guitar: { neck: 0.066, hole: [0.765, 0.054], bridge: 0.085, pegs: [[-0.045, 1], [-0.045, -1], [-0.09, 1], [-0.09, -1], [-0.135, 1], [-0.135, -1]], pegOut: 0.09, top: '#f0c98a', shell: '#5a2413', neckColor: '#26140f', head: '#3a1a10' },
};
