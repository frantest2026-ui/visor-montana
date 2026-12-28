// Descarga de la elevación y construcción de la malla que rodea al observador.
import { RAD, caida, distanciaRumbo, proyector, teselaX, teselaY, normaliza360 } from './geo.js';
import { casillas, deRed, guardado, trae } from './almacen.js';
import { R_PENDIENTE } from './aludes.js';
import { leeTerrarium } from './png.js';
import { leeGeoTIFF } from './tiff.js';

const T = 256;
const ORIGEN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
// Cada nivel cubre hasta un radio: detalle cerca y menos descarga lejos.
// Los datos de España (EU-DEM) tienen unos 25 m, así que z12 ya los aprovecha.
const NIVELES = [
  { z: 12, r: 8000 }, { z: 11, r: 25000 }, { z: 10, r: 50000 }, { z: 9, r: 105000 },
];

// Elevación oficial (MDT25 del IGN) para lo más cercano. Se baja un poco más de lo que
// se usa, para poder caminar un rato sin volver a pedirla.
const IGN = 'https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=Elevacion4258_';
const R_OFICIAL = 8000, MARGEN_OFICIAL = 1000;
export const R_IGN = R_OFICIAL + MARGEN_OFICIAL;
export const LADO_IGN = 0.1; // grados: en las zonas guardadas va por casillas fijas
const cuadroIGN = (s, n, o, e, paso = 25) => `${IGN}${paso}&FORMAT=image/tiff&SUBSET=Lat(${s.toFixed(5)},${n.toFixed(5)})&SUBSET=Long(${o.toFixed(5)},${e.toFixed(5)})`;
export const urlIGN = (f, c) => cuadroIGN(f * LADO_IGN, (f + 1) * LADO_IGN, c * LADO_IGN, (c + 1) * LADO_IGN);

// Relieve de 5 m para lo inmediato. Va siempre por casillas fijas: al andar solo se bajan las nuevas.
export const R_FINO = 1500, LADO_FINO = 0.02;
export const urlFino = (f, c) => cuadroIGN(f * LADO_FINO, (f + 1) * LADO_FINO, c * LADO_FINO, (c + 1) * LADO_FINO, 5);

export const N_AZ = 1440; // un rayo cada 0,25°
export const FLOTANTES = 8; // x, y, z, altitud, sombreado, posición en el mapa (mercator relativa) y pendiente
export const N_SECTORES = 24;

export const urlElevacion = (z, x, y) => `${ORIGEN}/${z}/${x}/${y}.png`;

/** Teselas de elevación que hacen falta desde un punto, por niveles. */
export function planes(lat, lon, alcance) {
  const sal = [];
  let previo = 0;
  for (const { z, r } of NIVELES) {
    if (previo >= alcance) break;
    const radio = Math.min(r, alcance) * 1.02 + 200;
    const dLat = radio / 111000, dLon = radio / (111000 * Math.cos((Math.abs(lat) + dLat) * RAD));
    const x0 = Math.floor(teselaX(lon - dLon, z)), x1 = Math.floor(teselaX(lon + dLon, z));
    const y0 = Math.floor(teselaY(lat + dLat, z)), y1 = Math.floor(teselaY(lat - dLat, z));
    sal.push({ z, r, x0, y0, nx: x1 - x0 + 1, ny: y1 - y0 + 1 });
    previo = r;
  }
  return sal;
}

async function bajaTesela(z, x, y) {
  for (let intento = 0; ; intento++) {
    try {
      return await leeTerrarium(await (await trae(urlElevacion(z, x, y))).arrayBuffer());
    } catch (e) {
      if (intento === 2 || navigator.onLine === false) throw e;
      await new Promise(s => setTimeout(s, 600 * (intento + 1)));
    }
  }
}

async function bajaOficial(s, n, o, e) {
  return leeGeoTIFF(await (await deRed(cuadroIGN(s, n, o, e), 25000)).arrayBuffer());
}

/** Une las casillas guardadas en un solo mosaico. Las que falten quedan sin dato. */
export function uneCasillas(piezas, lado = LADO_IGN) {
  const f1 = Math.max(...piezas.map(p => p.f)), c0 = Math.min(...piezas.map(p => p.c));
  const nf = f1 - Math.min(...piezas.map(p => p.f)) + 1, nc = Math.max(...piezas.map(p => p.c)) - c0 + 1;
  const { w, h } = piezas[0].t, W = w * nc, m = new Float32Array(W * h * nf).fill(NaN);
  for (const { f, c, t } of piezas) {
    if (t.w !== w || t.h !== h) throw new Error('Casillas de distinto tamaño');
    for (let y = 0; y < h; y++) m.set(t.m.subarray(y * w, (y + 1) * w), ((f1 - f) * h + y) * W + (c - c0) * w);
  }
  return { w: W, h: h * nf, m, dx: lado / w, dy: lado / h, oeste: c0 * lado, norte: (f1 + 1) * lado };
}

