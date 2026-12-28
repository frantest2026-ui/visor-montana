// Nombres de cumbres, collados, lagos y ríos, y cuáles se ven desde donde está el observador.
import { RAD, caida, distanciaRumbo, localizador, normaliza360 } from './geo.js';
import { casillas, deRed, guardado, trae } from './almacen.js';
import { CERCA, pendienteEn, N_AZ } from './terreno.js';
import { PASO_TRACK, R_PENDIENTE } from './aludes.js';

export const CELDA = 0.5; // grados; los ficheros de datos/nombres van por celdas
const ALCANCE_MENOR = 15000; // collados, lagos y ríos: más lejos no se distinguen
const R_RIOS = 12000;
export const LADO_RIOS = 0.2; // grados: casillas de las zonas guardadas

export const urlNombres = ruta => new URL('../datos/nombres/' + ruta, import.meta.url).href;
export const bajaJSON = async ruta => (await trae(urlNombres(ruta))).json();

/** Lugares del nomenclátor a menos de «radio» metros. Las celdas se guardan en memoria. */
export class Nomenclator {
  constructor(baja = bajaJSON) { this.baja = baja; this.celdas = new Map(); this.indice = null; }

  async cerca(lat, lon, radio) {
    this.indice ??= new Set(await this.baja('indice.json'));
    const claves = casillas(lat, lon, radio, CELDA).filter(([f, c]) => this.indice.has(`${f}_${c}`));
    for (const k of this.celdas.keys()) if (!claves.some(([f, c]) => `${f}_${c}` === k)) this.celdas.delete(k);
    let error;
    await Promise.all(claves.map(async ([f, c]) => {
      const k = `${f}_${c}`;
      if (!this.celdas.has(k)) try { this.celdas.set(k, await this.baja(k + '.json')); } catch (e) { error = e; }
    }));
    // Sin cobertura puede faltar alguna celda lejana: se usa lo que haya.
    if (claves.length && !this.celdas.size) throw error;
    const sal = [];
    for (const [f, c] of claves) {
      const d = this.celdas.get(`${f}_${c}`) || {};
      for (const tipo of ['cumbre', 'paso', 'agua']) {
        for (const [n, y, x] of d[tipo] || []) sal.push({ tipo, n, lat: f * CELDA + y / 1e5, lon: c * CELDA + x / 1e5 });
      }
    }
    return sal;
  }
}

