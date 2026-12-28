// Boletines de peligro de aludes: grado por región y altitud. Todo son cálculos, sin red ni pantalla.
// El grado describe una región entera, no una ladera concreta, y ninguno significa «seguro».
import { teselaX, teselaY } from './geo.js';
import { REGIONES } from './regiones.js';

export const NOMBRE_GRADO = ['', 'débil', 'moderado', 'notable', 'fuerte', 'muy fuerte'];
const GRADOS = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
const PROBLEMAS = { new_snow: 'nieve reciente', wind_slab: 'placas de viento', persistent_weak_layers: 'capas débiles persistentes', wet_snow: 'nieve húmeda',
  gliding_snow: 'deslizamientos de fondo', cornices: 'cornisas', no_distinct_avalanche_problem: 'sin un problema destacado', favourable_situation: 'situación favorable' };
const TOPE = 9999;

// El límite del bosque no es una altitud fija: ante la duda, el dato se aplica a todas las altitudes.
const banda = e => ({ min: +e?.lowerBound || 0, max: +e?.upperBound || TOPE,
  bosque: e?.lowerBound === 'treeline' || e?.upperBound === 'treeline' });

/** Boletines en formato europeo (CAAML 6): Aran y Aragón. */
export function leeCaaml(json) {
  return (json?.bulletins || []).map(b => ({
    regiones: (b.regions || []).map(r => r.regionID),
    desde: Date.parse(b.validTime?.startTime), hasta: Date.parse(b.validTime?.endTime), publicado: Date.parse(b.publicationTime) || 0,
    peligros: (b.dangerRatings || []).map(r => ({ g: GRADOS[r.mainValue] || 0, ...banda(r.elevation), cuando: r.validTimePeriod || 'all_day' })).filter(r => r.g),
    problemas: (b.avalancheProblems || []).map(p => ({ tipo: PROBLEMAS[p.problemType] || 'otro problema', ...banda(p.elevation),
      orientaciones: (p.aspects || []).filter(a => a !== 'n/a').map(a => a.replace('W', 'O')) })),
  })).filter(b => b.desde < b.hasta && b.regiones.length);
}

/** Mayor grado del día a una altitud, o 0 si el boletín no lo da. */
export function gradoEn(b, h) {
  let g = 0;
  for (const p of b?.peligros || []) if (h >= p.min && h <= p.max && p.g > g) g = p.g;
  return g;
}

/** Grado mayor por encima de una altitud, si supera al de allí; 0 si no. Un alud puede llegar desde arriba. */
export function gradoArriba(b, h) {
  const g = Math.max(0, ...(b?.peligros || []).filter(p => p.max > h).map(p => p.g));
  return g > gradoEn(b, h) ? g : 0;
}

/** El boletín de una región que vale ahora; si no hay, el motivo. */
export function vigente(lista, id, ahora) {
  const suyos = lista.filter(b => b.regiones.includes(id) && b.peligros.length).sort((x, y) => !!x.respaldo - !!y.respaldo || y.publicado - x.publicado);
  const b = suyos.find(x => x.desde <= ahora && ahora < x.hasta);
  if (b) return { b };
  const luego = suyos.find(x => x.desde > ahora);
  return { b: null, motivo: luego ? 'futuro' : suyos.length ? 'caducado' : 'falta', de: luego || suyos[0] };
}

/** Tramos de altitud con el mismo grado, de arriba abajo. */
export function bandas(b) {
  const c = [...new Set([0, ...(b?.peligros || []).flatMap(p => [p.min, p.max]), TOPE])].sort((x, y) => x - y), sal = [];
  for (let i = 0; i < c.length - 1; i++) {
    const g = gradoEn(b, (c[i] + c[i + 1]) / 2);
    if (sal.length && sal.at(-1).g === g) sal.at(-1).max = c[i + 1];
    else sal.push({ g, min: c[i], max: c[i + 1] });
  }
  return sal.reverse();
}
const pt = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const tramoAltitud = ({ min, max }) => min > 0 && max < TOPE ? `entre ${pt(min)} y ${pt(max)} m`
  : min > 0 ? `por encima de ${pt(min)} m` : max < TOPE ? `por debajo de ${pt(max)} m` : 'a todas las altitudes';

