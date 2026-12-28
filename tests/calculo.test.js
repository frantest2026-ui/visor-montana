import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { caida, diferencia, distanciaRumbo, proyector, teselaX, teselaY, RAD } from '../js/geo.js';
import { leePNG, leeTerrarium } from '../js/png.js';
import { Elevacion, construyeMalla, N_AZ } from '../js/terreno.js';
import { baseDesdeAngulos, baseMirando, corrige, elevacionDe, ladeoDe, rumboDe, Orientacion } from '../js/orientacion.js';

const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} ≠ ${b} (±${tol})`);
const angulo = (a, b, tol, m) => cerca(diferencia(a, b), 0, tol, m);

test('curvatura con refracción', () => {
  cerca(caida(10000), 6.83, 0.02);
  cerca(caida(60000), 245.8, 0.5);
});

test('proyector coherente con la distancia y el rumbo', () => {
  const p = proyector(42, -1);
  for (const az of [0, 45, 90, 200, 300]) {
    const [la, lo] = p(50000 * Math.sin(az * RAD), 50000 * Math.cos(az * RAD), []);
    const r = distanciaRumbo(42, -1, la, lo);
    cerca(r.d, 50000, 200); // esfera frente a elipsoide
    angulo(r.rumbo, az, 0.2);
  }
});

function png(ancho, alto, filtros, pix) {
  const fila = ancho * 3, crudo = [];
  for (let y = 0; y < alto; y++) {
    const f = filtros[y]; crudo.push(f);
    for (let i = 0; i < fila; i++) {
      const v = pix[y * fila + i], a = i >= 3 ? pix[y * fila + i - 3] : 0, b = y ? pix[(y - 1) * fila + i] : 0;
      const c = i >= 3 && y ? pix[(y - 1) * fila + i - 3] : 0;
      const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      crudo.push((v - pred) & 255);
    }
  }
  const trozo = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(ancho); ih.writeUInt32BE(alto, 4); ih[8] = 8; ih[9] = 2;
  const b = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ih),
    trozo('IDAT', deflateSync(Buffer.from(crudo))), trozo('IEND', Buffer.alloc(0))]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('PNG con los cinco filtros', async () => {
  const pix = Uint8Array.from({ length: 7 * 5 * 3 }, (_, i) => (i * 73 + (i >> 3) * 31) & 255);
  assert.deepEqual((await leePNG(png(7, 5, [0, 1, 2, 3, 4], pix))).pix, pix);
});

test('Terrarium: altitud y mar', async () => {
  const h = await leeTerrarium(png(2, 1, [0], [137, 124, 128, 127, 0, 0]));
  cerca(h[0], 137 * 256 + 124.5 - 32768, 1e-3);
  assert.equal(h[1], 0);
});

/** Elevación inventada a partir de una función de latitud y longitud. */
function inventada(fn) {
  return new Elevacion(async (z, x, y) => {
    const t = new Float32Array(65536);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const lon = (x + (i + 0.5) / 256) / 2 ** z * 360 - 180;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + 0.5) / 256) / 2 ** z))) / RAD;
      t[j * 256 + i] = fn(lat, lon);
    }
    return t;
  });
}

test('una montaña aparece en su rumbo y a su altura', async () => {
  const [mLat, mLon] = proyector(42, -1)(10000, 0, []); // 10 km al este
  const e = inventada((la, lo) => 500 + 1500 * Math.exp(-((distanciaRumbo(la, lo, mLat, mLon).d / 1500) ** 2)));
  await e.carga(42, -1, 30000);
  const m = construyeMalla(e, { lat: 42, lon: -1, alcance: 30000, alturaOjo: 2 });
  cerca(m.suelo, 500, 0.1);
  const a = m.horizonte.indexOf(Math.max(...m.horizonte));
  angulo(a * 360 / N_AZ, 90, 0.3);
  cerca(m.horizonte[a], (1500 - 2 - caida(10000)) / 10000, 0.002);
  const alto = m.etiquetas.find(x => x.tipo === 'alto');
  // Desde abajo se ve el punto de tangencia, unos 110 m antes de la cumbre.
  cerca(alto.d, 9890, 60); cerca(alto.h, 2000, 30);
  // Al oeste, llanura: el horizonte queda algo por debajo de la horizontal.
  assert.ok(m.horizonte[N_AZ * 3 / 4] < 0);
});

test('lo oculto no recibe altitud', async () => {
  // Muro de 1.000 m a 5 km al norte y cerro de 600 m a 12 km detrás.
  const [w] = proyector(42, -1)(0, 5000, []), [c, cl] = proyector(42, -1)(0, 12000, []);
  const e = inventada((la, lo) => 300 + Math.max(0, 1000 - Math.abs(la - w) * 111000)
    + Math.max(0, 600 - distanciaRumbo(la, lo, c, cl).d / 2));
  await e.carga(42, -1, 30000);
  const m = construyeMalla(e, { lat: 42, lon: -1, alcance: 30000, alturaOjo: 2 });
  assert.ok(m.etiquetas.length > 0);
  for (const t of m.etiquetas) assert.ok(!(t.p[2] < -5300 && Math.abs(t.p[0]) < 3000), `visible tras el muro: ${t.d}`);
});

test('sin datos se informa del fallo', async () => {
  const e = new Elevacion(async () => { throw new Error('sin red'); });
  const r = await e.carga(42, -1, 8000);
  assert.equal(r.fallos, r.total);
  assert.throws(() => construyeMalla(e, { lat: 42, lon: -1, alcance: 8000, alturaOjo: 2 }), /No hay datos/);
});

test('teselas conocidas', () => {
  assert.equal(Math.floor(teselaX(-3.956, 12)), 2002);
  assert.equal(Math.floor(teselaY(40.85, 12)), 1537);
});

test('orientación: vertical mirando al norte, este y horizontal', () => {
  const n = baseDesdeAngulos(0, 90, 0);
  angulo(rumboDe(n), 0, 1e-6); cerca(elevacionDe(n), 0, 1e-6); cerca(n.up[1], 1, 1e-9);
  angulo(rumboDe(baseDesdeAngulos(270, 90, 0)), 90, 1e-6);
  cerca(elevacionDe(baseDesdeAngulos(0, 60, 0)), -30, 1e-6);
  cerca(elevacionDe(baseDesdeAngulos(0, 110, 0)), 20, 1e-6);
  // Apaisado, con el borde superior hacia la izquierda: el horizonte sigue recto.
  const l = baseDesdeAngulos(0, 0, -90, 90);
  cerca(l.up[1], 1, 1e-9); cerca(ladeoDe(l), 0, 1e-6);
  const l2 = baseDesdeAngulos(0, 0, 90, -90);
  cerca(l2.up[1], 1, 1e-9);
});

test('correcciones manuales en el sentido esperado', () => {
  const b = corrige(baseMirando(350, 5), 20, 3);
  angulo(rumboDe(b), 10, 1e-6); cerca(elevacionDe(b), 8, 1e-6); cerca(ladeoDe(b), 0, 1e-6);
  cerca(b.up[1] * b.up[1] + b.fwd[1] * b.fwd[1], 1, 1e-9);
});

test('iPhone: la brújula fija el norte y el ajuste manual lo respeta', () => {
  const o = new Orientacion();
  // El norte propio del móvil está girado 40°; mira al rumbo real 100 con la cámara 20° hacia abajo.
  const ev = (rumbo, beta, brujula = rumbo) => ({ alpha: 360 - rumbo + 40, beta, gamma: 0, webkitCompassHeading: brujula, webkitCompassAccuracy: 10 });
  // Primera lectura con la cámara hacia arriba y el rumbo invertido: provisional.
  o.relativo(ev(100, 100, 280), 0, 0);
  assert.equal(o.fino, false);
  for (let t = 20; t < 6000; t += 20) o.relativo(ev(100, 70), 0, t);
  assert.equal(o.fino, true);
  angulo(rumboDe(o.actual()), 100, 0.1);
  o.fijo = true;
  for (let t = 6000; t < 30000; t += 20) o.relativo(ev(100, 70, 130), 0, t);
  angulo(rumboDe(o.actual()), 100, 0.1);
});

test('Android: con y sin evento relativo', () => {
  const o = new Orientacion();
  for (let t = 0; t < 8000; t += 20) {
    o.relativo({ alpha: 50, beta: 80, gamma: 0 }, 0, t);
    o.absoluto({ alpha: 300, beta: 80, gamma: 0 }, 0, t);
  }
  angulo(rumboDe(o.actual()), 60, 0.2);
  const s = new Orientacion();
  s.absoluto({ alpha: 300, beta: 80, gamma: 0 }, 0, 0);
  angulo(rumboDe(s.actual()), 60, 1e-6);
});
