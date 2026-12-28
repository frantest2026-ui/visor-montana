import test from 'node:test';
import assert from 'node:assert/strict';
import { ALTO, ANCHO, CASILLAS, bandas, encajePlano, gradoArriba, gradoEn, gradoTrack, leeCaaml, planoRegiones, leeIcgc, peligrosDeTexto, regionDe, tablaGrados, tramoAltitud, vigente } from '../js/boletin.js';
import { REGIONES } from '../js/regiones.js';

const T = Date.parse('2026-12-28T12:00:00Z'), H = 3600000, iso = t => new Date(t).toISOString();
const caaml = (ids, ratings, ini = T - 5 * H, fin = T + 5 * H, problemas = []) => ({ bulletins: [{ regions: ids.map(regionID => ({ regionID })),
  publicationTime: iso(ini - H), validTime: { startTime: iso(ini), endTime: iso(fin) }, dangerRatings: ratings, avalancheProblems: problemas }] });
const dos = [{ mainValue: 'considerable', elevation: { lowerBound: '2200' } }, { mainValue: 'moderate', elevation: { upperBound: '2200' } }];

test('cada sitio cae en la región de su boletín', () => {
  const s = { 'ES-CT-L-01': [42.79, 0.72], 'ES-AR-11': [42.645, -0.03], 'ES-CT-TF': [42.40, 2.13] };
  for (const [id, p] of Object.entries(s)) assert.equal(regionDe(...p)?.id, id);
  // Zona cartografiada junto a la frontera, a 270 m del límite de su región.
  assert.deepEqual([regionDe(42.40721, 2.12971)].map(r => [r.id, r.borde]), [['ES-CT-TF', true]]);
  assert.equal(regionDe(40.85, -3.95), null);
  assert.equal(regionDe(42.85, 1.8), null);
});

test('grado según la altitud, con el mayor en el límite', () => {
  const [b] = leeCaaml(caaml(['ES-CT-L-01'], dos));
  assert.deepEqual([1500, 2199, 2200, 2201, 3000].map(h => gradoEn(b, h)), [2, 2, 3, 3, 3]);
  assert.deepEqual([1500, 2300].map(h => gradoArriba(b, h)), [3, 0]);
  assert.deepEqual(bandas(b).map(x => [x.g, tramoAltitud(x)]), [[3, 'por encima de 2.200 m'], [2, 'por debajo de 2.200 m']]);
  // Si cambia a lo largo del día, vale el mayor; con el límite del bosque, a todas las altitudes.
  const [c] = leeCaaml(caaml(['ES-CT-L-01'], [{ mainValue: 'low', validTimePeriod: 'earlier' }, { mainValue: 'high', validTimePeriod: 'later' }]));
  assert.equal(gradoEn(c, 2000), 4);
  const [d] = leeCaaml(caaml(['ES-CT-L-01'], [{ mainValue: 'high', elevation: { lowerBound: 'treeline' } }, { mainValue: 'low', elevation: { upperBound: 'treeline' } }]));
  assert.equal(gradoEn(d, 1000), 4);
  assert.equal(gradoEn(leeCaaml(caaml(['x'], [{ mainValue: 'no_rating' }]))[0], 2000), 0);
});

test('un boletín caducado o futuro nunca se aplica', () => {
  const v = (a, b) => vigente(leeCaaml(caaml(['ES-CT-L-01'], dos, T + a * H, T + b * H)), 'ES-CT-L-01', T);
  assert.ok(v(-1, 1).b);
  assert.deepEqual([v(-30, -6).motivo, v(2, 26).motivo, vigente([], 'ES-CT-L-01', T).motivo], ['caducado', 'futuro', 'falta']);
  assert.ok(tablaGrados(leeCaaml(caaml(['ES-CT-L-01'], dos, T - 30 * H, T - H)), T).every(x => !x));
  assert.deepEqual(leeCaaml({ otra: 1 }), []); assert.deepEqual(leeCaaml(null), []);
});

test('el plano y la tabla del dibujo coinciden con el cálculo directo', () => {
  const m = planoRegiones(), l = leeCaaml(caaml(['ES-CT-L-01', 'ES-CT-TF'], dos)), t = tablaGrados(l, T);
  let mal = 0, n = 0;
  for (let la = 42.1; la < 42.88; la += 0.013) for (let lo = 0.65; lo < 2.45; lo += 0.017) {
    const [, , x, y] = encajePlano(la, lo), k = m[Math.floor(y * ALTO) * ANCHO + Math.floor(x * ANCHO)], r = regionDe(la, lo);
    n++; if ((k ? REGIONES[k - 1][0] : null) !== (r?.id ?? null)) mal++;
  }
  assert.ok(mal / n < 0.015, `${mal} de ${n}`);
  const k = REGIONES.findIndex(r => r[0] === 'ES-CT-TF') + 1;
  assert.equal(t[k * CASILLAS + 43], 2); assert.equal(t[k * CASILLAS + 44], 3);
});