const dentro = (r, lat, lon) => {
  let d = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if ((r[i] > lat) !== (r[j] > lat) && lon < (r[j + 1] - r[i + 1]) * (lat - r[i]) / (r[j] - r[i]) + r[i + 1]) d = !d;
  }
  return d;
};
// En la frontera, los límites de las regiones no llegan del todo a la cresta y dejan fuera laderas
// cartografiadas: hasta esta distancia se toma la región más cercana.
const MARGEN = 1000;
function aBorde(r, lat, lon) {
  const ky = 111195, kx = ky * Math.cos(lat * Math.PI / 180);
  let min = Infinity;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const ax = (r[j + 1] - lon) * kx, ay = (r[j] - lat) * ky, bx = (r[i + 1] - r[j + 1]) * kx, by = (r[i] - r[j]) * ky;
    const t = Math.max(0, Math.min(1, -(ax * bx + ay * by) / (bx * bx + by * by || 1)));
    min = Math.min(min, Math.hypot(ax + bx * t, ay + by * t));
  }
  return min;
}
/** Región de boletín de un punto, o null. «borde»: está algo fuera de su límite. */
export function regionDe(lat, lon) {
  let r = REGIONES.find(([, , an]) => an.reduce((s, a) => s !== dentro(a, lat, lon), false)), borde = false;
  if (!r) {
    let min = MARGEN;
    for (const x of REGIONES) for (const a of x[2]) {
      const d = aBorde(a, lat, lon);
      if (d < min) { min = d; r = x; borde = true; }
    }
  }
  return r ? { id: r[0], nombre: r[1], borde } : null;
}

// ---- Para el dibujo: qué región hay en cada punto y qué grado toca a cada altitud ----
const O = 0.6, E = 2.5, N = 42.9, S = 42.05; // donde hay cartografía oficial
const [X0, X1, Y0, Y1] = [teselaX(O, 0), teselaX(E, 0), teselaY(N, 0), teselaY(S, 0)];
export const ANCHO = 2048, ALTO = Math.round(ANCHO * (Y1 - Y0) / (X1 - X0));
/** Plano de regiones: 0 fuera, o el número de orden más uno. */
export function planoRegiones() {
  const m = new Uint8Array(ANCHO * ALTO);
  REGIONES.forEach(([, , anillos], k) => {
    const an = anillos.map(a => { const s = new Float64Array(a.length);
      for (let i = 0; i < a.length; i += 2) { s[i] = (teselaY(a[i], 0) - Y0) / (Y1 - Y0) * ALTO; s[i + 1] = (teselaX(a[i + 1], 0) - X0) / (X1 - X0) * ANCHO; }
      return s; });
    for (let f = 0; f < ALTO; f++) {
      const y = f + 0.5, c = [];
      for (const r of an) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        if ((r[i] > y) !== (r[j] > y)) c.push((r[j + 1] - r[i + 1]) * (y - r[i]) / (r[j] - r[i]) + r[i + 1]);
      }
      c.sort((p, q) => p - q);
      for (let i = 0; i + 1 < c.length; i += 2) {
        const a = Math.max(0, Math.ceil(c[i] - 0.5)), b = Math.min(ANCHO, Math.ceil(c[i + 1] - 0.5));
        if (b > a) m.fill(k + 1, f * ANCHO + a, f * ANCHO + b);
      }
    }
  });
  // Mismo margen que en regionDe: el borde crece hacia fuera, alternando cruz y cuadro para que sea casi redondo.
  const pasos = Math.round(MARGEN / (Math.cos(42.5 * Math.PI / 180) * 111195 * (E - O) / ANCHO));
  let frente = [];
  for (let k = ANCHO; k < m.length - ANCHO; k++) if (m[k] && !(m[k - 1] && m[k + 1] && m[k - ANCHO] && m[k + ANCHO])) frente.push(k);
  const cruz = [-1, 1, -ANCHO, ANCHO], cuadro = [...cruz, -ANCHO - 1, -ANCHO + 1, ANCHO - 1, ANCHO + 1];
  for (let p = 0; p < pasos; p++) {
    const luego = [];
    for (const k of frente) for (const d of p % 2 ? cuadro : cruz) {
      const q = k + d, x = q % ANCHO;
      if (q < 0 || q >= m.length || m[q] || Math.abs(x - k % ANCHO) > 1) continue;
      m[q] = m[k]; luego.push(q);
    }
    frente = luego;
  }
  return m;
}
/** De mercator relativa al observador a coordenadas del plano: escalas y desplazamientos. */
export const encajePlano = (lat, lon) => [1 / (X1 - X0), 1 / (Y1 - Y0), (teselaX(lon, 0) - X0) / (X1 - X0), (teselaY(lat, 0) - Y0) / (Y1 - Y0)];

export const PASO_TABLA = 50, CASILLAS = 82, FILAS = 64;
/** Grado por región (filas, desde la 1) y altitud (columnas de 50 m). */
export function tablaGrados(lista, ahora) {
  const t = new Uint8Array(CASILLAS * FILAS);
  REGIONES.forEach(([id], k) => {
    const { b } = vigente(lista, id, ahora);
    if (b) for (let c = 0; c < CASILLAS; c++) t[(k + 1) * CASILLAS + c] = gradoEn(b, (c + 0.5) * PASO_TABLA);
  });
  return t;
}

