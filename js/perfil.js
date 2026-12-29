// Gráfica del desnivel: altitud según la distancia recorrida.
import { miles } from './dibujo.js';
import { PASO_TRACK, tramoDe } from './aludes.js';
import { pal } from './temas.js';

export const MARGEN = { izq: 40, der: 10, arr: 9, aba: 15 };

/** Paso redondo para que quepan como mucho «n» divisiones. */
export function pasoRedondo(rango, n) {
  const b = 10 ** Math.floor(Math.log10(rango / n));
  return [1, 2, 5, 10].map(k => k * b).find(p => rango / p <= n);
}

/** Rango vertical con aire, y nunca tan corto que exagere un llano. */
export function rangoAltitud(h) {
  let min = Infinity, max = -Infinity;
  for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  const falta = Math.max(0, 60 - (max - min)) / 2, aire = (max - min + 2 * falta) * 0.08;
  return [min - falta - aire, max + falta + aire];
}

function limpia(c) {
  const g = c.getContext('2d'), k = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, a = c.clientHeight;
  if (c.width !== Math.round(w * k) || c.height !== Math.round(a * k)) { c.width = Math.round(w * k); c.height = Math.round(a * k); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, a);
  return { g, w, a };
}

/** Todavía sin datos: una silueta tenue y cómo conseguirlos. */
export function pintaHueco(c, renglones) {
  const { g, w, a } = limpia(c);
  if (!w) return;
  const v = new Path2D();
  for (let x = 0; x <= w; x += 4) v.lineTo(x, a * (0.62 - 0.2 * Math.sin(x / w * 7) - 0.12 * Math.sin(x / w * 17)));
  v.lineTo(w, a); v.lineTo(0, a); v.closePath();
  g.globalAlpha = 0.16; g.fillStyle = pal.cota; g.fill(v); g.globalAlpha = 1;
  g.fillStyle = pal.detalle; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 11px system-ui, sans-serif';
  renglones.forEach((t, i) => g.fillText(t, w / 2, a / 2 + (i - (renglones.length - 1) / 2) * 14, w - 8));
}

/**
 * «en(s)»: altitud a s metros del inicio; «largo»: longitud total;
 * «pend»: pendiente del terreno cada PASO_TRACK metros, o null;
 * «avance»: posición actual o null; «cota»: {s, h} de la siguiente cota o null.
 */
export function pintaPerfil(c, { en, h, largo, avance, cota, pend }) {
  const { g, w, a } = limpia(c);
  if (!w || !(largo > 0)) return;
  const { izq, der, arr, aba } = MARGEN, an = w - izq - der, al = a - arr - aba, [min, max] = rangoAltitud(h);
  const X = s => izq + s / largo * an, Y = v => arr + (max - v) / (max - min) * al;
  g.font = '10px ui-monospace, Menlo, monospace'; g.lineWidth = 1; g.lineJoin = 'round';

  // Rejilla y escalas.
  g.strokeStyle = pal.detalle; g.fillStyle = pal.detalle;
  const pv = pasoRedondo(max - min, Math.max(2, Math.floor(al / 17)));
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let v = Math.ceil(min / pv) * pv; v <= max; v += pv) {
    g.globalAlpha = 0.2; g.beginPath(); g.moveTo(izq, Y(v)); g.lineTo(w - der, Y(v)); g.stroke();
    g.globalAlpha = 0.85; g.fillText(miles(v), izq - 5, Y(v));
  }
  const ph = pasoRedondo(largo, Math.max(2, Math.floor(an / 52)));
  g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  for (let s = ph; s < largo - ph * 0.15; s += ph) {
    g.globalAlpha = 0.2; g.beginPath(); g.moveTo(X(s), arr); g.lineTo(X(s), arr + al); g.stroke();
    g.globalAlpha = 0.85;
    if (X(s) < w - der - 12) g.fillText(ph < 1000 ? `${Math.round(s)} m` : `${s / 1000} km`, X(s), a - 3);
  }
  g.globalAlpha = 1;

  // Tres tramos: lo hecho, lo que falta hasta la siguiente cota y el resto.
  const tramo = (s0, s1, col, relleno) => {
    if (s1 <= s0) return;
    const linea = new Path2D(), n = Math.max(1, Math.round(X(s1) - X(s0)));
    for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; linea.lineTo(X(s), Y(en(s))); }
    const area = new Path2D(linea);
    area.lineTo(X(s1), arr + al); area.lineTo(X(s0), arr + al); area.closePath();
    g.globalAlpha = relleno; g.fillStyle = col; g.fill(area);
    g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 1.8; g.stroke(linea);
  };
  const s = avance ?? 0, sc = cota ? cota.s : s;
  tramo(0, s, pal.hecho, 0.22); tramo(s, sc, pal.cota, 0.38); tramo(sc, largo, pal.track, 0.24);
  // Franja inferior: tramos sobre terreno de 30° o más.
  if (pend) for (let i = 0; i < pend.length; i++) {
    const t = tramoDe(pend[i]);
    if (t < 0) continue;
    g.fillStyle = pal.pend[t];
    g.fillRect(X(i * PASO_TRACK), arr + al - 5, Math.max(1, PASO_TRACK / largo * an + 0.3), 5);
  }
  if (cota) {
    const x = X(sc), y = Y(cota.h);
    g.fillStyle = pal.cota; g.fill(new Path2D(`M${x} ${y - 3} l-4 -6 h8Z`));
  }
  if (avance === null) return;
  const x = X(s), y = Y(en(s));
  g.strokeStyle = pal.acento; g.lineWidth = 1; g.beginPath(); g.moveTo(x, arr - 5); g.lineTo(x, arr + al); g.stroke();
  g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fillStyle = pal.acento; g.fill();
  g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.4; g.stroke();
}
