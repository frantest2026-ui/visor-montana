import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMAS, pal, ponPaleta } from '../js/temas.js';
import { pasoRedondo, rangoAltitud } from '../js/perfil.js';
import { Desnivel } from '../js/altimetro.js';

test('los tres temas definen los mismos colores', () => {
  const claves = Object.keys(TEMAS.dia).sort();
  for (const t of Object.values(TEMAS)) assert.deepEqual(Object.keys(t).sort(), claves);
  ponPaleta('noche'); assert.equal(pal.cielo, TEMAS.noche.cielo);
  // De noche domina el rojo en todo lo que se dibuja.
  for (const [k, v] of Object.entries(TEMAS.noche).flatMap(([k, v]) => [v].flat().map(c => [k, c]))) if (/^#/.test(v)) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
    assert.ok(r > g * 1.5 && r > b * 1.5, k);
  }
  ponPaleta('otro'); assert.equal(pal.modo, 0);
});

test('todos los elementos que usa el código existen en la página', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  for (const f of ['app', 'panelmeteo', 'panelzonas']) {
    const js = readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8');
    for (const [, id] of js.matchAll(/(?:\$|pon)\('([\w-]+)'[),]/g)) assert.ok(ids.includes(id), `${f}: ${id}`);
  }
});

test('escala de la gráfica y recorrido andado', () => {
  assert.equal(pasoRedondo(875, 4), 500);
  assert.equal(pasoRedondo(11600, 6), 2000);
  const [a, b] = rangoAltitud([1000, 1004]);
  assert.ok(b - a >= 60 && a < 1000 && b > 1004);
  const d = new Desnivel();
  d.pasa(42, 0, 1000); d.pasa(42.00001, 0, 1001); d.pasa(42.001, 0, 1050); d.pasa(42.002, 0, 1030);
  assert.equal(d.h.length, 3);
  assert.ok(Math.abs(d.largo - 222) < 2);
  assert.ok(Math.abs(d.en(d.d[1] / 2) - 1025.5) < 0.6);
  assert.equal(d.en(0), 1001); assert.equal(d.en(d.largo), 1030);
});
