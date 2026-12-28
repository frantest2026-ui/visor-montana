import test from 'node:test';
import assert from 'node:assert/strict';
import { proyector, RAD } from '../js/geo.js';
import { Track, leeGPX } from '../js/track.js';
import { Elevacion, construyeMalla } from '../js/terreno.js';
import { trackEnTerreno, alturasTrack } from '../js/nombres.js';

const cerca = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b} (±${tol})`);
const LAT = 42, LON = -1, pr = proyector(LAT, LON), en = (e, n) => pr(e, n, []);
const recta = (pts, ele = () => null) => {
  const sal = [];
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20);
    for (let i = k > 1 ? 1 : 0; i <= n; i++) sal.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  }
  return new Track({ nombre: 't', puntos: sal.map(([e, n], i) => [...en(e, n), ele(e, n, i), i ? 0 : 1]) });
};

test('GPX: nombre, tramos, altitudes, hitos y rarezas', () => {
  const g = leeGPX(`<?xml version="1.0"?><!-- <trkpt lat="1" lon="1"/> --><gpx xmlns="x"><metadata><name>Meta</name></metadata>
    <wpt lon="-1.0" lat="42.01"><ele>5</ele><name><![CDATA[Fuente & caño]]></name></wpt><wpt lat="1" lon="1"/>
    <trk><desc>uno</desc><name>Ruta &amp; monta&#241;a</name><trkseg>
    <trkpt lat="42.0" lon="-1.0"><ele>100.5</ele><time>x</time></trkpt><trkpt lon='-1.001' lat='42.001'><ele>110</ele></trkpt>
    <trkpt lat="abc" lon="0"/><trkpt lat="42.001" lon="-1.001"/></trkseg>
    <trkseg><trkpt lat="42.1" lon="-1.1"/><trkpt lat="42.101" lon="-1.1"></trkpt></trkseg></trk></gpx>`);
  assert.equal(g.nombre, 'Ruta & montaña');
  assert.deepEqual(g.puntos, [[42, -1, 100.5, 1], [42.001, -1.001, 110, 0], [42.1, -1.1, null, 1], [42.101, -1.1, null, 0]]);
  assert.deepEqual(g.hitos, [{ n: 'Fuente & caño', lat: 42.01, lon: -1 }]);
  cerca(new Track(g).largo, 138.6 + 111.2, 1);
  const r = leeGPX('<gpx:gpx><gpx:rte><gpx:rtept lat="42" lon="-1"/><gpx:rtept lat="42.01" lon="-1"/></gpx:rte></gpx:gpx>');
  assert.equal(r.puntos.length, 2);
  assert.throws(() => leeGPX('<html></html>'), /no parece/);
  assert.throws(() => leeGPX('<gpx><trk></trk></gpx>'), /ningún recorrido/);
});

test('desnivel: cuenta lo real y no el ruido', () => {
  // 5 km: sube 400, baja 150, sube 250, con ±2 m de ruido.
  const h = e => e < 2000 ? e * 0.2 : e < 3000 ? 400 - (e - 2000) * 0.15 : 250 + (e - 3000) * 0.125;
  const t = recta([[0, 0], [5000, 0]], (e, n, i) => 1000 + h(e) + (i % 2 ? 2 : -2));
  let r = t.resta(0);
  cerca(r.sube, 650, 12); cerca(r.baja, 150, 8); cerca(r.d, 5000, 15);
  r = t.resta(2500 * t.largo / 5000);
  cerca(r.sube, 250, 8); cerca(r.baja, 75, 8);
  const i = t.invertido().resta(0);
  cerca(i.sube, 150, 8); cerca(i.baja, 650, 12);
  const llano = recta([[0, 0], [2000, 0]], (e, n, k) => 500 + Math.sin(k * 7) * 2);
  assert.equal(llano.resta(0).sube, 0);
  assert.equal(recta([[0, 0], [100, 0]]).resta(0).sube, null);
});

test('ida y vuelta por el mismo camino: el avance no salta', () => {
  const t = recta([[0, 0], [3000, 0], [0, 0]]);
  const anda = (x, y = 0, p = 10) => t.situa(...en(x, y), p);
  for (let x = 0; x <= 3000; x += 30) cerca(anda(x, (x % 7) - 3).avance, x, 25, 'ida');
  for (let x = 2970; x >= 0; x -= 30) cerca(anda(x, (x % 7) - 3).avance, 6000 - x, 45, 'vuelta');
  // Si se abre a mitad de la vuelta, bastan unos pasos para acertar.
  t.reinicia();
  anda(1500); anda(1460); cerca(anda(1420).avance, 4580, 30);
});

test('desvío: hace falta más de una lectura, indica hacia dónde y se recupera', () => {
  const t = recta([[0, 0], [3000, 0]]), s = (x, y, p = 8) => t.situa(...en(x, y), p);
  let r = s(500, 900);
  assert.equal(r.fuera, false); assert.equal(r.tocado, false); // aún no se ha llegado al track
  cerca(r.desvio, 900, 3); cerca(r.rumbo, 180, 1);
  assert.equal(s(500, 5).tocado, true);
  assert.equal(s(520, 90).fuera, false);
  r = s(540, 100);
  assert.equal(r.fuera, true); cerca(r.rumbo, 180, 1); cerca(r.avance, 500, 5);
  assert.equal(s(560, 35).fuera, true);
  assert.equal(s(560, 10).fuera, false);
  // Con mala precisión no se da por desviado.
  s(600, 90, 60); assert.equal(s(620, 90, 60).fuera, false);
});

async function escena(fn) {
  const e = new Elevacion(async (z, x, y) => {
    const t = new Float32Array(65536);
    for (let j = 0; j < 256; j++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + 0.5) / 256) / 2 ** z))) / RAD;
      for (let i = 0; i < 256; i++) t[j * 256 + i] = fn(lat, (x + (i + 0.5) / 256) / 2 ** z * 360 - 180);
    }
    return t;
  });
  const p = { lat: LAT, lon: LON, alcance: 20000, alturaOjo: 2 };
  await e.carga(LAT, LON, p.alcance);
  return [e, construyeMalla(e, p), p];
}

test('track en el terreno: distingue lo visible de lo tapado', async () => {
  const muro = en(0, 2000)[0];
  const [e, m, p] = await escena(la => 500 + Math.max(0, 200 - Math.abs(la - muro) * 111000));
  const t = recta([[0, -50], [0, 6000]]);
  t.hitos = [{ n: 'Refugio', lat: en(0, 1000)[0], lon: LON }];
  const { linea, senales } = trackEnTerreno(e, m, p, t);
  let ant = -1;
  for (let i = 0; i < linea.length; i += 6) {
    const n = -linea[i + 2];
    if (n > -50 && n < 1950) assert.equal(linea[i + 4], 1, `visible a ${n}`);
    if (n > 2150) assert.equal(linea[i + 4], 0, `tapado a ${n}`);
    if (Math.hypot(linea[i], n) < 100) assert.ok(linea[i + 1] <= 0);
    assert.ok(linea[i + 3] >= ant); ant = linea[i + 3];
  }
  assert.deepEqual(senales.map(s => [s.n, s.tapado]), [['Inicio', false], ['Final', true], ['Refugio', false]]);
  const h = alturasTrack(e, p, t.puntos);
  t.ponAlturas(h);
  // El suavizado contra el ruido recorta algo una cresta tan afilada.
  cerca(t.resta(0).sube, 190, 12); cerca(t.resta(0).baja, 190, 12);
  assert.equal(alturasTrack(e, p, [[...en(0, 0)], [...en(0, 90000)]]), null);
});
