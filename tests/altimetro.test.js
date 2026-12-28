import test from 'node:test';
import assert from 'node:assert/strict';
import { Desnivel, marcasAltitud } from '../js/altimetro.js';
import { Track } from '../js/track.js';

const perfil = pts => new Track({ nombre: '', puntos: pts.map(([d, h], i) => [42 + d / 111195, 0, h, i ? 0 : 1]) });
/** Puntos cada 20 m entre las cotas dadas. */
const recorre = (...cotas) => { const p = []; for (let i = 1; i < cotas.length; i++) for (let k = 0; k < 50; k++) p.push([(i - 1) * 1000 + k * 20, cotas[i - 1] + (cotas[i] - cotas[i - 1]) * k / 50]); return p; };

test('la siguiente cota es el próximo alto o bajo del track', () => {
  const t = perfil(recorre(1000, 1300, 1290, 1500, 1200, 1400));
  const a = t.siguiente(200); // los 10 m de bajada intermedia no cuentan
  assert.equal(a.tipo, 'alto');
  assert.ok(Math.abs(a.h - 1500) < 8 && Math.abs(a.desnivel - 440) < 10 && Math.abs(a.d - 2800) < 60, JSON.stringify(a));
  const b = t.siguiente(3300);
  assert.equal(b.tipo, 'bajo');
  assert.ok(Math.abs(b.h - 1200) < 8 && b.desnivel < -190);
  const c = t.siguiente(4500);
  assert.ok(c.tipo !== 'bajo' && c.desnivel > 80);
  assert.equal(t.siguiente(t.largo), null);
});

test('el desnivel andado ignora el ruido y los cambios de fuente', () => {
  const d = new Desnivel();
  for (const h of [1000, 1006, 998, 1005, 1050, 1100, 1096, 1020]) d.anota(h, true);
  assert.deepEqual([d.sube, d.baja], [100, 80]);
  d.anota(1060, false); d.anota(1075, false);
  assert.deepEqual([d.sube, d.baja], [115, 80]);
});

test('la regla coloca las altitudes mayores arriba', () => {
  const l = marcasAltitud(2423, 240);
  assert.equal(l.find(m => m.m === 2450).y, -27);
  assert.ok(l.every(m => Math.abs(m.y) <= 120) && l.find(m => m.m === 2400).texto === '2.400');
});
