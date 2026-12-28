import test from 'node:test';
import assert from 'node:assert/strict';
import { INICIO, TRACK, tiempoSimulado } from '../js/ejemplo.js';
import { distanciaRumbo } from '../js/geo.js';
import { enHora, tormentaPrevista } from '../js/meteo.js';
import { avisoNucleo, avisoSol, iconoTiempo } from '../js/panelmeteo.js';

test('el track simulado es continuo y se anuncia como simulado', () => {
  assert.match(TRACK.nombre, /simulado/);
  let largo = 0;
  TRACK.puntos.forEach((p, i) => {
    if (!i) return;
    const q = TRACK.puntos[i - 1], { d } = distanciaRumbo(q[0], q[1], p[0], p[1]);
    assert.ok(d < 100, `salto de ${d} m en ${i}`);
    largo += d;
  });
  assert.ok(INICIO < largo);
});

test('el tiempo simulado encaja con lo que lee el panel', () => {
  const s = 1.8e9 + 1234, t = tiempoSimulado(s);
  assert.ok(enHora(t.prevision, 'uv_index', s) >= 7);
  assert.ok(tormentaPrevista(t.prevision, s));
  assert.ok(s - t.radar.t < 2400);
});

test('avisos: cifra, dirección y concordancia', () => {
  const a = avisoNucleo({ d: 22, rumbo: 225, dbz: 52, eta: 35, nivel: 2 });
  assert.equal(a.titulo, 'Tormenta fuerte');
  assert.match(a.cifra, /^22 km SO$/);
  assert.equal(a.sub, 'en unos 35 min');
  assert.equal(avisoNucleo({ d: 2, rumbo: 0, dbz: 45, eta: 0, nivel: 2 }).cifra, 'Encima');
  assert.equal(avisoSol(9).titulo, 'Radiación solar muy alta');
  assert.equal(iconoTiempo(96), 'rayo');
  assert.equal(iconoTiempo(0, true), 'luna');
});