/** Promedia con los ocho vecinos: el IGN da metros enteros y a 5 m se notarían los escalones. */
export function suaviza({ w, h, m, ...resto }) {
  const s = m.slice();
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i, a = k - w, b = k + w;
    const v = (m[a - 1] + m[a + 1] + m[b - 1] + m[b + 1] + 2 * (m[a] + m[b] + m[k - 1] + m[k + 1]) + 4 * m[k]) / 16;
    if (v === v) s[k] = v; // junto a un hueco se queda como estaba
  }
  return { ...resto, w, h, m: s };
}

async function bajaFino(f, c) {
  return leeGeoTIFF(await (await trae(urlFino(f, c), 25000)).arrayBuffer());
}

/** Elevación oficial ya guardada en el móvil, si la hay para este punto. */
async function oficialGuardada(lat, lon) {
  const cas = casillas(lat, lon, R_IGN, LADO_IGN), piezas = [];
  await Promise.all(cas.map(async ([f, c]) => {
    const r = await guardado(urlIGN(f, c));
    if (r) try { piezas.push({ f, c, t: leeGeoTIFF(await r.arrayBuffer()) }); } catch { /* como si faltara */ }
  }));
  const centro = piezas.some(p => p.f === Math.floor(lat / LADO_IGN) && p.c === Math.floor(lon / LADO_IGN));
  return centro ? { completa: piezas.length === cas.length, une: () => uneCasillas(piezas) } : null;
}

export class Elevacion {
  constructor(baja = bajaTesela, bajaIGN = bajaOficial, baja5 = bajaFino) {
    this.baja = baja;
    this.bajaIGN = bajaIGN;
    this.baja5 = baja5;
    this.oficial = this.fino = null;
    this.casillas = new Map(); // las de 5 m ya descargadas
    this.cache = new Map();
    this.niveles = [];
  }

  async carga(lat, lon, alcance, avisa = () => {}) {
    const plan = planes(lat, lon, alcance), usadas = new Set();
    const cola = [];
    for (const p of plan) {
      for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) {
        const clave = `${p.z}/${p.x0 + i}/${p.y0 + j}`;
        usadas.add(clave);
        if (!this.cache.has(clave)) cola.push([clave, p.z, p.x0 + i, p.y0 + j]);
      }
    }
    const total = cola.length;
    let hechas = 0, fallos = 0;
    avisa(0, total);
    const obrero = async () => {
      for (let t; (t = cola.shift());) {
        try { this.cache.set(t[0], await this.baja(t[1], t[2], t[3])); } catch { fallos++; }
        avisa(++hechas, total);
      }
    };
    await Promise.all(Array.from({ length: 8 }, obrero));
    for (const k of this.cache.keys()) if (!usadas.has(k)) this.cache.delete(k);

