import test from 'node:test';
import assert from 'node:assert/strict';
import { marcas } from '../js/cinta.js';
import { baseMirando } from '../js/orientacion.js';
import { RAD } from '../js/geo.js';

test('cada marca cae sobre el horizonte de ese rumbo', () => {
  for (const [rumbo, el, f] of [[190, -4, 660], [359.4, 20, 660], [2, -35, 2640], [90, 0, 400]]) {
    const { fwd, right } = baseMirando(rumbo, el), l = marcas(rumbo, el, f, 195);
    assert.ok(l.length > 5 && l.some(m => m.texto));
    for (const m of l) {
      const v = [Math.sin(m.g * RAD), 0, -Math.cos(m.g * RAD)], p = u => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      assert.ok(Math.abs(f * p(right) / p(fwd) - m.x) < 1e-6 && Math.abs(m.x) <= 195.001, `${rumbo} ${m.g}`);
    }
  }
});

test('al pasar por el norte los grados siguen seguidos y con su letra', () => {
  const t = marcas(359, 0, 660, 195).filter(m => m.texto).map(m => m.texto);
  assert.deepEqual(t, ['345°', '350°', '355°', 'N', '5°', '10°', '15°']);
  assert.ok(marcas(225, 0, 2640, 195).some(m => m.texto === 'SO' && Math.abs(m.x) < 1e-9));
});
