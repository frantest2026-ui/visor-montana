// Cálculos del tiempo: índice UV, previsión de tormentas y lectura del radar de lluvia.
// Todo se entrega como datos; los textos se redactan en panelmeteo.js.
import { RAD, normaliza360 } from './geo.js';

export const ALCANCE_RADAR = 100; // km
const FUERTE = 40;                // dBZ: lluvia intensa, propia de tormentas
const RADIO_NUCLEO = 10;          // km: distancia a la que se considera que llega

/** Intensidad (dBZ) según el color «Universal Blue» de RainViewer. Los ecos débiles son translúcidos. */
export function dbzDe(r, g, b, a) {
  if (a < 255) return 0;
  if (r > 240 && b > 90) return 55;                      // rosas
  if (r >= 250 && g > 120) return g >= 175 ? 35 : 40;    // amarillo, naranja
  if (r >= 200) return 45;                               // rojos
  if (r > 90 && g < 20) return 50;                       // granates
  if (r < 20) return g > 119 ? 20 : g > 85 ? 25 : 30;    // azules
  return 15;
}

/**
 * Desplazamiento de la lluvia entre dos imágenes, en píxeles por imagen, o null.
 * «ahora» y «antes» son cuadros de w × h con dBZ.
 */
export function movimiento(ahora, antes, w, h, maximo) {
  const W = w >> 1, H = h >> 1, m = Math.ceil(maximo / 2);
  const reduce = f => {
    const s = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = 2 * y * w + 2 * x, v = Math.max(f[i], f[i + 1], f[i + w], f[i + w + 1]);
      s[y * W + x] = v >= 20 ? v - 15 : 0;
    }
    return s;
  };
  const A = reduce(ahora), B = reduce(antes);
  let cel = [], total = 0;
  for (let i = 0; i < A.length; i++) if (A[i]) { cel.push(i); total += A[i]; }
  if (cel.length < 12) return null;
  if (cel.length > 4000) { const k = Math.ceil(cel.length / 4000); cel = cel.filter((_, i) => i % k === 0); total = cel.reduce((s, i) => s + A[i], 0); }
  let mejor = null;
  for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) {
    if (dx * dx + dy * dy > m * m) continue;
    let suma = 0, base = 0;
    for (const i of cel) {
      const x = i % W - dx, y = (i / W | 0) - dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const a = A[i], b = B[y * W + x];
      base += a; suma += a < b ? a : b;
    }
    if (base < total / 2) continue;
    // A igualdad, el movimiento más corto.
    const p = suma / base - 0.0005 * Math.hypot(dx, dy);
    if (!mejor || p > mejor.p) mejor = { p, dx: 2 * dx, dy: 2 * dy };
  }
  return mejor && mejor.p >= 0.45 ? { dx: mejor.dx, dy: mejor.dy } : null;
}

/**
 * Núcleo fuerte que más importa. «v»: velocidad en km/h {este, sur}, o null.
 * Devuelve {d, rumbo, dbz, eta (min o null), nivel 1|2}, o null si no hay ninguno.
 */
export function amenaza(cuadro, w, h, cx, cy, kmpx, v) {
  const rap = v ? Math.hypot(v.este, v.sur) : 0;
  let cerca = null, llega = null;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, z = cuadro[i];
    if (z < FUERTE) continue;
    // Un punto suelto suele ser ruido.
    let vec = 0;
    for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (cuadro[j] >= 35) vec++;
    if (vec < 2) continue;
    const e = (x + 0.5 - cx) * kmpx, s = (y + 0.5 - cy) * kmpx, d = Math.hypot(e, s);
    if (d > ALCANCE_RADAR) continue;
    let eta = null;
    if (d <= RADIO_NUCLEO) eta = 0;
    else if (rap >= 8) {
      const t = -(e * v.este + s * v.sur) / (rap * rap), pasa = Math.hypot(e + v.este * t, s + v.sur * t);
      if (t > 0 && pasa < RADIO_NUCLEO) eta = Math.max(0, t - Math.sqrt(RADIO_NUCLEO ** 2 - pasa ** 2) / rap) * 60;
    }
    const n = { d, rumbo: normaliza360(Math.atan2(e, -s) / RAD), dbz: z, eta };
    if (!cerca || d < cerca.d) cerca = n;
    if (eta !== null && (!llega || eta < llega.eta || (eta === llega.eta && d < llega.d))) llega = n;
  }
  const n = llega || cerca;
  if (!n) return null;
  // La intensidad que se cuenta es la máxima de alrededor, no la del borde.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = cuadro[y * w + x];
    if (z > n.dbz && Math.hypot((x + 0.5 - cx) * kmpx - n.d * Math.sin(n.rumbo * RAD), (y + 0.5 - cy) * kmpx + n.d * Math.cos(n.rumbo * RAD)) < 15) n.dbz = z;
  }
  n.nivel = n.d <= 15 || (n.eta !== null && n.eta <= 60) ? 2 : 1;
  return n;
}