    // Un mosaico continuo por nivel: se consulta mucho más deprisa que tesela a tesela.
    this.niveles = plan.map(p => {
      const w = p.nx * T, h = p.ny * T, m = new Float32Array(w * h).fill(NaN);
      for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) {
        const t = this.cache.get(`${p.z}/${p.x0 + i}/${p.y0 + j}`);
        if (t) for (let f = 0; f < T; f++) m.set(t.subarray(f * T, (f + 1) * T), (j * T + f) * w + i * T);
      }
      return { ...p, w, h, m };
    });
    return { total: usadas.size, fallos };
  }

  /** ¿La elevación oficial descargada sirve para este punto? */
  tieneOficial(lat, lon) {
    const o = this.oficial;
    return !!o && distanciaRumbo(o.lat, o.lon, lat, lon).d < MARGEN_OFICIAL;
  }

  /** Descarga la elevación oficial alrededor. Falla fuera de España o si el IGN no responde. */
  async cargaOficial(lat, lon) {
    const dLat = R_IGN / 111000, dLon = dLat / Math.cos(lat * RAD);
    const g = await oficialGuardada(lat, lon);
    let n;
    if (g?.completa) n = g.une();
    else try { n = await this.bajaIGN(lat - dLat, lat + dLat, lon - dLon, lon + dLon); } catch (e) {
      if (!g) throw e;
      n = g.une();
    }
    const o = { ...n, lat, lon, r: R_OFICIAL };
    if (Number.isNaN(this.enNivel(o, lat, lon))) throw new Error('Sin elevación oficial en este punto');
    this.oficial = o;
  }

  /** ¿Están todas las casillas de 5 m que rodean este punto? */
  tieneFino(lat, lon) {
    return !!this.fino && casillas(lat, lon, R_FINO, LADO_FINO).every(([f, c]) => this.casillas.has(`${f}_${c}`));
  }

  /** Descarga las casillas de 5 m que falten. Las que fallen se quedan con el relieve de 25 m. */
  async cargaFino(lat, lon) {
    const cas = casillas(lat, lon, R_FINO, LADO_FINO), claves = new Set(cas.map(([f, c]) => `${f}_${c}`));
    const cola = cas.filter(([f, c]) => !this.casillas.has(`${f}_${c}`));
    let nuevas = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let t; (t = cola.shift());) {
        try { this.casillas.set(`${t[0]}_${t[1]}`, { f: t[0], c: t[1], t: await this.baja5(...t) }); nuevas++; } catch { /* se reintentará */ }
      }
    }));
    for (const k of this.casillas.keys()) if (!claves.has(k)) this.casillas.delete(k);
    if (!nuevas && !this.casillas.size) throw new Error('Sin relieve de 5 m en este punto');
    this.fino = { ...suaviza(uneCasillas([...this.casillas.values()], LADO_FINO)), r: R_FINO };
    return nuevas > 0;
  }

  /** Altitud en un nivel, interpolada. NaN si falta el dato. */
  enNivel(n, lat, lon) {
    const x = (n.dx ? (lon - n.oeste) / n.dx : (teselaX(lon, n.z) - n.x0) * T) - 0.5;
    const y = (n.dx ? (n.norte - lat) / n.dy : (teselaY(lat, n.z) - n.y0) * T) - 0.5;
    const i = Math.floor(x), j = Math.floor(y);
    if (i < 0 || j < 0 || i >= n.w - 1 || j >= n.h - 1) return NaN;
    const u = x - i, v = y - j, k = j * n.w + i, m = n.m;
    return (m[k] * (1 - u) + m[k + 1] * u) * (1 - v) + (m[k + n.w] * (1 - u) + m[k + n.w + 1] * u) * v;
  }

  /** Altitud a una distancia dada del observador; mezcla niveles para no crear escalones. */
  altitud(lat, lon, d) {
    const ns = this.capas;
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      if (d > n.r) continue;
      const h = this.enNivel(n, lat, lon);
      if (h !== h) continue;
      const mezcla = (d / n.r - 0.8) / 0.2;
      if (mezcla > 0 && i + 1 < ns.length) {
        const g = this.enNivel(ns[i + 1], lat, lon);
        if (g === g) return h + (g - h) * mezcla;
      }
      return h;
    }
    return NaN;
  }
}

// A menos distancia, el error del GPS y de la malla pesa más que el propio relieve:
// una loma mal situada taparía todo el paisaje. Ese terreno no oculta nada.
export const CERCA = 100;

/** Pendiente en grados, medida sobre 50 m; «d» es la distancia al observador. */
export function pendienteEn(elev, lat, lon, d) {
  const dy = 25 / 111195, dx = dy / Math.cos(lat * RAD);
  const gx = elev.altitud(lat, lon + dx, d) - elev.altitud(lat, lon - dx, d), gy = elev.altitud(lat + dy, lon, d) - elev.altitud(lat - dy, lon, d);
  return Math.atan(Math.hypot(gx, gy) / 50) / RAD;
}

function anillos(alcance, minimo, razon) {
  const r = [];
  for (let d = CERCA; d < alcance; d += Math.max(minimo, d * razon)) r.push(d);
  r.push(alcance);
  return Float64Array.from(r);
}

/**
 * Malla polar centrada en el ojo. Ejes: x = este, y = arriba, z = sur.
 * La altura ya incluye la curvatura terrestre y la refracción.
 */
