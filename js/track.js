// Lectura de tracks GPX y seguimiento de la posición sobre ellos.
import { RAD, diferencia, distanciaRumbo, normaliza360 } from './geo.js';

const MAX_PUNTOS = 12000;
const UMBRAL_COTA = 30; // m: altos y bajos que merecen señalarse como siguiente cota
const UMBRAL_DESNIVEL = 5; // m: por debajo, los altibajos se consideran ruido

const entidad = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const limpia = t => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (todo, e) => {
    if (e[0] !== '#') return entidad[e] ?? todo;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  }).trim();

/** Lee un GPX: {nombre, puntos: [lat, lon, altitud|null, corte], hitos: [{n, lat, lon}]}. */
export function leeGPX(texto) {
  const xml = texto.replace(/<!--[\s\S]*?-->/g, '');
  if (!/<(\w+:)?gpx[\s>]/i.test(xml)) throw new Error('El archivo no parece un GPX');
  const lee = (etiqueta, fuente) => {
    const sal = [];
    const re = new RegExp(`<(?:\\w+:)?${etiqueta}\\s([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${etiqueta}\\s*>)`, 'g');
    for (const [, at, dentro = ''] of fuente.matchAll(re)) {
      const lat = parseFloat(at.match(/\blat\s*=\s*["']([^"']+)/)?.[1]), lon = parseFloat(at.match(/\blon\s*=\s*["']([^"']+)/)?.[1]);
      if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) continue;
      const ele = parseFloat(dentro.match(/<(?:\w+:)?ele\s*>([^<]+)/)?.[1]);
      sal.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null, n: limpia(dentro.match(/<(?:\w+:)?name\s*>([\s\S]*?)<\/(?:\w+:)?name/)?.[1] || '') });
    }
    return sal;
  };
  let tramos = [...xml.matchAll(/<(?:\w+:)?trkseg\b[^>]*>([\s\S]*?)<\/(?:\w+:)?trkseg\s*>/g)].map(m => lee('trkpt', m[1]));
  if (!tramos.some(t => t.length > 1)) {
    tramos = [...xml.matchAll(/<(?:\w+:)?rte\b[^>]*>([\s\S]*?)<\/(?:\w+:)?rte\s*>/g)].map(m => lee('rtept', m[1]));
  }
  let puntos = [];
  for (const t of tramos) {
    let ant = null;
    for (const p of t) {
      if (ant && distanciaRumbo(ant.lat, ant.lon, p.lat, p.lon).d < 3) continue;
      puntos.push([p.lat, p.lon, p.ele, ant ? 0 : 1]);
      ant = p;
    }
  }
  if (puntos.length > MAX_PUNTOS) {
    const k = Math.ceil(puntos.length / MAX_PUNTOS);
    puntos = puntos.filter((p, i) => i % k === 0 || p[3] || i === puntos.length - 1 || puntos[i + 1][3]);
  }
  if (puntos.length < 2) throw new Error('El archivo no contiene ningún recorrido');
  const nombre = limpia(xml.match(/<(?:\w+:)?(?:trk|rte)\b[^>]*>\s*(?:<(?!(?:\w+:)?(?:trkseg|rtept))[\s\S]*?)?<(?:\w+:)?name\s*>([\s\S]*?)<\/(?:\w+:)?name/)?.[1]
    || xml.match(/<(?:\w+:)?metadata\b[\s\S]*?<(?:\w+:)?name\s*>([\s\S]*?)<\/(?:\w+:)?name/)?.[1] || '');
  return { nombre, puntos, hitos: lee('wpt', xml).filter(h => h.n).slice(0, 60).map(({ n, lat, lon }) => ({ n, lat, lon })) };
}

/** Índices de los máximos y mínimos alternos separados al menos «umbral» metros. */
function extremos(h, umbral) {
  const giros = [];
  let dir = 0, ext = 0, min = 0, max = 0;
  for (let i = 1; i < h.length; i++) {
    if (dir === 0) {
      if (h[i] < h[min]) min = i;
      if (h[i] > h[max]) max = i;
      if (h[i] - h[min] >= umbral) { dir = 1; giros.push(min); ext = i; }
      else if (h[max] - h[i] >= umbral) { dir = -1; giros.push(max); ext = i; }
    } else if ((h[i] - h[ext]) * dir >= 0) ext = i;
    else if ((h[ext] - h[i]) * dir >= umbral) { giros.push(ext); dir = -dir; ext = i; }
  }
  if (dir) giros.push(ext);
  return giros;
}

/** Recorrido con distancias acumuladas, desnivel y búsqueda de la posición. */
export class Track {
  constructor({ nombre, puntos, hitos = [] }) {
    Object.assign(this, { nombre, puntos, hitos });
    this.dist = new Float64Array(puntos.length);
    for (let i = 1; i < puntos.length; i++) {
      const a = puntos[i - 1], b = puntos[i];
      // Un corte entre tramos (GPS apagado) no suma distancia.
      this.dist[i] = this.dist[i - 1] + (b[3] ? 0 : distanciaRumbo(a[0], a[1], b[0], b[1]).d);
    }
    this.largo = this.dist.at(-1);
    this.conAltitud = puntos.filter(p => p[2] !== null).length > puntos.length * 0.95;
    this.alturas = null;
    if (this.conAltitud) {
      let u = puntos.find(p => p[2] !== null)[2];
      this.ponAlturas(puntos.map(p => (u = p[2] ?? u)));
    }
    this.reinicia();
  }

  invertido() {
    const n = this.puntos.length;
    return new Track({
      nombre: this.nombre, hitos: this.hitos,
      puntos: this.puntos.map((_, i) => {
        const [la, lo, e] = this.puntos[n - 1 - i];
        return [la, lo, e, i === 0 || this.puntos[n - i][3] ? 1 : 0];
      }),
    });
  }

  /** Perfil de altitudes: suaviza y acumula subidas y bajadas sin contar el ruido. */
  ponAlturas(crudas) {
    const n = crudas.length, { dist } = this, h = new Float64Array(n);
    for (let i = 0, a = 0, b = 0, suma = 0; i < n; i++) {
      while (b < n && dist[b] <= dist[i] + 25) suma += crudas[b++];
      while (dist[a] < dist[i] - 25) suma -= crudas[a++];
      h[i] = suma / (b - a);
    }
    const sube = new Float64Array(n), baja = new Float64Array(n);
    // Entre un mínimo y un máximo separados más que el umbral, todo cuenta como subida.
    const giros = [0, ...extremos(h, UMBRAL_DESNIVEL), n - 1];
    for (let g = 1; g < giros.length; g++) {
      const a = giros[g - 1], b = giros[g], real = Math.abs(h[b] - h[a]) >= UMBRAL_DESNIVEL;
      let s = 0, d = 0;
      for (let i = a + 1; i <= b; i++) {
        if (real && h[b] > h[a]) s = Math.max(s, Math.min(h[i], h[b]) - h[a]);
        if (real && h[b] < h[a]) d = Math.max(d, h[a] - Math.max(h[i], h[b]));
        sube[i] = sube[a] + s; baja[i] = baja[a] + d;
      }
    }
    Object.assign(this, { alturas: h, sube, baja, cotas: extremos(h, UMBRAL_COTA) });
  }

  en(lista, s) {
    const { dist } = this;
    let i = 0, j = dist.length - 1;
    while (i < j) { const m = (i + j) >> 1; if (dist[m] < s) i = m + 1; else j = m; }
    if (!i) return lista[0];
    const t = (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1);
    return lista[i - 1] + (lista[i] - lista[i - 1]) * Math.min(1, Math.max(0, t));
  }

  puntoEn(s) {
    this.lats ??= this.puntos.map(p => p[0]);
    this.lons ??= this.puntos.map(p => p[1]);
    return { lat: this.en(this.lats, s), lon: this.en(this.lons, s) };
  }

  /** Lo que queda desde la distancia s. Sin altitudes, sube y baja son null. */
  resta(s) {
    const n = this.dist.length - 1;
    return {
      d: this.largo - s,
      sube: this.alturas ? this.sube[n] - this.en(this.sube, s) : null,
      baja: this.alturas ? this.baja[n] - this.en(this.baja, s) : null,
    };
  }

  /** Siguiente alto o bajo del recorrido: {tipo, h, d, desnivel}, o null sin altitudes o al final. */
  siguiente(s) {
    if (!this.alturas) return null;
    const aqui = this.en(this.alturas, s), fin = this.dist.length - 1;
    // Al llegar casi a una cota se señala ya la próxima.
    const i = this.cotas.find(c => this.dist[c] > s + 20 && Math.abs(this.alturas[c] - aqui) >= 3) ?? (this.largo - s > 20 ? fin : -1);
    if (i < 0) return null;
    const h = this.alturas[i];
    return { tipo: i === fin ? 'final' : h > aqui ? 'alto' : 'bajo', h, d: this.dist[i] - s, desnivel: h - aqui };
  }

  reinicia() {
    this.avance = null;     // metros recorridos sobre el track
    this.tocado = false;    // si ya se ha estado en él
    this.fuera = false;
    this.dudas = 0;
    this.ultimo = null;     // para saber hacia dónde se camina
    this.marcha = null;
  }

  /**
   * Sitúa una posición en el track. Donde el recorrido pasa dos veces por el mismo
   * sitio, decide por el sentido de la marcha y por lo ya recorrido.
   */
  situa(lat, lon, precision = 10) {
    const { puntos: P, dist } = this, ky = 111195, kx = ky * Math.cos(lat * RAD);
    if (!this.ultimo) this.ultimo = { lat, lon };
    const paso = distanciaRumbo(this.ultimo.lat, this.ultimo.lon, lat, lon);
    if (paso.d > Math.max(25, 1.5 * precision)) { this.marcha = paso.rumbo; this.ultimo = { lat, lon }; }

    let min = Infinity;
    const cand = [];
    for (let i = 1; i < P.length; i++) {
      if (P[i][3]) continue;
      const ax = (P[i - 1][1] - lon) * kx, ay = (P[i - 1][0] - lat) * ky, bx = (P[i][1] - lon) * kx, by = (P[i][0] - lat) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
      const x = ax + t * dx, y = ay + t * dy, d = Math.hypot(x, y);
      if (d < min) min = d;
      cand.push([d, dist[i - 1] + t * (dist[i] - dist[i - 1]), x, y, dx, dy]);
    }
    const margen = min + Math.max(12, precision);
    let mejor = null, coste = Infinity;
    for (const c of cand) {
      if (c[0] > margen) continue;
      let k = c[0];
      if (this.avance !== null) k += (c[1] >= this.avance ? 0.05 : 0.15) * Math.abs(c[1] - this.avance);
      else k += c[1] * 0.001; // sin más datos, se supone que se está empezando
      if (this.marcha !== null && Math.abs(diferencia(Math.atan2(c[4], c[5]) / RAD, this.marcha)) > 110) k += 3000;
      if (k < coste) { coste = k; mejor = c; }
    }
    const limite = Math.max(40, 2 * precision), desvio = min;
    if (desvio <= limite * 0.7) { this.tocado = true; this.fuera = false; this.dudas = 0; }
    else if (desvio > limite && this.tocado && !this.fuera && ++this.dudas >= 2) this.fuera = true; // una lectura mala no basta
    if (desvio <= limite || this.avance === null) this.avance = mejor[1];
    return {
      avance: this.avance, desvio, rumbo: normaliza360(Math.atan2(mejor[2], mejor[3]) / RAD),
      fuera: this.fuera, tocado: this.tocado,
    };
  }
}
