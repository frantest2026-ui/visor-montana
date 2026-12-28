// Corona graduada de la brújula, vista desde dentro. Va a la misma escala que el paisaje:
// cada marca queda en la vertical de lo que está en ese rumbo, a la altura del horizonte.
import { pal } from './temas.js';
import { RAD, diferencia, normaliza360 } from './geo.js';

export const PUNTOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const paso = (lista, minimo) => lista.find(p => p >= minimo) ?? lista.at(-1);

/** Marcas visibles: x en píxeles desde el centro; «texto» solo en las rotuladas. */
export function marcas(rumbo, el, f, semiancho) {
  const k = f / Math.max(0.35, Math.cos(el * RAD)), pg = k * RAD;
  const fino = paso([0.5, 1, 5, 10], 7 / pg), rotulo = paso([1, 2, 5, 10, 15, 30, 45], 46 / pg);
  const d = Math.min(80, Math.atan(semiancho / k) / RAD), sal = [];
  for (let i = Math.ceil((rumbo - d) / fino); i * fino <= rumbo + d; i++) {
    const a = i * fino, g = normaliza360(a), cardinal = g % 45 === 0;
    sal.push({ g, x: k * Math.tan((a - rumbo) * RAD), cardinal, texto: cardinal ? PUNTOS[g / 45] : g % rotulo === 0 ? g + '°' : '' });
  }
  return sal;
}

/** «nucleo»: {rumbo} de la lluvia fuerte más importante, o null. */
export function pintaCinta(c, b, f, nucleo) {
  const g = c.getContext('2d'), k = Math.min(2, devicePixelRatio || 1), caja = c.getBoundingClientRect();
  const w = caja.width, h = caja.height;
  if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  if (!b || !w) return;
  const cx = innerWidth / 2 - caja.left, semi = w / 2;
  // Los extremos suben, como el borde de una esfera que nos rodea.
  const y = x => h - 9 - 12 * (x / semi) ** 2;
  const arco = new Path2D();
  for (let x = -semi; x <= semi; x += 6) arco.lineTo(cx + x, y(x));
  g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  const traza = (v, col, an) => { g.strokeStyle = col; g.lineWidth = an; g.stroke(v); };
  traza(arco, 'rgba(0,0,0,.55)', 4); traza(arco, pal.eje, 1.5);
  for (const m of marcas(b.rumbo, b.el, f, semi)) {
    const base = y(m.x), alto = m.cardinal ? 13 : m.texto ? 10 : 5, v = new Path2D();
    v.moveTo(cx + m.x, base); v.lineTo(cx + m.x, base - alto);
    g.globalAlpha = Math.min(1, 1.25 - Math.abs(m.x) / semi);
    const col = m.g === 0 ? pal.norte : m.cardinal ? pal.acento : pal.texto;
    traza(v, 'rgba(0,0,0,.6)', 3.6); traza(v, col, 1.5);
    if (!m.texto) continue;
    g.font = m.cardinal ? '700 17px system-ui' : '600 13px system-ui';
    g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 3.5;
    g.strokeText(m.texto, cx + m.x, base - alto - 4);
    g.fillStyle = col; g.fillText(m.texto, cx + m.x, base - alto - 4);
  }
  g.globalAlpha = 1;
  if (nucleo) {
    // Fuera de la vista, queda en el borde hacia el que hay que girar.
    const d = diferencia(nucleo.rumbo, b.rumbo), k = f / Math.max(0.35, Math.cos(b.el * RAD));
    const real = Math.abs(d) < 80 ? k * Math.tan(d * RAD) : Infinity, dentro = Math.abs(real) < semi - 16;
    const x = cx + (dentro ? real : Math.sign(d || 1) * (semi - 16)), yy = dentro ? y(real) - 6 : y(semi) - 8;
    const rayo = new Path2D(`M${x + 3} ${yy - 24} L${x - 6} ${yy - 9} L${x - 0.5} ${yy - 9} L${x - 3} ${yy + 3} L${x + 7} ${yy - 14} L${x + 1} ${yy - 14}Z`);
    traza(rayo, 'rgba(0,0,0,.8)', 4); g.fillStyle = pal.nucleo; g.fill(rayo);
    if (!dentro) {
      const s = Math.sign(d || 1), fl = new Path2D(`M${x + s * 10} ${yy - 16} L${x + s * 15} ${yy - 10} L${x + s * 10} ${yy - 4}`);
      traza(fl, 'rgba(0,0,0,.8)', 5); traza(fl, pal.nucleo, 2.4);
    }
  }
  const p = new Path2D(`M${cx - 6} ${h} L${cx + 6} ${h} L${cx} ${h - 9}Z`);
  traza(p, 'rgba(0,0,0,.7)', 3); g.fillStyle = pal.acento; g.fill(p);
}
