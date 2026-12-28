// Terreno de aludes. Tres cosas distintas que nunca se mezclan: la pendiente, que se calcula;
// la cartografía oficial, que solo existe en Cataluña; y el boletín, que se consulta fuera.
// Ninguna permite decir que un sitio es seguro.
import { distanciaRumbo } from './geo.js';

export const TRAMOS = [30, 35, 40, 45];   // grados en que empieza cada tramo
export const R_PENDIENTE = 8000;          // m: más lejos, el relieve es demasiado basto
export const PASO_TRACK = 25;             // m entre muestras de pendiente del track

/** Tramo de pendiente: 0 (30-35°) a 3 (más de 45°), o -1. */
export const tramoDe = g => { let t = -1; while (t < 3 && g >= TRAMOS[t + 1]) t++; return t; };

/** Metros de track con 30° o más, y metros de los que se conoce la pendiente. */
export function resumenTrack(pend) {
  let conocido = 0, inclinado = 0, max = 0;
  for (const g of pend) if (g === g) { conocido += PASO_TRACK; if (g >= 30) inclinado += PASO_TRACK; if (g > max) max = g; }
  return { conocido, inclinado, max };
}

// Mitad norte de Cataluña, simplificada a unos 600 m (límites del IGN, a través de es-atlas).
const CATALUNA = [[41.602,0.428],[41.623,0.347],[41.632,0.358],[41.663,0.327],[41.682,0.329],[41.741,0.385],[41.732,0.396],[41.757,0.401],[41.766,0.471],[41.802,0.484],[41.821,0.511],[41.82,0.543],[41.854,0.558],[41.85,0.581],[41.863,0.581],[41.871,0.608],[41.884,0.592],[41.923,0.603],[41.933,0.563],[41.97,0.592],[41.96,0.605],[41.993,0.623],[42.002,0.657],[42.015,0.664],[42.026,0.653],[42.106,0.7],[42.151,0.695],[42.162,0.713],[42.172,0.698],[42.224,0.713],[42.254,0.736],[42.301,0.745],[42.322,0.765],[42.327,0.743],[42.337,0.74],[42.351,0.772],[42.366,0.722],[42.385,0.747],[42.405,0.727],[42.414,0.736],[42.435,0.711],[42.487,0.691],[42.487,0.713],[42.505,0.734],[42.513,0.72],[42.565,0.756],[42.611,0.767],[42.629,0.698],[42.658,0.695],[42.691,0.659],[42.691,0.675],[42.708,0.682],[42.765,0.65],[42.776,0.666],[42.786,0.65],[42.805,0.671],[42.838,0.659],[42.855,0.677],[42.862,0.709],[42.836,0.781],[42.841,0.801],[42.826,0.857],[42.789,0.932],[42.805,0.961],[42.787,0.983],[42.783,1.073],[42.771,1.109],[42.75,1.132],[42.728,1.134],[42.708,1.166],[42.728,1.228],[42.715,1.253],[42.72,1.357],[42.703,1.35],[42.686,1.39],[42.668,1.388],[42.655,1.413],[42.595,1.44],[42.582,1.426],[42.573,1.444],[42.535,1.413],[42.539,1.453],[42.51,1.469],[42.482,1.42],[42.476,1.442],[42.437,1.453],[42.432,1.552],[42.455,1.557],[42.45,1.582],[42.468,1.6],[42.468,1.658],[42.493,1.663],[42.49,1.703],[42.505,1.726],[42.492,1.73],[42.49,1.804],[42.477,1.843],[42.451,1.883],[42.447,1.917],[42.455,1.932],[42.374,1.971],[42.346,2.016],[42.356,2.025],[42.364,2.088],[42.374,2.09],[42.384,2.117],[42.413,2.128],[42.426,2.169],[42.417,2.207],[42.438,2.256],[42.429,2.306],[42.403,2.362],[42.395,2.432],[42.377,2.434],[42.371,2.454],[42.34,2.484],[42.333,2.542],[42.358,2.562],[42.342,2.675],[42.388,2.654],[42.388,2.672],[42.406,2.679],[42.421,2.717],[42.426,2.756],[42.411,2.771],[42.419,2.798],[42.459,2.839],[42.455,2.861],[42.468,2.87],[42.456,2.918],[42.482,2.947],[42.466,2.967],[42.474,3.041],[42.426,3.086],[42.438,3.12],[42.429,3.16],[42.416,3.172],[42.395,3.154],[42.39,3.167],[42.379,3.156],[42.361,3.163],[42.335,3.196],[42.346,3.203],[42.351,3.228],[42.33,3.25],[42.34,3.262],[42.327,3.307],[42.317,3.311],[42.28,3.277],[42.267,3.289],[42.253,3.28],[42.251,3.23],[42.233,3.217],[42.246,3.181],[42.264,3.169],[42.248,3.136],[42.206,3.111],[42.132,3.122],[42.112,3.176],[42.07,3.208],[42.02,3.194],[41.951,3.232],[41.942,3.217],[41.891,3.203],[41.888,3.183],[41.868,3.178],[41.846,3.134],[41.846,3.104],[41.82,3.071],[41.779,3.044],[41.76,2.981],[41.716,2.936],[41.689,2.821],[41.647,2.769],[41.629,2.72]];

