import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASES, INICIAL, claseFWI, pasoFWI, serieFWI } from '../js/incendio.js';
import { aAltitud, componentes, horaria } from '../js/meteo.js';
import { Velocidad } from '../js/velocidad.js';
import { textoComponentes } from '../js/panelmeteo.js';

// Primeros días de la tabla de comprobación publicada por Van Wagner y Pickett (1985): t, h, v, r y resultados.
test('FWI: coincide con la tabla de referencia', () => {
  const dias = [[17, 42, 25, 0, 87.7, 8.5, 19.0, 10.9, 8.5, 10.1], [20, 21, 25, 2.4, 86.2, 10.4, 23.6, 8.8, 10.4, 9.3], [8.5, 40, 17, 0, 87.0, 11.8, 26.1, 6.5, 11.7, 7.6],
    [6.5, 25, 6, 0, 88.8, 13.2, 28.2, 4.9, 13.1, 6.2], [13, 34, 24, 0, 89.1, 15.4, 31.5, 12.6, 15.3, 14.8]];
  let e = INICIAL;
  for (const [t, h, v, r, ...q] of dias) {
    e = pasoFWI(e, { t, h, v, r, mes: 3 });
    ['ffmc', 'dmc', 'dc', 'isi', 'bui', 'fwi'].forEach((k, i) => assert.ok(Math.abs(e[k] - q[i]) < 0.11, `${t} ${k} ${e[k]} ${q[i]}`));
  }
});

test('FWI: serie de verano seco, lluvia y huecos', () => {
  const N = 24 * 60, t0 = Date.UTC(2026, 6, 1) / 1000, lleno = x => Array(N).fill(x);
  const p = { time: lleno(0).map((_, i) => t0 + i * 3600), temperature_2m: lleno(33), relative_humidity_2m: lleno(20), wind_speed_10m: lleno(20), precipitation: lleno(0) };
  const s = serieFWI(p);
  assert.equal(s.length, 59);
  assert.equal(CLASES[claseFWI(s.at(-1).fwi)], 'extremo');
  p.temperature_2m[24 * 30 + 12] = null;
  assert.equal(serieFWI(p).length, 58);
  p.precipitation.fill(3, N - 24); p.temperature_2m.fill(18, N - 24); p.relative_humidity_2m.fill(85, N - 24);
  assert.ok(claseFWI(serieFWI(p).at(-1).fwi) <= 1);
  assert.deepEqual([0, 5.2, 15, 21.3, 40, 80].map(claseFWI), [0, 1, 2, 3, 4, 5]);
});

test('temperatura según la altitud', () => {
  assert.equal(aAltitud(10, 1000, 2000), 3.5);
  assert.equal(aAltitud(10, null, 2000), 10);
});

test('velocidad: del sensor, por posiciones, parado y caducada', () => {
  const v = new Velocidad(), c = (lat, speed) => ({ latitude: lat, longitude: 0, accuracy: 5, speed });
  v.anota(c(42, 1), 1000);
  assert.equal(v.texto(1500), '3,6 km/h');
  assert.equal(v.texto(20000), '');
  const p = new Velocidad(); // 1,11 m/s hacia el norte sin dato del sensor
  for (let s = 0; s <= 40; s++) p.anota(c(42 + s * 1e-5, null), s * 1000);
  assert.match(p.texto(40000), /^(3,9|4|4,0) km\/h$/);
  const q = new Velocidad(); // el baile del GPS no es marcha
  for (let s = 0; s <= 40; s++) q.anota(c(42 + (s % 2) * 2e-5, null), s * 1000);
  assert.equal(q.texto(40000), '0 km/h');
});

test('componentes del viento según hacia dónde se mira', () => {
  const t = (v, d, r) => textoComponentes(componentes(v, d, r));
  assert.equal(t(20, 0, 0), 'cara 20');
  assert.equal(t(20, 180, 0), 'cola 20');
  assert.equal(t(20, 90, 0), 'dcha 20');
  assert.equal(t(20, 350, 80), 'izq 20');
  assert.equal(t(20, 45, 0), 'cara 14 · dcha 14');
  assert.equal(horaria({ time: [0, 3600], d: [350, 10] }, 'd', 3500), 350);
});