test('grado a lo largo del track', () => {
  const l = leeCaaml(caaml(['ES-CT-L-01'], dos));
  assert.deepEqual(gradoTrack(l, [[42.79, 0.72], [42.791, 0.72], [42.792, 0.72], [40, -3]], [2000, 2100, 2300, 700], [0, 111, 222, 5000], T), { g: 3, metros: 111, sin: 4778 });
});

test('el ICGC escribe la altitud en el texto', () => {
  const s = (t, a, b) => peligrosDeTexto(t, a, b).map(p => [p.g, p.min, p.max]), T9 = 9999;
  const arriba = [[3, 2200, T9], [2, 0, 2200]], abajo = [[2, 0, 2300], [3, 2300, T9]];
  assert.deepEqual(s('NOTABLE (3) por encima de los 2.200 m. \nLIMITADO (2) en el resto.', '3', '2'), arriba);
  assert.deepEqual(s('Notable (3) por encima de 2.200 m Limitado (2) por debajo', '3', '2'), arriba);
  assert.deepEqual(s('Moderado (3) por encima 2200, Débil (2) por debajo.', '3', '2'), arriba);
  assert.deepEqual(s('LIMITADO (2). \nNOTABLE (3) por encima de 2.200 m.', '2', '3'), [[3, 2200, T9], [2, 0, 2200]]);
  assert.deepEqual(s('LIMITADO (2) por debajo de 2300 m, Notable (3) por encima', '2', '3'), abajo);
  // El grado mayor puede estar abajo.
  assert.deepEqual(s('NOTABLE (3), por encima de los 2.200 m. FUERTE (4), por debajo.', '3', '4'), [[3, 2200, T9], [4, 0, 2200]]);
  assert.deepEqual(s('DÉBIL (1).', '1', null), [[1, 0, T9]]);
});

test('ante un texto que no es solo de altitud vale el grado mayor en todas partes', () => {
  for (const [t, a, b, g] of [
    ['LIMITADO (2) por debajo de 2.300 m.\nNOTABLE (3), por encima, a partir de la tarde.', '2', '3', 3],
    ['DÉBIL (1),\nLIMITADO (2), durante las horas centrales del día por encima de los 2.200 m.', '1', '2', 2],
    ['NOTABLE (3) Dom. sobre 2.200 m y Lun. general.\nLIMITADO (2) Dom. por debajo de 2.200 m', '3', '2', 3],
    ['Notable (3) por encima 2200 m en Aran, sobre 2400 m en Franja N del Pallars, Limitado (2) por debajo', '3', '2', 3],
    ['DÉBIL (1), excepto umbrías por encima de 2.400 m, donde será: LIMITADO (2).', '1', null, 2],
    ['LIMITADO (2), por encima del límite de bosque.\nDÉBIL (1), por debajo', '2', '1', 2],
    ['LIMITADO (2) por encima de 2.200 m. DÉBIL (1) por encima.', '2', '1', 2],
    ['NOTABLE (3)', '3', '4', 4], ['LIMITADO (2), en las Canals del Cadí y por encima del límite del bosque.\nDÉBIL 1, en el resto.', '2', '1', 2],
  ]) assert.deepEqual(peligrosDeTexto(t, a, b).map(p => [p.g, p.min, p.max]), [[g, 0, 9999]], t);
  assert.deepEqual(peligrosDeTexto('', '0', null), []);
});

test('vigencia del ICGC, y Aran con su propio boletín cuando está al día', () => {
  const z = (a, b, g) => ({ id_zona: '1', databutlleti: a, datavalidesabutlleti: b, grau_perill_primari: g, grau_perill_secundari: null, perill_text: '', problems: [] });
  const l = leeIcgc([z('2026-12-26', '2026-12-28', '2'), z('2026-12-28', '2026-12-29', '3')]);
  const en = (d, h, x = l, id = 'ES-CT-L-04') => vigente(x, id, new Date(2026, 11, d, h).getTime()).b?.peligros[0].g;
  assert.deepEqual([en(26, 20), en(27, 1), en(28, 23), en(29, 0), en(29, 23), en(30, 0)], [undefined, 2, 2, 3, 3, undefined]);
  assert.equal(en(28, 12, l, 'ES-CT-L-01'), 2);
  const t = new Date(2026, 11, 28, 12).getTime(), propio = leeCaaml(caaml(['ES-CT-L-01'], [{ mainValue: 'high' }], t - H, t + H));
  assert.equal(en(28, 12, [...l, ...propio], 'ES-CT-L-01'), 4);
  assert.deepEqual(leeIcgc({ error: 1 }), []);
});