/** Si hay cartografía oficial de aludes para este punto. */
export function conCartografia(lat, lon) {
  let dentro = false;
  for (let i = 0, j = CATALUNA.length - 1; i < CATALUNA.length; j = i++) {
    const [a, b] = CATALUNA[i], [c, d] = CATALUNA[j];
    if ((a > lat) !== (c > lat) && lon < (d - b) * (lat - a) / (c - a) + b) dentro = !dentro;
  }
  return dentro;
}

// Recuadro con zonas cartografiadas: fuera no se pide nada.
const DATOS = { s: 41.9, n: 42.9, o: 0.6, e: 2.65 };
export const ZOOMS_ALUDES = [14, 12];
const MUNDO = 20037508.342789244;
/** Imagen del ICGC para una tesela, o null si allí no hay cartografía. */
export function urlAludes(z, x, y) {
  const lado = 2 ** z, lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / lado))) * 180 / Math.PI, lon = v => v / lado * 360 - 180;
  if (lon(x + 1) < DATOS.o || lon(x) > DATOS.e || lat(y) < DATOS.s || lat(y + 1) > DATOS.n) return null;
  const m = v => (v / lado * 2 - 1) * MUNDO;
  return 'https://geoserveis.ide.cat/servei/catalunya/inspire-zones-riscos-naturals/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=NZ.SnowAvalanche&STYLES='
    + `&CRS=EPSG:3857&BBOX=${[m(x), -m(y + 1), m(x + 1), -m(y)].map(v => v.toFixed(2)).join(',')}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE`;
}

const AEMET = { n: 'AEMET', u: 'https://www.aemet.es/es/eltiempo/prediccion/montana/boletin_peligro_aludes' };
const ICGC = { n: 'ICGC, Cataluña', u: 'https://www.icgc.cat/en/Citizens/Explore-Catalonia/Avalanches/Avalanche-Danger-Bulletin-BPA' };
const ARAN = { n: 'Val d’Aran', u: 'https://lauegi.conselharan.org/' };
const ARAGON = { n: 'Aragón', u: 'https://aludes.aragon.es/' };
/** Boletines de peligro de aludes, primero el de la zona. */
export function boletines(lat, lon) {
  if (conCartografia(lat, lon)) return distanciaRumbo(lat, lon, 42.73, 0.83).d < 22000 ? [ARAN, ICGC, AEMET] : [ICGC, AEMET];
  return lat > 42.3 && lon > -0.95 && lon < 0.8 ? [ARAGON, AEMET, ICGC] : [AEMET];
}
