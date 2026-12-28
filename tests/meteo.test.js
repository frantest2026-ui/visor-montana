import test from 'node:test';
import assert from 'node:assert/strict';
import { Repeticion, amenaza, dbzDe, enHora, movimiento, nivelUV, tormentaPrevista, vientoComoMovimiento } from '../js/meteo.js';

const W = 512, H = 512, KM = 0.9, C = 256;
/** Tormenta con centro a (este, norte) km del observador. */
function escena(...focos) {
  const q = new Uint8Array(W * H);
  for (const [e, n, r = 9] of focos) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x + 0.5 - C - e / KM, (y + 0.5 - C + n / KM) * 1.3);
    if (d < r * 2) q[y * W + x] = Math.max(q[y * W + x], d < r / 2 ? 50 : d < r ? 40 : 25);
  }
  return q;
}

test('los colores del radar dan intensidades crecientes', () => {
  const col = [[136, 221, 238], [0, 163, 224], [0, 112, 163], [0, 74, 112], [255, 238, 0], [255, 159, 0], [255, 68, 0], [193, 0, 0], [255, 170, 255]];
  assert.deepEqual(col.map(c => dbzDe(...c, 255)), [15, 20, 25, 30, 35, 40, 45, 50, 55]);
  assert.equal(dbzDe(206, 192, 135, 150), 0);
});

test('mide el movimiento y cuándo llega la tormenta', () => {
  // Del suroeste, a 40 km/h hacia el noreste: en media hora, 14,1 km en cada eje.
  const ahora = escena([-35, -35], [-60, 20, 5]), antes = escena([-49.1, -49.1], [-74.1, 5.9, 5]);
  const m = movimiento(ahora, antes, W, H, 66);
  const v = { este: m.dx * KM / 0.5, sur: m.dy * KM / 0.5 };
  assert.ok(Math.abs(v.este - 28.3) < 4 && Math.abs(v.sur + 28.3) < 4, JSON.stringify(v));
  const n = amenaza(ahora, W, H, C, C, KM, v);
  assert.ok(Math.abs(n.rumbo - 225) < 12 && n.d > 38 && n.d < 50 && n.dbz === 50, JSON.stringify(n));
  assert.ok(n.eta > 35 && n.eta < 60, `llegada ${n.eta}`);
  assert.equal(n.nivel, 2);
  // Alejándose no hay hora de llegada.
  const lejos = amenaza(ahora, W, H, C, C, KM, { este: -28, sur: 28 });
  assert.ok(lejos.eta === null && lejos.nivel === 1);
});

test('sin lluvia, o con puntos sueltos, no hay amenaza ni movimiento', () => {
  const q = new Uint8Array(W * H); q[C * W + 300] = 50;
  assert.equal(amenaza(q, W, H, C, C, KM, null), null);
  assert.equal(movimiento(q, q, W, H, 66), null);
  assert.equal(amenaza(escena([150, 0]), W, H, C, C, KM, null), null);
});

test('índice UV y tormentas de la previsión', () => {
  const p = { time: [0, 3600, 7200, 10800], uv_index: [0, 4, 9, 8], weather_code: [1, 3, 96, 80], wind_direction_700hPa: [270, 270, 225, 200], wind_speed_700hPa: [40, 40, 40, 40] };
  assert.equal(enHora(p, 'uv_index', 5400), 6.5);
  assert.equal(enHora(p, 'uv_index', 99999), null);
  assert.deepEqual([2.4, 2.5, 6, 7.6, 11].map(nivelUV), ['bajo', 'moderado', 'alto', 'muy alto', 'extremo']);
  assert.deepEqual(tormentaPrevista(p, 1000), { t: 7200, desde: 225 });
  assert.equal(tormentaPrevista(p, 1000, 1), null);
  assert.equal(tormentaPrevista(p, 10800), null);
  const v = vientoComoMovimiento(p, 100); // del oeste: va hacia el este
  assert.ok(Math.abs(v.este - 40) < 1e-9 && Math.abs(v.sur) < 1e-9);
});

test('los avisos se repiten a su tiempo y antes si empeora', () => {
  const r = new Repeticion(), M = 60000;
  assert.ok(r.toca(1, 60 * M, 1 * M));
  assert.ok(!r.toca(1, 60 * M, 30 * M));
  assert.ok(r.toca(2, 20 * M, 31 * M));
  assert.ok(!r.toca(2, 20 * M, 40 * M));
  assert.ok(r.toca(2, 20 * M, 52 * M));
  assert.ok(!r.toca(0, 60 * M, 60 * M));
  const x = new Repeticion(); // leve, desaparece y vuelve grave: se avisa sin esperar
  assert.deepEqual([x.toca(1, 60 * M, M), x.toca(0, 60 * M, 5 * M), x.toca(2, 20 * M, 9 * M)], [true, false, true]);
  const guardado = new Repeticion(10 * M); // recién abierta la web no repite el de hace poco
  assert.ok(!guardado.toca(1, 120 * M, 60 * M));
  assert.ok(guardado.toca(1, 120 * M, 131 * M));
});
