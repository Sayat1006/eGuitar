// Karplus–Strong (1983): шу толтырылған кідіріс сызығы ішекше дірілдейді.
// Таза функция – браузерсіз де тексеруге болады.

export const TIMBRES = {
  // decay – 200 Гц кезіндегі сөну уақыты (с), damp – жоғары үндердің сөнуі,
  // pick – шерту орны, bright – бастапқы ашықтық
  air: { decay: 6, damp: 0.32, pick: 0.13, bright: 0.75, seconds: 5 },
  dombra: { decay: 2.1, damp: 0.5, pick: 0.21, bright: 0.5, seconds: 2.6 },
  guitar: { decay: 5, damp: 0.36, pick: 0.15, bright: 0.7, seconds: 4.5 },
};

export function pluck(freq, sampleRate, { decay, damp, pick, bright, seconds }, velocity = 0.7, random = Math.random) {
  const period = sampleRate / freq;
  // Жоғары ноталар тым тез өшпеуі үшін сүзгіні әлсіретеміз.
  const s = damp * Math.min(1, (330 / freq) ** 0.7);

  // Кідіріс = бүтін бөлік + сүзгі (≈ s) + allpass (бөлшек бөлік) → дәл күй.
  const whole = Math.floor(period - s - 0.1);
  const frac = period - s - whole;
  const c = (1 - frac) / (1 + frac);

  const t60 = decay * (200 / freq) ** 0.45;
  const g = 10 ** (-3 / (freq * t60));

  // Қозу: төмен жиілікті сүзгіден өткен шу. Жылдам шерту – ашық дыбыс.
  const noise = new Float32Array(whole);
  const lp = Math.min(0.98, 0.12 + bright * (0.25 + 0.75 * velocity));
  let y = 0;
  for (let pass = 0; pass < 2; pass++) { // екінші айналымда буын біркелкі жалғасады
    for (let i = 0; i < whole; i++) {
      if (pass === 0) noise[i] = random() * 2 - 1;
      y += lp * (noise[i] - y);
      if (pass === 1) noise[i] = y;
    }
  }
  const offset = Math.max(1, Math.round(whole * pick));
  const line = new Float32Array(whole);
  let mean = 0;
  for (let i = 0; i < whole; i++) {
    line[i] = noise[i] - noise[(i - offset + whole) % whole];
    mean += line[i] / whole;
  }
  for (let i = 0; i < whole; i++) line[i] -= mean;

  const total = Math.floor(seconds * sampleRate);
  const out = new Float32Array(total);
  let pos = 0;
  let prev = 0;
  let apIn = 0;
  let apOut = 0;
  let peak = 1e-6;
  for (let i = 0; i < total; i++) {
    const cur = line[pos];
    out[i] = cur;
    if (Math.abs(cur) > peak) peak = Math.abs(cur);
    const low = g * ((1 - s) * cur + s * prev);
    prev = cur;
    apOut = c * low + apIn - c * apOut;
    apIn = low;
    line[pos] = apOut;
    pos = pos + 1 === whole ? 0 : pos + 1;
  }

  const attack = Math.floor(sampleRate * 0.0015);
  const fade = Math.floor(sampleRate * 0.25);
  for (let i = 0; i < total; i++) {
    let k = 1 / peak;
    if (i < attack) k *= i / attack;
    if (i > total - fade) k *= (total - i) / fade;
    out[i] *= k;
  }
  return out;
}
