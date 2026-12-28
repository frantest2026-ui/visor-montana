import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { proyector } from '../js/geo.js';
import { centrosCirculo, centrosTrack, contenido } from '../js/zonas.js';
import { casillas } from '../js/almacen.js';
import { planes, uneCasillas, urlElevacion, urlFino, urlIGN, R_FINO, R_IGN, LADO_FINO, LADO_IGN, Elevacion } from '../js/terreno.js';
import { ventanas, url as urlMapa } from '../js/mapa.js';
import { CELDA, LADO_RIOS, urlNombres, urlRios } from '../js/nombres.js';
import { conHuellas } from '../herramientas/version.js';

const indice = new Set(JSON.parse(readFileSync(new URL('../datos/nombres/indice.json', import.meta.url))));
const op = { mapa: true, fino: true, alcance: 50000 };

/** Todo lo que pide el visor desde un punto debe estar en la zona. */
function comprueba(urls, lat, lon) {
  const hace = (u, q) => assert.ok(urls.has(u), `${q} en ${lat}, ${lon}`);
  for (const p of planes(lat, lon, op.alcance)) for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) hace(urlElevacion(p.z, p.x0 + i, p.y0 + j), 'elevación z' + p.z);
  for (const v of ventanas(lat, lon)) for (let j = 0; j < v.lado; j++) for (let i = 0; i < v.lado; i++) hace(urlMapa(v.z, v.x0 + i, v.y0 + j), 'mapa z' + v.z);
  for (const [f, c] of casillas(lat, lon, R_IGN, LADO_IGN)) hace(urlIGN(f, c), 'IGN');
  for (const [f, c] of casillas(lat, lon, R_FINO, LADO_FINO)) hace(urlFino(f, c), 'relieve de 5 m');
  for (const [f, c] of casillas(lat, lon, 8000, LADO_RIOS)) hace(urlRios(f, c), 'ríos');
  for (const [f, c] of casillas(lat, lon, op.alcance, CELDA)) if (indice.has(`${f}_${c}`)) hace(urlNombres(`${f}_${c}.json`), 'nombres');
}

test('una zona circular cubre cualquier punto de dentro', () => {
  const lista = contenido(centrosCirculo(42.65, -0.03, 10000), op, indice), urls = new Set(lista.map(x => x[1]));
  assert.equal(urls.size, lista.length);
  const p = proyector(42.65, -0.03);
  for (let k = 0; k < 300; k++) {
    const r = 9950 * Math.sqrt((k + 0.5) / 300), a = k * 2.399963;
    comprueba(urls, ...p(r * Math.sin(a), r * Math.cos(a), []));
  }
  assert.ok(!contenido(centrosCirculo(42.65, -0.03, 5000), { ...op, mapa: false }, indice).some(x => x[0] === 'mapa'));
});

test('una zona de track cubre el recorrido y sus alrededores', () => {
  const p = proyector(42.6, -0.1), pts = Array.from({ length: 400 }, (_, i) => p(i * 40, 3000 * Math.sin(i / 60), []));
  const urls = new Set(contenido(centrosTrack(pts), op, indice).map(x => x[1]));
  for (let i = 0; i < 400; i += 3) comprueba(urls, ...proyector(...pts[i])(600 * Math.sin(i), 600 * Math.cos(i), []));
});

test('las direcciones del relieve no cambian: son la clave de las zonas ya descargadas', () => {
  const base = 'https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=Elevacion4258_';
  assert.equal(urlIGN(426, -1), base + '25&FORMAT=image/tiff&SUBSET=Lat(42.60000,42.70000)&SUBSET=Long(-0.10000,0.00000)');
  assert.equal(urlFino(2132, -2), base + '5&FORMAT=image/tiff&SUBSET=Lat(42.64000,42.66000)&SUBSET=Long(-0.04000,-0.02000)');
});

test('las casillas del IGN se unen en su sitio', () => {
  const pieza = (f, c, v) => ({ f, c, t: { w: 100, h: 100, m: new Float32Array(10000).fill(v) } });
  const m = uneCasillas([pieza(426, -1, 10), pieza(426, 0, 20), pieza(425, -1, 30)]), e = new Elevacion();
  const en = (la, lo) => e.enNivel(m, la, lo);
  assert.deepEqual([en(42.65, -0.05), en(42.65, 0.05), en(42.55, -0.05), en(42.55, 0.05)], [10, 20, 30, NaN]);
  assert.ok(Math.abs(en(42.65, 0) - 15) < 1e-3);
});

test('sw.js está al día (si falla: node herramientas/version.js)', () => {
  assert.equal(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), conHuellas());
});
