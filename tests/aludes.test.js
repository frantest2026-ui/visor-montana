import test from 'node:test';
import assert from 'node:assert/strict';
import { boletines, conCartografia, resumenTrack, tramoDe, urlAludes } from '../js/aludes.js';
import { Elevacion, FLOTANTES, construyeMalla, pendienteEn } from '../js/terreno.js';
import { pendientesTrack } from '../js/nombres.js';
import { teselaX, teselaY } from '../js/geo.js';

test('tramos de pendiente', () => {
  assert.deepEqual([0, 29.9, 30, 34.9, 35, 40, 44.9, 45, 70, NaN].map(tramoDe), [-1, -1, 0, 0, 1, 2, 2, 3, 3, -1]);
  assert.deepEqual(resumenTrack([NaN, 10, 32, 41, NaN]), { conocido: 75, inclinado: 50, max: 41 });
});

test('solo hay cartografía en Cataluña', () => {
  const si = { Baqueira: [42.70, 0.95], Núria: [42.40, 2.15], Vielha: [42.70, 0.795], Espot: [42.58, 1.09] };
  const no = { Ordesa: [42.65, -0.05], Benasque: [42.60, 0.52], Andorra: [42.51, 1.52], Francia: [42.80, 1.35], Peñalara: [40.85, -3.95], Aneto: [42.631, 0.656] };
  for (const [n, p] of Object.entries(si)) assert.ok(conCartografia(...p), n);
  for (const [n, p] of Object.entries(no)) assert.ok(!conCartografia(...p), n);
  const u = (la, lo) => urlAludes(14, Math.floor(teselaX(lo, 14)), Math.floor(teselaY(la, 14)));
  assert.equal(u(40.85, -3.95), null);
  const [o, s, e, n] = u(42.70, 0.95).match(/BBOX=([^&]+)/)[1].split(',').map(Number);
  const mx = 0.95 * 111319.4908, my = Math.log(Math.tan(Math.PI / 4 + 42.70 * Math.PI / 360)) * 6378137;
  assert.ok(o < mx && mx < e && s < my && my < n && Math.abs(e - o - (n - s)) < 0.1);
});

test('el primer boletín es el de la zona', () => {
  const n = (...p) => boletines(...p)[0].n;
  assert.deepEqual([n(42.70, 0.80), n(42.40, 2.15), n(42.65, -0.05), n(40.85, -3.95)], ['Val d’Aran', 'ICGC, Cataluña', 'Aragón', 'AEMET']);
});

test('la pendiente calculada coincide con la de una ladera conocida', () => {
  for (const grados of [20, 37]) {
    const e = new Elevacion(), t = Math.tan(grados * Math.PI / 180), lat = 42, ky = 111195;
    e.altitud = (la, lo) => 2000 + t * ((la - lat) * ky * 0.6 + lo * ky * Math.cos(lat * Math.PI / 180) * 0.8);
    assert.ok(Math.abs(pendienteEn(e, lat, 0, 0) - grados) < 0.2);
    e.niveles = [];
    const m = construyeMalla(e, { lat, lon: 0, alcance: 10000, alturaOjo: 2, pendiente: true });
    assert.ok(Math.abs(m.pendAqui - grados) < 0.2);
    const g = m.vert[50 * FLOTANTES + 7];
    assert.ok(Math.abs(g - grados) < 0.3, `${g}`);
    const p = pendientesTrack(e, { lat, lon: 0 }, { puntos: [[42, 0], [42.01, 0], [42.2, 0]], dist: [0, 1112, 22239] });
    assert.ok(Math.abs(p[20] - grados) < 0.2 && Number.isNaN(p.at(-1)));
  }
});