export function construyeMalla(elev, { lat, lon, alcance, alturaOjo, pendiente }) {
  const oficial = elev.tieneOficial(lat, lon);
  const fino = !!elev.fino && !Number.isNaN(elev.enNivel(elev.fino, lat, lon));
  elev.capas = [...(fino ? [elev.fino] : []), ...(oficial ? [elev.oficial] : []), ...elev.niveles];
  const suelo = elev.altitud(lat, lon, 0);
  if (suelo !== suelo) throw new Error('No hay datos de elevación en este punto');
  const ojo = suelo + alturaOjo;
  const aLatLon = proyector(lat, lon), ll = [0, 0];
  const muestra = (sn, cs, d) => {
    aLatLon(d * sn, d * cs, ll);
    return elev.altitud(ll[0], ll[1], d);
  };

  const ds = Float64Array.of(1, 8, 25, 60, ...anillos(alcance, fino ? 5 : 12, 0.012)), nr = ds.length, F = FLOTANTES;
  const vert = new Float32Array((N_AZ + 1) * nr * F), mx = teselaX(lon, 0), my = teselaY(lat, 0);
  for (let a = 0; a <= N_AZ; a++) {
    const az = (a % N_AZ) / N_AZ * 2 * Math.PI, sn = Math.sin(az), cs = Math.cos(az);
    for (let r = 0; r < nr; r++) {
      const d = ds[r], h = muestra(sn, cs, d) || 0, k = (a * nr + r) * F;
      vert[k] = d * sn;
      vert[k + 1] = h - caida(d) - ojo;
      vert[k + 2] = -d * cs;
      vert[k + 3] = h;
      vert[k + 5] = teselaX(ll[1], 0) - mx;
      vert[k + 6] = teselaY(ll[0], 0) - my;
      if (pendiente && d <= R_PENDIENTE) vert[k + 7] = pendienteEn(elev, ll[0], ll[1], d) || 0;
    }
  }
  // El suelo inmediato se dibuja, como mucho, a ras de la línea entre los pies y los 100 m.
  const nc = ds.indexOf(CERCA);
  for (let a = 0; a <= N_AZ; a++) {
    const yc = vert[(a * nr + nc) * F + 1];
    for (let r = 0; r < nc; r++) {
      const k = (a * nr + r) * F + 1;
      vert[k] = Math.min(vert[k], -alturaOjo + (yc + alturaOjo) * ds[r] / CERCA);
    }
  }
  // Sombreado con luz del noroeste, para el modo de demostración.
  for (let a = 0; a <= N_AZ; a++) {
    const az = a / N_AZ * 2 * Math.PI, sn = Math.sin(az), cs = Math.cos(az);
    const am = (a + N_AZ - 1) % N_AZ, ap = (a + 1) % N_AZ;
    for (let r = 0; r < nr; r++) {
      const r0 = Math.max(0, r - 1), r1 = Math.min(nr - 1, r + 1);
      const H = (i, j) => vert[(i * nr + j) * F + 3];
      const dr = (H(a, r1) - H(a, r0)) / (ds[r1] - ds[r0]);
      const dt = (H(ap, r) - H(am, r)) / (ds[r] * 4 * Math.PI / N_AZ);
      const gx = dr * sn + dt * cs, gy = dr * cs - dt * sn; // pendiente hacia este y norte
      vert[(a * nr + r) * F + 4] = (0.5 * gx - 0.5 * gy + 0.707) / Math.sqrt(gx * gx + gy * gy + 1);
    }
  }

  // Los triángulos van por sectores para dibujar solo los que caben en pantalla.
  const ind = new Uint32Array(N_AZ * (nr - 1) * 6);
  for (let a = 0, p = 0; a < N_AZ; a++) for (let r = 0; r < nr - 1; r++) {
    const i = a * nr + r, j = i + nr;
    ind[p++] = i; ind[p++] = j; ind[p++] = i + 1;
    ind[p++] = i + 1; ind[p++] = j; ind[p++] = j + 1;
  }

  const { crestas, inicio, horizonte, etiquetas, perfil } = analiza(muestra, ojo, alcance, fino);
  return { vert, ind, crestas, inicio, horizonte, etiquetas, perfil, suelo, ojo, oficial, fino, pendAqui: pendiente ? pendienteEn(elev, lat, lon, 0) : null };
}

