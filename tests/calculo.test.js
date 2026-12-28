import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { caida, diferencia, distanciaRumbo, proyector, teselaX, teselaY, RAD } from '../js/geo.js';
import { leePNG, leeTerrarium } from '../js/png.js';
import { leeGeoTIFF } from '../js/tiff.js';
import { FLOTANTES, Elevacion, construyeMalla, suaviza, N_AZ } from '../js/terreno.js';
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

test('iPhone: tras un corte de los sensores se vuelve a tomar el norte', () => {
  const ev = (rumbo, cero) => ({ alpha: 360 - rumbo + cero, beta: 70, gamma: 0, webkitCompassHeading: rumbo, webkitCompassAccuracy: 10 });
  const pasa = (o, cero, desde) => { for (let t = desde; t < desde + 3000; t += 20) o.relativo(ev(100, cero), 0, t); };
  for (const fijo of [false, true]) {
    const o = new Orientacion();
    pasa(o, 40, 0); o.fijo = fijo;
    pasa(o, 160, 20000);
    angulo(rumboDe(o.actual()), 100, 0.1);
    assert.equal(o.fijo, false);
  }
  // Si la referencia no ha cambiado, el ajuste manual se conserva.
  const o = new Orientacion();
  pasa(o, 40, 0); o.fijo = true; pasa(o, 40, 20000);
  assert.equal(o.fijo, true);
  // Una lectura inválida no lo estropea.
  o.relativo({ alpha: NaN, beta: 70, gamma: 0 }, 0, 23100);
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

/** GeoTIFF como los del IGN: 16 bits con signo, una fila por tira. */
function tiff(ancho, alto, oeste, norte, paso, valores) {
  const n = 9, extra = 8 + 2 + n * 12 + 4, datos = extra + alto * 8 + 72, b = Buffer.alloc(datos + ancho * alto * 2);
  b.write('II'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(n, 8);
  const esc = extra + alto * 8;
  [[256, 3, 1, ancho], [257, 3, 1, alto], [258, 3, 1, 16], [259, 3, 1, 1], [273, 4, alto, extra],
    [279, 4, alto, extra + alto * 4], [339, 3, 1, 2], [33550, 12, 3, esc], [33922, 12, 6, esc + 24]].forEach(([t, ty, c, v], i) => {
    const p = 10 + i * 12;
    b.writeUInt16LE(t, p); b.writeUInt16LE(ty, p + 2); b.writeUInt32LE(c, p + 4); b.writeUInt32LE(v, p + 8);
  });
  for (let f = 0; f < alto; f++) { b.writeUInt32LE(datos + f * ancho * 2, extra + f * 4); b.writeUInt32LE(ancho * 2, extra + alto * 4 + f * 4); }
  [paso, paso, 0, 0, 0, 0, oeste, norte, 0].forEach((x, i) => b.writeDoubleLE(x, esc + i * 8));
  valores.forEach((x, i) => b.writeInt16LE(x, datos + i * 2));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('GeoTIFF: valores, posición y huecos', () => {
  const t = leeGeoTIFF(tiff(3, 2, -4, 41, 0.5, [100, 200, 0, 300, 400, -3]));
  assert.deepEqual([...t.m], [100, 200, NaN, 300, 400, 0]);
  const v = new Elevacion().enNivel(t, 40.5, -3.5); // centro de las cuatro primeras celdas
  cerca(v, 250, 1e-6);
});

test('la elevación oficial manda cerca, y los huecos caen en la reserva', async () => {
  const e = inventada(() => 500);
  e.bajaIGN = async (s, n, o, es) => {
    const w = 200, dx = (es - o) / w, dy = (n - s) / w;
    // Mitad este sin dato, como al otro lado de la frontera.
    return { w, h: w, dx, dy, oeste: o, norte: n, m: Float32Array.from({ length: w * w }, (_, i) => i % w > 150 ? NaN : 600) };
  };
  await e.carga(42, -1, 20000);
  const p = { lat: 42, lon: -1, alcance: 20000, alturaOjo: 2 };
  assert.equal(construyeMalla(e, p).suelo, 500);
  await e.cargaOficial(42, -1);
  const m = construyeMalla(e, p);
  assert.equal(m.oficial, true); assert.equal(m.suelo, 600);
  cerca(e.altitud(42, -0.93, 6000), 500, 1e-3);
  cerca(e.altitud(42, -1.2, 16000), 500, 1e-3);
  assert.equal(e.tieneOficial(42.05, -1), false);
});

test('el relieve de 5 m manda en lo inmediato y solo baja casillas nuevas', async () => {
  const e = inventada(() => 500), pedidas = [];
  let falla = false;
  e.baja5 = async (f, c) => {
    pedidas.push(`${f}_${c}`);
    if (falla) throw new Error('sin red');
    return { w: 100, h: 100, m: new Float32Array(10000).fill(620) };
  };
  await e.carga(42.01, -1.01, 20000);
  const p = { lat: 42.01, lon: -1.01, alcance: 20000, alturaOjo: 2 };
  assert.equal(construyeMalla(e, p).fino, false);
  await e.cargaFino(42.01, -1.01);
  assert.ok(e.tieneFino(42.01, -1.01));
  const m = construyeMalla(e, p), n = pedidas.length;
  assert.equal(m.fino, true); cerca(m.suelo, 620, 1e-3);
  cerca(e.altitud(42.01, -1.01 + 1600 / 82700, 1600), 500, 1e-3); // más lejos sigue el otro
  assert.equal(await e.cargaFino(42.01, -1.01), false);
  assert.equal(pedidas.length, n); // nada nuevo que bajar
  falla = true;
  await e.cargaFino(42.03, -1.01); // al avanzar sin red se conserva lo que sirve
  assert.ok(new Set(pedidas).size > n && !e.tieneFino(42.03, -1.01));
  cerca(construyeMalla(e, { ...p, lat: 42.018 }).suelo, 620, 1e-3);
});

test('suavizar conserva un plano inclinado y respeta los huecos', () => {
  const w = 20, m = Float32Array.from({ length: w * w }, (_, i) => 100 + 3 * (i % w) + 2 * Math.floor(i / w));
  m[5 * w + 5] = NaN;
  const s = suaviza({ w, h: w, m, dx: 1 });
  cerca(s.m[12 * w + 12], m[12 * w + 12], 1e-3);
  assert.ok(Number.isNaN(s.m[5 * w + 5])); assert.equal(s.m[5 * w + 6], m[5 * w + 6]); assert.equal(s.dx, 1);
});

test('una loma inmediata no tapa el paisaje', async () => {
  const [l] = proyector(42, -1)(0, 45, []), [c, cl] = proyector(42, -1)(0, 6000, []);
  const e = inventada((la, lo) => 500 + 8 * Math.exp(-(((la - l) * 111000 / 15) ** 2))
    + 400 * Math.exp(-((distanciaRumbo(la, lo, c, cl).d / 800) ** 2)));
  await e.carga(42, -1, 20000);
  const m = construyeMalla(e, { lat: 42, lon: -1, alcance: 20000, alturaOjo: 2 });
  cerca(m.horizonte[0], 0.066, 0.004);
  for (let k = 0; k < m.vert.length && Math.hypot(m.vert[k], m.vert[k + 2]) < 99; k += FLOTANTES) assert.ok(m.vert[k + 1] < 0);
});
