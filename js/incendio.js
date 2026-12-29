// Peligro meteorológico de incendio: índice FWI del sistema canadiense (Van Wagner, 1987), el que
// siguen AEMET y el sistema europeo EFFIS. Aquí se estima con el tiempo de las últimas semanas.
const DIA_DMC = [6.5, 7.5, 9, 12.8, 13.9, 13.9, 12.4, 10.9, 9.4, 8, 7, 6];
const DIA_DC = [-1.6, -1.6, -1.6, 0.9, 3.8, 5.8, 6.4, 5, 2.4, 0.4, -1.6, -1.6];
export const INICIAL = { ffmc: 85, dmc: 6, dc: 15 };

/** Un día más. «t» °C, «h» %, «v» km/h a mediodía; «r» lluvia de 24 h en mm; «mes» 0-11. */
export function pasoFWI(antes, { t, h, v, r, mes }) {
  h = Math.min(100, Math.max(0, h));
  // Combustible fino.
  let m = 147.2 * (101 - antes.ffmc) / (59.5 + antes.ffmc);
  if (r > 0.5) {
    const n = r - 0.5, m0 = m;
    m += 42.5 * n * Math.exp(-100 / (251 - m0)) * (1 - Math.exp(-6.93 / n));
    if (m0 > 150) m += 0.0015 * (m0 - 150) ** 2 * Math.sqrt(n);
    m = Math.min(250, m);
  }
  const comun = 0.18 * (21.1 - t) * (1 - Math.exp(-0.115 * h));
  const ed = 0.942 * h ** 0.679 + 11 * Math.exp((h - 100) / 10) + comun;
  const ew = 0.618 * h ** 0.753 + 10 * Math.exp((h - 100) / 10) + comun;
  const ritmo = q => (0.424 * (1 - q ** 1.7) + 0.0694 * Math.sqrt(v) * (1 - q ** 8)) * 0.581 * Math.exp(0.0365 * t);
  if (m > ed) m = ed + (m - ed) * 10 ** -ritmo(h / 100);
  else if (m < ew) m = ew - (ew - m) * 10 ** -ritmo(1 - h / 100);
  const ffmc = Math.min(101, Math.max(0, 59.5 * (250 - m) / (147.2 + m)));
  // Hojarasca.
  let dmc = antes.dmc;
  if (r > 1.5) {
    const n = 0.92 * r - 1.27, w = 20 + Math.exp(5.6348 - dmc / 43.43);
    const b = dmc <= 33 ? 100 / (0.5 + 0.3 * dmc) : dmc <= 65 ? 14 - 1.3 * Math.log(dmc) : 6.2 * Math.log(dmc) - 17.2;
    dmc = Math.max(0, 244.72 - 43.43 * Math.log(w + 1000 * n / (48.77 + b * n) - 20));
  }
  dmc += Math.max(0, 1.894 * (Math.max(t, -1.1) + 1.1) * (100 - h) * DIA_DMC[mes] * 1e-4);
  // Sequía profunda.
  let dc = antes.dc;
  if (r > 2.8) dc = Math.max(0, dc - 400 * Math.log(1 + 3.937 * (0.83 * r - 1.27) / (800 * Math.exp(-dc / 400))));
  dc += Math.max(0, 0.36 * (Math.max(t, -2.8) + 2.8) + DIA_DC[mes]) / 2;
  // Propagación, combustible disponible e índice final.
  const mf = 147.2 * (101 - ffmc) / (59.5 + ffmc);
  const isi = 0.208 * Math.exp(0.05039 * v) * 91.9 * Math.exp(-0.1386 * mf) * (1 + mf ** 5.31 / 4.93e7);
  const bui = dmc + dc === 0 ? 0 : Math.max(0, dmc <= 0.4 * dc ? 0.8 * dmc * dc / (dmc + 0.4 * dc) : dmc - (1 - 0.8 * dc / (dmc + 0.4 * dc)) * (0.92 + (0.0114 * dmc) ** 1.7));
  const b = 0.1 * isi * (bui <= 80 ? 0.626 * bui ** 0.809 + 2 : 1000 / (25 + 108.64 * Math.exp(-0.023 * bui)));
  return { ffmc, dmc, dc, isi, bui, fwi: b > 1 ? Math.exp(2.72 * (0.434 * Math.log(b)) ** 0.647) : b };
}

/** Índice de cada día, a partir de la serie horaria (UTC): [{dia, fwi}]. «dia» son días desde 1970. */
export function serieFWI(p) {
  const sal = [], num = x => typeof x === 'number' && Number.isFinite(x);
  let e = INICIAL;
  for (let i = 24; i < p.time.length; i++) {
    if (p.time[i] % 86400 !== 43200) continue;
    const t = p.temperature_2m[i], h = p.relative_humidity_2m[i], v = p.wind_speed_10m[i], ll = p.precipitation.slice(i - 23, i + 1);
    if (![t, h, v].every(num) || ll.filter(num).length < 20) continue; // sin datos, se conserva el estado
    e = pasoFWI(e, { t, h, v, r: ll.reduce((s, x) => s + (x || 0), 0), mes: new Date(p.time[i] * 1000).getUTCMonth() });
    sal.push({ dia: Math.floor(p.time[i] / 86400), fwi: e.fwi });
  }
  return sal;
}

/** Clases de EFFIS. */
export const CLASES = ['muy bajo', 'bajo', 'moderado', 'alto', 'muy alto', 'extremo'];
export const claseFWI = f => [5.2, 11.2, 21.3, 38, 50].filter(x => f >= x).length;