/** Valor de una serie horaria en el instante t (segundos), o null fuera de ella. */
export function enHora(p, campo, t) {
  const T = p.time, v = p[campo];
  if (!v || t < T[0] || t > T.at(-1)) return null;
  const i = Math.min(T.length - 2, Math.floor((t - T[0]) / 3600)), k = (t - T[i]) / 3600;
  return v[i] == null || v[i + 1] == null ? v[i] ?? null : v[i] + (v[i + 1] - v[i]) * k;
}

/** Valor de la hora en curso, sin mezclar con la siguiente: para direcciones. */
export function horaria(p, campo, t) {
  const i = p.time.findIndex(x => x <= t && t < x + 3600);
  return i < 0 ? null : p[campo]?.[i] ?? null;
}

/** Componentes del viento para quien mira a «rumbo»: cara > 0 si viene de frente, derecha > 0 si viene de la derecha. */
export function componentes(v, desde, rumbo) {
  const a = (desde - rumbo) * RAD;
  return { cara: v * Math.cos(a), derecha: v * Math.sin(a) };
}

/** Temperatura llevada de la altitud del modelo a la del sitio: 6,5 °C menos cada 1.000 m. */
export const aAltitud = (t, modelo, sitio) => modelo == null || sitio == null ? t : t + (modelo - sitio) * 0.0065;

/** Categorías de la OMS, con el índice redondeado. */
export function nivelUV(u) {
  const n = Math.round(u);
  return n >= 11 ? 'extremo' : n >= 8 ? 'muy alto' : n >= 6 ? 'alto' : n >= 3 ? 'moderado' : 'bajo';
}

/** Primera hora con tormenta prevista en las próximas «horas»: {t, desde}, o null. */
export function tormentaPrevista(p, t, horas = 6) {
  for (let i = 0; i < p.time.length; i++) {
    if (p.time[i] + 3600 <= t || p.time[i] > t + horas * 3600) continue;
    if (p.weather_code[i] >= 95) return { t: Math.max(p.time[i], t), desde: p.wind_direction_700hPa?.[i] ?? null };
  }
  return null;
}

/** Velocidad estimada de las tormentas con el viento a unos 3.000 m, en km/h. */
export function vientoComoMovimiento(p, t) {
  const i = p.time.findIndex((x, k) => x <= t && t < (p.time[k + 1] ?? 0));
  const v = p.wind_speed_700hPa?.[i], d = p.wind_direction_700hPa?.[i];
  return v == null || d == null ? null : { este: -v * Math.sin(d * RAD), sur: v * Math.cos(d * RAD) };
}

/** Decide cuándo repetir un aviso: al cabo de «cada», o al momento si es más grave que el último. */
export class Repeticion {
  constructor(ultimo = 0) { this.ultimo = ultimo; this.nivel = ultimo ? 1 : 0; }
  toca(nivel, cada, ahora) {
    if (!nivel || (nivel <= this.nivel && ahora - this.ultimo < cada)) return false;
    this.ultimo = ahora; this.nivel = nivel;
    return true;
  }
}