/** Mayor grado a lo largo de un track con altitudes, y metros recorridos con ese grado. */
export function gradoTrack(lista, puntos, alturas, dist, ahora) {
  let g = 0, metros = 0, sin = 0;
  const de = new Map();
  for (let i = 1; i < puntos.length; i++) {
    const r = regionDe(puntos[i][0], puntos[i][1]);
    if (r && !de.has(r.id)) de.set(r.id, vigente(lista, r.id, ahora).b);
    const v = r ? gradoEn(de.get(r.id), alturas[i]) : 0, d = dist[i] - dist[i - 1];
    if (!v) sin += d;
    if (v > g) { g = v; metros = 0; }
    if (v && v === g) metros += d;
  }
  return { g, metros, sin };
}

// ---- Boletín del ICGC (Cataluña): la altitud viene escrita en el texto ----
const ZONAS_ICGC = { 1: 'ES-CT-L-04', 2: 'ES-CT-RF', 3: 'ES-CT-PA', 4: 'ES-CT-PP', 5: 'ES-CT-VN', 6: 'ES-CT-PR', 7: 'ES-CT-TF' };
const ARAN = ['ES-CT-L-01', 'ES-CT-L-02', 'ES-CT-L-03'];

/**
 * Grados por altitud de un texto como «NOTABLE (3) por encima de 2.200 m. LIMITADO (2) por debajo».
 * Solo se separan si la frase es exactamente de ese tipo. Con horas, orientaciones o lugares concretos,
 * el grado mayor se aplica a todas las altitudes.
 */
export function peligrosDeTexto(texto, primario, secundario) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\d)\.(\d{3})/g, '$1$2').replace(/[\s,.;:]+/g, ' ').trim();
  const nums = [...t.matchAll(/\((\d)\)/g)].map(m => +m[1]).filter(n => n > 0 && n < 6);
  const mayor = Math.max(0, +primario || 0, +secundario || 0, ...nums);
  if (!mayor) return [];
  const todo = [{ g: mayor, min: 0, max: TOPE }];
  const m = t.match(/^[^\s\d()]+ ?\((\d)\)([^()]*?) ?[^\s\d()]+ ?\((\d)\)([^()]*)$/);
  if (!m || nums.length !== 2 || nums[0] === nums[1] || Math.max(...nums) !== mayor) return todo;
  const lee = s => {
    s = s.trim();
    let r;
    if ((r = s.match(/^(?:por |per )?encima (?:de )?(?:los |els )?(\d{4})(?: m)?$/))) return { min: +r[1] };
    if ((r = s.match(/^(?:por )?debajo (?:de )*(?:los )?(\d{4})(?: m)?$/))) return { max: +r[1] };
    if (/^(?:en )?el resto$/.test(s) || s === '') return {};
    if (s === 'por encima') return { arriba: true };
    if (s === 'por debajo') return { abajo: true };
    return null;
  };
  const a = lee(m[2]), b = lee(m[4]);
  if (!a || !b) return todo;
  const con = a.min || a.max ? a : b, otro = con === a ? b : a, cota = con.min || con.max;
  if (!cota || cota < 1000 || cota > 3400 || otro.min || otro.max || (con.min ? otro.arriba : otro.abajo)) return todo;
  const gc = +m[con === a ? 1 : 3], go = +m[con === a ? 3 : 1];
  return con.min ? [{ g: gc, min: cota, max: TOPE }, { g: go, min: 0, max: cota }] : [{ g: gc, min: 0, max: cota }, { g: go, min: cota, max: TOPE }];
}

/** Respuesta del ICGC. Vale desde el día siguiente a su fecha; la zona 1 incluye Aran, donde manda su propio boletín si está vigente. */
export function leeIcgc(json) {
  const dia = (s, mas) => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, m - 1, d + mas).getTime(); };
  return (Array.isArray(json) ? json : []).flatMap(z => {
    const id = ZONAS_ICGC[z.id_zona], peligros = peligrosDeTexto(z.perill_text, z.grau_perill_primari, z.grau_perill_secundari);
    const b = { regiones: [id], fuente: 'ICGC', desde: dia(z.databutlleti, 1), hasta: dia(z.datavalidesabutlleti, 1), publicado: dia(z.databutlleti, 0),
      peligros, texto: String(z.perill_text || '').replace(/\s+/g, ' ').trim(), problemas: (z.problems || []).map(p => ({ tipo: String(p.tipus_situacio || 'otro problema').toLowerCase() })) };
    if (!id || !peligros.length || !(b.desde < b.hasta)) return [];
    return z.id_zona === '1' ? [b, { ...b, regiones: ARAN, respaldo: true }] : [b];
  });
}