/** Recorre cada rayo hacia fuera y anota qué se ve: crestas, horizonte y puntos con altitud. */
function analiza(muestra, ojo, alcance, fino) {
  const ds = anillos(alcance, fino ? 5 : 10, 0.004), nr = ds.length;
  const caidas = ds.map(caida);
  const horizonte = new Float32Array(N_AZ), horD = new Float32Array(N_AZ), horH = new Float32Array(N_AZ);
  const porRayo = [], etiquetas = [];
  const maximos = new Float32Array(N_AZ * nr); // mayor pendiente vista hasta cada anillo
  const pto = (a, d, s) => {
    const az = a / N_AZ * 2 * Math.PI;
    return [d * Math.sin(az), s * d, -d * Math.cos(az)];
  };

  for (let a = 0; a < N_AZ; a++) {
    const az = a / N_AZ * 2 * Math.PI, sn = Math.sin(az), cs = Math.cos(az);
    const lista = [];
    let max = -Infinity, dMax = 0, hMax = 0, oculto = false, hPrev = NaN, sEtq = -Infinity;
    for (let r = 0; r < nr; r++) {
      const d = ds[r], h = muestra(sn, cs, d);
      if (h !== h) { hPrev = NaN; maximos[a * nr + r] = max; continue; }
      const s = (h - caidas[r] - ojo) / d;
      if (s >= max) {
        // Lo que asoma por detrás solo cuenta como cresta si hay un hueco apreciable.
        if (oculto && d > dMax * 1.03 + 30) lista.push({ d: dMax, s: max });
        // Curvas maestras visibles: posible sitio para escribir la altitud.
        if (!oculto && a % 12 === 0 && d > 200 && hPrev === hPrev) {
          const c = Math.floor(Math.max(h, hPrev) / 100) * 100;
          if (c > Math.min(h, hPrev) && c > 0 && s - sEtq > 0.02) {
            const f = (c - hPrev) / (h - hPrev), dc = ds[r - 1] + f * (d - ds[r - 1]);
            const sc = (c - caida(dc) - ojo) / dc;
            etiquetas.push({ p: pto(a, dc, sc), h: c, d: dc, tipo: 'curva', peso: 0 });
            sEtq = s;
          }
        }
        max = s; dMax = d; hMax = h; oculto = false;
      } else oculto = true;
      maximos[a * nr + r] = max;
      hPrev = h;
    }
    lista.push({ d: dMax, s: max });
    horizonte[a] = max; horD[a] = dMax; horH[a] = hMax;
    porRayo.push(lista);
  }

  // Une crestas de rayos vecinos que están a distancia parecida.
  const seg = [], inicio = new Uint32Array(N_AZ + 1);
  for (let a = 0; a < N_AZ; a++) {
    inicio[a] = seg.length / 7;
    const b = (a + 1) % N_AZ, A = porRayo[a], B = porRayo[b];
    for (let i = 0; i < A.length - 1; i++) {
      let mejor = null, dif = 0.09;
      for (let j = 0; j < B.length; j++) {
        const v = Math.abs(Math.log(B[j].d / A[i].d)) + 2 * Math.abs(B[j].s - A[i].s);
        if (v < dif) { dif = v; mejor = B[j]; }
      }
      if (mejor) seg.push(...pto(a, A[i].d, A[i].s), ...pto(a + 1, mejor.d, mejor.s), 0);
    }
    seg.push(...pto(a, horD[a], horizonte[a]), ...pto(a + 1, horD[b], horizonte[b]), 1);
  }
  inicio[N_AZ] = seg.length / 7;

  // Puntos altos del horizonte: máximos locales con cierto resalte.
  for (let a = 0; a < N_AZ; a++) {
    // Junto al límite del alcance el relieve está cortado y no hay cumbre que rotular.
    let esMax = horH[a] > 0 && horD[a] < alcance * 0.97, min1 = horizonte[a], min2 = min1;
    for (let k = 1; k <= 16; k++) {
      const s1 = horizonte[(a - k + N_AZ) % N_AZ], s2 = horizonte[(a + k) % N_AZ];
      if (k <= 6 && (s1 > horizonte[a] || s2 >= horizonte[a])) { esMax = false; break; }
      min1 = Math.min(min1, s1); min2 = Math.min(min2, s2);
    }
    const resalte = horizonte[a] - Math.max(min1, min2);
    if (esMax && resalte > 0.0015) {
      etiquetas.push({
        p: pto(a, horD[a], horizonte[a]), h: Math.round(horH[a]), d: horD[a],
        tipo: 'alto', peso: 1 + resalte, az: normaliza360(a * 360 / N_AZ),
      });
    }
  }
  etiquetas.sort((x, y) => y.peso - x.peso || x.d - y.d);
  return { crestas: Float32Array.from(seg), inicio, horizonte, etiquetas, perfil: { ds, maximos } };
}