const entidad = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Ríos de la red hidrográfica del IGN: nombre y puntos del trazado cada 250 m. */
export function leeRios(xml) {
  const rios = [];
  for (const m of xml.split('<wfs:member>').slice(1)) {
    const nombre = m.match(/<gn:text>([^<]+)/)?.[1].replace(/&(\w+);/g, (t, e) => entidad[e] ?? t).split(/ o |\//)[0];
    if (!nombre) continue;
    const puntos = [];
    for (const [, lista] of m.matchAll(/<gml:posList[^>]*>([^<]+)/g)) {
      const v = lista.trim().split(/\s+/).map(Number);
      let ult = null;
      for (let i = 0; i + 1 < v.length; i += 2) {
        if (!ult || distanciaRumbo(ult[0], ult[1], v[i], v[i + 1]).d > 250) {
          puntos.push(ult = [+v[i].toFixed(5), +v[i + 1].toFixed(5)]);
        }
      }
    }
    rios.push({ n: nombre, puntos });
  }
  return rios;
}

function urlCuadroRios(s, o, n, e) {
  const como = p => `<fes:PropertyIsLike wildCard='*' singleChar='?' escapeChar='!'><fes:ValueReference>hy-p:geographicalName/gn:GeographicalName/gn:spelling/gn:SpellingOfName/gn:text</fes:ValueReference><fes:Literal>${p} *</fes:Literal></fes:PropertyIsLike>`;
  const filtro = `<fes:Filter xmlns:fes='http://www.opengis.net/fes/2.0' xmlns:gml='http://www.opengis.net/gml/3.2' xmlns:gn='http://inspire.ec.europa.eu/schemas/gn/4.0' xmlns:hy-p='http://inspire.ec.europa.eu/schemas/hy-p/4.0'><fes:And><fes:BBOX><fes:ValueReference>hy-p:geometry</fes:ValueReference><gml:Envelope srsName='urn:ogc:def:crs:EPSG::4258'><gml:lowerCorner>${s.toFixed(4)} ${o.toFixed(4)}</gml:lowerCorner><gml:upperCorner>${n.toFixed(4)} ${e.toFixed(4)}</gml:upperCorner></gml:Envelope></fes:BBOX><fes:Or>${como('Río')}${como('Riu')}</fes:Or></fes:And></fes:Filter>`;
  return 'https://servicios.idee.es/wfs-inspire/hidrografia?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=hy-p:Watercourse&COUNT=2000&FILTER=' + encodeURIComponent(filtro);
}

async function deCuadro(url) {
  const xml = await (await deRed(url, 40000)).text();
  if (!xml.includes('FeatureCollection')) throw new Error('Respuesta no válida');
  return leeRios(xml);
}

/** En las zonas guardadas, cada casilla se identifica por su consulta pero contiene los ríos ya leídos. */
export const urlRios = (f, c) => urlCuadroRios(f * LADO_RIOS, c * LADO_RIOS, (f + 1) * LADO_RIOS, (c + 1) * LADO_RIOS);
export const pideRios = (f, c) => deCuadro(urlRios(f, c));

export async function bajaRios(lat, lon) {
  const g = await Promise.all(casillas(lat, lon, 8000, LADO_RIOS).map(async ([f, c]) => (await guardado(urlRios(f, c)))?.json()));
  const hay = g.filter(Boolean);
  if (hay.length && hay.length === g.length) return hay.flat();
  const dLat = R_RIOS / 111000, dLon = dLat / Math.cos(lat * RAD);
  try { return await deCuadro(urlCuadroRios(lat - dLat, lon - dLon, lat + dLat, lon + dLon)); } catch (e) {
    if (!hay.length) throw e;
    return hay.flat();
  }
}

/**
 * Función que sitúa un punto (latitud, longitud, altitud) respecto al ojo y dice si se ve.
 * «malla» trae el perfil de cada rayo: la mayor pendiente vista hasta cada distancia.
 */
function mirador({ ojo, perfil: { ds, maximos }, horizonte }, lat, lon) {
  const nr = ds.length, aLocal = localizador(lat, lon), en = [0, 0];
  return (la, lo, h) => {
    aLocal(la, lo, en);
    const d = Math.hypot(en[0], en[1]), y = h - caida(d) - ojo, s = y / d;
    const az = normaliza360(Math.atan2(en[0], en[1]) / RAD), a = Math.floor(az * N_AZ / 360) % N_AZ, b = (a + 1) % N_AZ;
    let i = 0, j = nr; // último anillo claramente por delante del punto
    const limite = d * 0.985 - 50;
    while (i < j) { const m = (i + j) >> 1; if (ds[m] < limite) i = m + 1; else j = m; }
    const tapa = i ? Math.min(maximos[a * nr + i - 1], maximos[b * nr + i - 1]) : -Infinity;
    return { d, az, s, p: [en[0], y, -en[1]], visible: s > tapa - 0.0008 - 6 / d, cielo: s > Math.min(horizonte[a], horizonte[b]) - 0.0015 };
  };
}

/**
 * Track pegado al terreno: Float32Array de [x, y, z, avance, visible, corte] por punto,
 * con puntos intermedios para que no atraviese el relieve. También sitúa los hitos.
 */
export function trackEnTerreno(elev, malla, { lat, lon, alcance, alturaOjo }, { puntos, dist, hitos }) {
  const mira = mirador(malla, lat, lon), aLocal = localizador(lat, lon), en = [0, 0], sal = [];
  const pon = (la, lo) => {
    aLocal(la, lo, en);
    const d = Math.hypot(en[0], en[1]), h = d < alcance ? elev.altitud(la, lo, d) : NaN;
    if (h !== h) return null;
    const v = mira(la, lo, h + 1);
    if (d < CERCA) {
      // Igual que la malla: lo inmediato no sube de la línea entre los pies y los 100 m.
      const k = CERCA / Math.max(d, 1), hc = elev.altitud(lat + (la - lat) * k, lon + (lo - lon) * k, CERCA);
      if (hc === hc) v.p[1] = Math.min(v.p[1], -alturaOjo + (hc - malla.ojo + alturaOjo) * d / CERCA);
      v.visible = true;
    }
    return { ...v, h };
  };
  let corte = 1;
  for (let i = 0; i < puntos.length; i++) {
    const [la, lo, , nuevo] = puntos[i];
    if (nuevo) corte = 1;
    const pasos = [];
    if (!nuevo && i) {
      const [pa, po] = puntos[i - 1], l = dist[i] - dist[i - 1];
      aLocal(la, lo, en);
      const n = Math.min(400, Math.ceil(l / Math.max(15, 0.01 * (Math.hypot(en[0], en[1]) - l))));
      for (let k = 1; k < n; k++) pasos.push([pa + (la - pa) * k / n, po + (lo - po) * k / n, dist[i - 1] + l * k / n]);
    }
    pasos.push([la, lo, dist[i]]);
    for (const [a, o, s] of pasos) {
      const v = pon(a, o);
      if (!v) { corte = 1; continue; }
      sal.push(v.p[0], v.p[1], v.p[2], s, v.visible ? 1 : 0, corte);
      corte = 0;
    }
  }
  const extremos = [{ n: 'Inicio', lat: puntos[0][0], lon: puntos[0][1] }, { n: 'Final', lat: puntos.at(-1)[0], lon: puntos.at(-1)[1] }];
  if (distanciaRumbo(extremos[0].lat, extremos[0].lon, extremos[1].lat, extremos[1].lon).d < 60) extremos.splice(0, 2, { ...extremos[1], n: 'Inicio y final' });
  const senales = [];
  for (const [k, o] of [...extremos, ...hitos].entries()) {
    const v = pon(o.lat, o.lon);
    if (v && v.d > 30) senales.push({ n: o.n, tipo: 'hito', h: v.h, d: v.d, az: v.az, p: v.p, tapado: !v.visible, peso: k < extremos.length ? 90 : 50 });
  }
  return { linea: Float32Array.from(sal), senales };
}

/** Altitud del relieve en cada punto del track, o null si no llega a cubrirlo entero. */
/** Pendiente del terreno bajo el track cada PASO_TRACK metros. NaN lejos, donde no hay detalle. */
export function pendientesTrack(elev, { lat, lon }, { puntos, dist }) {
  const sal = new Float32Array(Math.floor(dist.at(-1) / PASO_TRACK) + 1).fill(NaN);
  for (let k = 0, i = 1; k < sal.length; k++) {
    const s = k * PASO_TRACK;
    while (i < puntos.length - 1 && dist[i] < s) i++;
    const a = puntos[i - 1], b = puntos[i], t = Math.min(1, Math.max(0, (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1)));
    const la = a[0] + (b[0] - a[0]) * t, lo = a[1] + (b[1] - a[1]) * t, { d } = distanciaRumbo(lat, lon, la, lo);
    if (d <= R_PENDIENTE) sal[k] = pendienteEn(elev, la, lo, d);
  }
  return sal;
}

export function alturasTrack(elev, { lat, lon, alcance }, puntos) {
  const sal = [];
  for (const [la, lo] of puntos) {
    const { d } = distanciaRumbo(lat, lon, la, lo), h = d < alcance ? elev.altitud(la, lo, d) : NaN;
    if (h !== h) return null;
    sal.push(h);
  }
  return sal;
}

/** Elige los nombres visibles y les da importancia. */
export function nombresVisibles(elev, malla, { lat, lon, alcance }, lugares, rios = []) {
  const aLocal = localizador(lat, lon), en = [0, 0], mira = mirador(malla, lat, lon);
  const cumbres = [], sal = [];
  for (const l of lugares) {
    aLocal(l.lat, l.lon, en);
    const d = Math.hypot(en[0], en[1]);
    if (d < 120 || d > (l.tipo === 'cumbre' ? alcance : Math.min(alcance, ALCANCE_MENOR))) continue;
    if (l.tipo !== 'cumbre') {
      const h = elev.altitud(l.lat, l.lon, d), v = h === h && mira(l.lat, l.lon, h);
      if (v?.visible) sal.push({ ...v, h, n: l.n, tipo: l.tipo, peso: (l.tipo === 'paso' ? 4000 : 3000) / (d + 2000) });
      continue;
    }
    // La cumbre del relieve puede caer a unos metros del punto del nomenclátor.
    const paso = d < 25000 ? 25 : 45, gLat = paso / 111000, gLon = gLat / Math.cos(l.lat * RAD);
    let h = -Infinity, mLat, mLon;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const v = elev.altitud(l.lat + i * gLat, l.lon + j * gLon, d);
      if (v > h) { h = v; mLat = l.lat + i * gLat; mLon = l.lon + j * gLon; }
    }
    if (h > -Infinity) cumbres.push({ n: l.n, tipo: 'cumbre', h, ...mira(mLat, mLon, h) });
  }

  // Importancia: a qué distancia está la siguiente cumbre más alta, vista desde aquí.
  for (const c of cumbres) {
    if (!c.visible) continue;
    let aisla = 20000;
    for (const o of cumbres) {
      if (o.h <= c.h + 3) continue;
      const q = Math.hypot(o.p[0] - c.p[0], o.p[2] - c.p[2]);
      if (q < aisla) aisla = q;
    }
    if (aisla < 60) continue; // el mismo alto con dos nombres: queda el mayor
    const peso = aisla / (c.d + 2000) * (c.cielo ? 1.6 : 1);
    if (peso > (c.d > 25000 ? 0.25 : 0.05)) sal.push({ ...c, peso });
  }

  // De cada río, unos pocos puntos visibles y separados; en pantalla solo se rotula uno.
  const porRio = new Map();
  for (const r of rios) for (const [la, lo] of r.puntos) {
    aLocal(la, lo, en);
    const d = Math.hypot(en[0], en[1]);
    if (d < 200 || d > Math.min(alcance, ALCANCE_MENOR)) continue;
    const h = elev.altitud(la, lo, d), v = h === h && mira(la, lo, h);
    if (!v?.visible) continue;
    const lista = porRio.get(r.n) || porRio.set(r.n, []).get(r.n);
    lista.push({ ...v, h, n: r.n, tipo: 'rio', peso: 5000 / (d + 2000) });
  }
  for (const lista of porRio.values()) {
    const puestos = [];
    for (const v of lista.sort((x, y) => x.d - y.d)) {
      if (puestos.length < 12 && puestos.every(o => Math.hypot(o.p[0] - v.p[0], o.p[2] - v.p[2]) > 700)) puestos.push(v);
    }
    sal.push(...puestos);
  }
  return sal.sort((x, y) => y.peso - x.peso).slice(0, 700)
    .map(({ n, tipo, h, d, az, p, peso }) => ({ n, tipo, h, d, az, p, peso }));
}
