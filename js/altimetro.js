// Regla vertical de altitudes y desnivel acumulado sin track.
import { metros, miles } from './dibujo.js';

const VISTOS = 240; // metros de altitud que abarca la regla

/** Marcas visibles: y en píxeles desde el centro, positiva hacia abajo. */
export function marcasAltitud(h, alto) {
  const k = alto / VISTOS, sal = [];
  for (let m = Math.ceil((h - VISTOS / 2) / 10) * 10; m <= h + VISTOS / 2; m += 10) sal.push({ m, y: (h - m) * k, texto: m % 50 === 0 ? miles(m) : '' });
  return sal;
}

/** Suma subidas y bajadas ignorando los altibajos menores que «umbral». */
export class Desnivel {
  constructor(umbral = 10) { this.umbral = umbral; this.sube = this.baja = 0; this.ref = this.fuente = null; }

  /** Si cambia la fuente de la altitud, el salto no es desnivel. */
  anota(h, fuente) {
    if (this.ref === null || fuente !== this.fuente) { this.ref = h; this.fuente = fuente; return; }
    const d = h - this.ref;
    if (Math.abs(d) < this.umbral) return;
    if (d > 0) this.sube += d; else this.baja -= d;
    this.ref = h;
  }
}

/** «cota»: altitud de la siguiente cota, o null. */
export function pintaAltimetro(c, h, cota) {
  const g = c.getContext('2d'), k = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, a = c.clientHeight;
  if (c.width !== Math.round(w * k) || c.height !== Math.round(a * k)) { c.width = Math.round(w * k); c.height = Math.round(a * k); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, a);
  if (h === null || !w) return;
  const medio = a / 2, eje = 5;
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'middle';
  const traza = (v, col, an) => { g.strokeStyle = col; g.lineWidth = an; g.stroke(v); };
  const linea = (x0, y0, x1, y1) => { const v = new Path2D(); v.moveTo(x0, y0); v.lineTo(x1, y1); return v; };
  const escribe = (t, x, y, f, col) => { g.font = f; g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 3.5; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
  traza(linea(eje, 4, eje, a - 4), 'rgba(0,0,0,.55)', 4); traza(linea(eje, 4, eje, a - 4), 'rgba(255,255,255,.9)', 1.5);
  for (const m of marcasAltitud(h, a - 16)) {
    const y = medio + m.y, v = linea(eje, y, eje + (m.texto ? 11 : 5), y);
    g.globalAlpha = Math.min(1, 1.3 - Math.abs(m.y) / medio);
    traza(v, 'rgba(0,0,0,.6)', 3.6); traza(v, '#fff', 1.5);
    // Cerca del centro ya está la cifra propia.
    if (m.texto && Math.abs(m.y) > 20) escribe(m.texto, eje + 15, y, '600 12px system-ui', '#fff');
  }
  g.globalAlpha = 1;
  if (cota !== null) {
    const y = medio + Math.max(-medio + 9, Math.min(medio - 9, (h - cota) * (a - 16) / VISTOS));
    traza(linea(eje, medio, eje, y), '#5fe3a1', 4);
    const v = new Path2D(); v.arc(eje, y, 4.5, 0, 7);
    traza(v, 'rgba(0,0,0,.7)', 3); g.fillStyle = '#5fe3a1'; g.fill(v);
  }
  const p = new Path2D(`M${eje + 1} ${medio} L${eje + 11} ${medio - 6} L${eje + 11} ${medio + 6}Z`);
  traza(p, 'rgba(0,0,0,.7)', 3); g.fillStyle = '#ffd23f'; g.fill(p);
  escribe(metros(h), eje + 15, medio, '700 15px system-ui', '#ffd23f');
}
