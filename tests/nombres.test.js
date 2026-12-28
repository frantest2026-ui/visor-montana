import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { distanciaRumbo, diferencia, localizador, proyector, teselaX, teselaY, RAD } from '../js/geo.js';
import { Elevacion, construyeMalla, FLOTANTES } from '../js/terreno.js';
import { Nomenclator, leeRios, nombresVisibles } from '../js/nombres.js';
import { origen, LADO } from '../js/mapa.js';

const cerca = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);
const LAT = 42, LON = -1, p = { lat: LAT, lon: LON, alcance: 30000, alturaOjo: 2 };
const en = (e, n) => { const [lat, lon] = proyector(LAT, LON)(e, n, []); return { lat, lon }; };
const cerro = (c, alto, ancho) => (la, lo) => alto * Math.exp(-((distanciaRumbo(la, lo, c.lat, c.lon).d / ancho) ** 2));

async function escena(fn) {
  const e = new Elevacion(async (z, x, y) => {
    const t = new Float32Array(65536);
    for (let j = 0; j < 256; j++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + 0.5) / 256) / 2 ** z))) / RAD;
      for (let i = 0; i < 256; i++) t[j * 256 + i] = fn(lat, (x + (i + 0.5) / 256) / 2 ** z * 360 - 180);
    }
    return t;
  });
  await e.carga(LAT, LON, p.alcance);
  return [e, construyeMalla(e, p)];
}

test('localizador es la inversa del proyector', () => {
  const l = localizador(LAT, LON);
  for (const [e, n] of [[50000, 30000], [-80000, -60000], [10, 0]]) {
    const q = en(e, n), s = l(q.lat, q.lon, []);
    cerca(s[0], e, 0.1); cerca(s[1], n, 0.1);
  }
});

test('se ve la cumbre despejada y no la tapada; el nombre cae en su sitio', async () => {
  const a = en(0, 6000), b = en(0, 14000), c = en(9000, 0);
  const [f, g, h] = [cerro(a, 900, 900), cerro(b, 500, 900), cerro(c, 700, 900)];
  const [e, m] = await escena((la, lo) => 400 + f(la, lo) + g(la, lo) + h(la, lo));
  const v = nombresVisibles(e, m, p, [{ tipo: 'cumbre', n: 'Alta', ...a }, { tipo: 'cumbre', n: 'Tapada', ...b },
    { tipo: 'cumbre', n: 'Este', ...c }, { tipo: 'cumbre', n: 'Antecima', ...en(200, 6000) }, { tipo: 'paso', n: 'Lejano', ...en(-20000, 0) }]);
  const n = v.map(x => x.n);
  assert.ok(n.includes('Alta') && n.includes('Este'));
  assert.ok(!n.includes('Tapada') && !n.includes('Lejano'));
  assert.equal(n[0], 'Alta');
  const este = v.find(x => x.n === 'Este');
  cerca(diferencia(este.az, 90), 0, 0.3); cerca(este.h, 1100, 12); cerca(este.d, 9000, 80);
});

test('ríos: lee nombre y trazado, y solo sitúa lo visible', async () => {
  const q = [en(-3000, 2000), en(3000, 2000), en(-3000, 9000), en(3000, 9000)];
  const xml = '<wfs:FeatureCollection><wfs:member><gn:text>Río Uno o de Arriba</gn:text><gml:posList srsDimension="2">'
    + Array.from({ length: 30 }, (_, i) => `${q[0].lat} ${q[0].lon + (q[1].lon - q[0].lon) * i / 29}`).join(' ')
    + '</gml:posList></wfs:member><wfs:member><gn:text>Río D&apos;Atrás</gn:text><gml:posList>'
    + `${q[2].lat} ${q[2].lon} ${q[3].lat} ${q[3].lon}</gml:posList></wfs:member><wfs:member><x/></wfs:member></wfs:FeatureCollection>`;
  const rios = leeRios(xml);
  assert.deepEqual(rios.map(r => r.n), ['Río Uno', "Río D'Atrás"]);
  assert.ok(rios[0].puntos.length >= 10);
  const muro = en(0, 5000).lat;
  const [e, m] = await escena(la => 300 + Math.max(0, 500 - Math.abs(la - muro) * 111000));
  const n = new Set(nombresVisibles(e, m, p, [], rios).map(x => x.n));
  assert.deepEqual([...n], ['Río Uno']);
});

test('los datos incluidos traen cumbres conocidas en su lugar', async () => {
  const ng = new Nomenclator(async r => JSON.parse(await readFile(new URL('../datos/nombres/' + r, import.meta.url))));
  const busca = async (n, tipo, lat, lon) => {
    const l = (await ng.cerca(lat, lon, 3000)).find(x => x.n === n && x.tipo === tipo);
    assert.ok(l, n);
    assert.ok(distanciaRumbo(lat, lon, l.lat, l.lon).d < 1500, n);
  };
  await busca('Peñalara', 'cumbre', 40.8500, -3.9560);
  await busca('Mulhacén', 'cumbre', 37.0533, -3.3115);
  await busca('Laguna Grande de Peñalara', 'agua', 40.8395, -3.9530);
});

test('el mapa casa con la malla', async () => {
  const [, m] = await escena(() => 100);
  const z = 13, x = teselaX(LON, z), x0 = origen(x);
  assert.ok(x - x0 >= LADO / 2 - 0.5 && x - x0 <= LADO / 2 + 0.5);
  for (const k of [40000, 200000].map(i => i * FLOTANTES)) {
    const q = en(m.vert[k], -m.vert[k + 2]);
    cerca(m.vert[k + 5] * 2 ** z, teselaX(q.lon, z) - x, 0.002);
    cerca(m.vert[k + 6] * 2 ** z, teselaY(q.lat, z) - teselaY(LAT, z), 0.002);
  }
});
