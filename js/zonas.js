// Descarga de zonas para usarlas sin cobertura. Cada zona es una caché del navegador.
import { conCaches, deRed, guardado, casillas } from './almacen.js';
import { distanciaRumbo, proyector, RAD } from './geo.js';
import { LADO_FINO, LADO_IGN, R_FINO, R_IGN, planes, urlElevacion, urlFino, urlIGN } from './terreno.js';
import { CELDA, LADO_RIOS, pideRios, urlNombres, urlRios } from './nombres.js';
import { url as urlMapa, ventanas } from './mapa.js';
import { ZOOMS_ALUDES, urlAludes } from './aludes.js';

const PREFIJO = 'zona-', FICHA = 'https://zona.invalid/ficha';
const R_RIOS_ZONA = 8000;
// Tamaño medio, en MB, para la estimación previa.
const PESO = { elevacion: 0.13, ign: 0.4, fino: 0.4, mapa: 0.01, aludes: 0.03, nombres: 0.02, rios: 0.05 };

/** Puntos desde los que se podrá mirar, dentro de un círculo. */
export function centrosCirculo(lat, lon, radio) {
  const p = proyector(lat, lon), sal = [[lat, lon]];
  for (let e = -radio; e <= radio; e += 1000) for (let n = -radio; n <= radio; n += 1000) {
    if (Math.hypot(e, n) < radio) sal.push(p(e, n, []));
  }
  for (let a = 0; a < 72; a++) sal.push(p(radio * Math.sin(a * 5 * RAD), radio * Math.cos(a * 5 * RAD), []));
  return sal;
}

/** Puntos a lo largo del track y a un kilómetro a cada lado. */
export function centrosTrack(puntos) {
  const sal = [];
  let u = null;
  for (const [la, lo] of puntos) {
    if (u && distanciaRumbo(u[0], u[1], la, lo).d < 400) continue;
    u = [la, lo];
    const p = proyector(la, lo);
    sal.push(u);
    for (let a = 0; a < 8; a++) sal.push(p(1000 * Math.sin(a * 45 * RAD), 1000 * Math.cos(a * 45 * RAD), []));
  }
  return sal;
}

/** Todo lo que se pedirá desde esos puntos: lista de [tipo, url, datos]. */
export function contenido(centros, { mapa, alcance, fino }, indiceNombres) {
  const m = new Map();
  const pon = (tipo, url, x) => { if (!m.has(url)) m.set(url, [tipo, url, x]); };
  const vistos = new Set();
  for (const [lat, lon] of centros) {
    for (const p of planes(lat, lon, alcance)) {
      const k = `${p.z},${p.x0},${p.y0},${p.nx},${p.ny}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) pon('elevacion', urlElevacion(p.z, p.x0 + i, p.y0 + j));
    }
    for (const [f, c] of casillas(lat, lon, R_IGN, LADO_IGN)) pon('ign', urlIGN(f, c));
    if (fino) for (const [f, c] of casillas(lat, lon, R_FINO, LADO_FINO)) pon('fino', urlFino(f, c));
    for (const [f, c] of casillas(lat, lon, R_RIOS_ZONA, LADO_RIOS)) pon('rios', urlRios(f, c), [f, c]);
    for (const [f, c] of casillas(lat, lon, alcance, CELDA)) if (indiceNombres.has(`${f}_${c}`)) pon('nombres', urlNombres(`${f}_${c}.json`));
    for (const v of ventanas(lat, lon, ZOOMS_ALUDES)) {
      const k = `a${v.z},${v.x0},${v.y0}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      for (let j = 0; j < v.lado; j++) for (let i = 0; i < v.lado; i++) {
        const u = urlAludes(v.z, v.x0 + i, v.y0 + j);
        if (u) pon('aludes', u);
      }
    }
    if (mapa) for (const v of ventanas(lat, lon)) {
      const k = `m${v.z},${v.x0},${v.y0}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      for (let j = 0; j < v.lado; j++) for (let i = 0; i < v.lado; i++) pon('mapa', urlMapa(v.z, v.x0 + i, v.y0 + j));
    }
  }
  // Primero lo imprescindible: si se interrumpe, queda lo más útil.
  const orden = ['elevacion', 'nombres', 'ign', 'rios', 'aludes', 'fino', 'mapa'];
  return [...m.values()].sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]));
}

export const estima = lista => Math.round(lista.reduce((s, [t]) => s + PESO[t], 0));

export async function lista() {
  if (!conCaches) return [];
  const sal = [];
  for (const k of await caches.keys()) {
    if (!k.startsWith(PREFIJO)) continue;
    const r = await (await caches.open(k)).match(FICHA);
    if (r) sal.push(await r.json());
    else await caches.delete(k);
  }
  return sal.sort((a, b) => b.fecha - a.fecha);
}

export const borra = id => caches.delete(PREFIJO + id);

const espera = ms => new Promise(s => setTimeout(s, ms));

/**
 * Descarga una zona, o completa una empezada. «ficha» lleva {id, nombre, centros, opciones}.
 * Devuelve la ficha con lo que haya faltado.
 */
export async function descarga(ficha, indiceNombres, { avisa = () => {}, senal } = {}) {
  const cache = await caches.open(PREFIJO + ficha.id);
  const cosas = contenido(ficha.centros, ficha.opciones, indiceNombres), cola = [...cosas];
  let hechas = 0, bytes = 0, fatal = null;
  const faltan = {};
  const anota = estado => cache.put(FICHA, new Response(JSON.stringify({ ...ficha, ...estado })));
  await anota({ faltan: { todo: cosas.length }, bytes: ficha.bytes || 0 });

  const trabaja = async ([tipo, url, x]) => {
    const ya = await cache.match(url, { ignoreVary: true });
    if (ya) { bytes += (await ya.blob()).size; return; }
    // Puede estar ya en otra zona: se copia, para poder borrar cualquiera de las dos.
    let datos = await guardado(url).then(r => r?.blob()), esp = tipo === 'rios' ? 3000 : 800;
    for (let i = 0; !datos; i++) {
      try {
        datos = tipo === 'rios' ? new Blob([JSON.stringify(await pideRios(...x))], { type: 'application/json' })
          : await (await deRed(url, 40000)).blob();
      } catch (e) {
        if (i === 3 || senal?.aborted || navigator.onLine === false) throw e;
        await espera(esp); esp *= 2.5;
      }
    }
    try { await cache.put(url, new Response(datos, { headers: { 'content-type': datos.type } })); } catch (e) {
      fatal = 'No queda espacio en el móvil para esta zona'; throw e;
    }
    bytes += datos.size;
  };
  const obrero = async () => {
    for (let c; !fatal && !senal?.aborted && (c = cola.shift());) {
      try { await trabaja(c); } catch { faltan[c[0]] = (faltan[c[0]] || 0) + 1; }
      avisa(++hechas, cosas.length, bytes);
    }
  };
  await Promise.all(Array.from({ length: 6 }, obrero));
  for (const [t] of cola) faltan[t] = (faltan[t] || 0) + 1;
  const estado = { faltan, bytes, fecha: Date.now() };
  try { await anota(estado); } catch { /* sin espacio ni para la ficha: queda la inicial, incompleta */ }
  if (fatal) throw new Error(fatal);
  return { ...ficha, ...estado };
}
