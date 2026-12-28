// De los sensores del móvil a la dirección en que mira la cámara.
// Vectores en ejes de la malla: x = este, y = arriba, z = sur.
import { RAD, normaliza360, diferencia } from './geo.js';

const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const n = Math.hypot(...v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
/** Gira v un ángulo (radianes) alrededor del eje unitario k. */
function gira(v, k, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), x = cruz(k, v), p = esc(k, v) * (1 - c);
  return [0, 1, 2].map(i => v[i] * c + x[i] * s + k[i] * p);
}

/** Base de cámara {fwd, up, right} con los ángulos del estándar DeviceOrientation. */
export function baseDesdeAngulos(alpha, beta, gamma, pantalla = 0) {
  const a = alpha * RAD, b = beta * RAD, g = gamma * RAD;
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  // Columnas de Rz(a)·Rx(b)·Ry(g): ejes del móvil en (este, norte, arriba).
  const X = [cA * cG - sA * sB * sG, sA * cG + cA * sB * sG, -cB * sG];
  const Y = [-sA * cB, cA * cB, sB];
  const Z = [cA * sG + sA * sB * cG, sA * sG - cA * sB * cG, cB * cG];
  const aMalla = v => [v[0], v[2], -v[1]];
  const s = Math.sin(pantalla * RAD), c = Math.cos(pantalla * RAD);
  const up = [0, 1, 2].map(i => s * X[i] + c * Y[i]);
  const right = [0, 1, 2].map(i => c * X[i] - s * Y[i]);
  return { fwd: aMalla(Z.map(v => -v)), up: aMalla(up), right: aMalla(right) };
}

export const rumboDe = b => normaliza360(Math.atan2(b.fwd[0], -b.fwd[2]) / RAD);
export const elevacionDe = b => Math.asin(Math.max(-1, Math.min(1, b.fwd[1]))) / RAD;
export const ladeoDe = b => {
  const r = unit(cruz(b.fwd, [0, 1, 0]));
  return Math.atan2(b.right[1], esc(b.right, r)) / RAD;
};

export function baseMirando(rumbo, elevacion) {
  const a = rumbo * RAD, e = elevacion * RAD;
  const fwd = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
  const right = [Math.cos(a), 0, Math.sin(a)];
  return { fwd, right, up: cruz(right, fwd) };
}

/** Aplica giros en grados: rumbo (horario), elevación (hacia arriba) y ladeo. */
export function corrige(b, dRumbo, dElev = 0, dLadeo = 0) {
  const V = [0, 1, 0];
  let fwd = gira(b.fwd, V, -dRumbo * RAD), right = gira(b.right, V, -dRumbo * RAD);
  fwd = gira(fwd, right, dElev * RAD);
  right = gira(right, fwd, dLadeo * RAD);
  return { fwd, right, up: cruz(right, fwd) };
}

/**
 * Combina el giro suave del giroscopio con la brújula, que es más ruidosa.
 * La brújula solo marca, despacio, dónde está el norte. Al ajustar a mano se deja
 * de corregir con ella para que no deshaga el ajuste.
 */
export class Orientacion {
  constructor() { this.reinicia(); }

  reinicia() {
    this.base = null;       // orientación suavizada, con norte arbitrario
    this.norte = null;      // grados que faltan para el norte de la brújula
    this.fino = false;      // si el norte se tomó en una postura fiable
    this.absoluta = false;  // la propia base ya mira al norte
    this.precision = null;  // grados, si el móvil la da
    this.tNorte = 0;
    this.tFino = 0;
    this.fijo = false;
    this.revisa = false;    // tras un corte, comprobar si el ajuste manual sigue valiendo
    this.tBase = 0;
  }

  /** Evento «deviceorientation». */
  relativo(e, pantalla, t) {
    if (![e.alpha, e.beta, e.gamma].every(Number.isFinite)) return;
    const c = e.webkitCompassHeading;
    if (this.absoluta) {
      // Si el otro evento se ha callado, o es un iPhone, manda este.
      if (typeof c !== 'number' && t - this.tBase < 1000) return;
      this.absoluta = false; this.base = null; this.norte = null; this.fino = false;
    }
    if (typeof c === 'number' && this.base && t - this.tBase > 1500) this.trasCorte();
    const b = baseDesdeAngulos(e.alpha, e.beta, e.gamma, pantalla);
    this.suaviza(b, t);
    if (typeof c === 'number' && c >= 0) {
      this.precision = typeof e.webkitCompassAccuracy === 'number' ? e.webkitCompassAccuracy : null;
      // El rumbo de iOS se refiere al borde superior del móvil. Coincide con el de la
      // cámara en vertical y apuntando algo por debajo del horizonte; con otra postura
      // solo se acepta de forma provisional.
      const el = elevacionDe(b);
      const fiable = pantalla === 0 && el < -8 && el > -70 && Math.abs(ladeoDe(b)) < 20;
      this.corrigeNorte(diferencia(c, rumboDe(b)), fiable, t);
    } else if (e.absolute === true) {
      this.norte = 0; this.fino = true;
    }
  }

  /** Evento «deviceorientationabsolute» (Android). */
  absoluto(e, pantalla, t) {
    if (![e.alpha, e.beta, e.gamma].every(Number.isFinite)) return;
    const b = baseDesdeAngulos(e.alpha, e.beta, e.gamma, pantalla);
    if (!this.base || this.absoluta || t - this.tBase > 1000) {
      // Sin evento relativo: se usa directamente esta orientación.
      this.absoluta = true;
      this.norte = 0; this.fino = true;
      this.suaviza(b, t);
    } else if (Math.abs(elevacionDe(b)) < 75) {
      this.corrigeNorte(diferencia(rumboDe(b), rumboDe(this.cruda)), true, t);
    }
  }

  /** iOS puede empezar a contar los giros desde otro punto después de parar los sensores. */
  trasCorte() {
    this.base = null;
    if (this.fijo) this.revisa = true;
    else { this.norte = null; this.fino = false; }
  }

  suaviza(b, t) {
    this.cruda = b;
    this.tBase = t;
    if (!this.base) { this.base = b; return; }
    const ang = Math.acos(Math.max(-1, Math.min(1, esc(b.fwd, this.base.fwd)))) / RAD
      + Math.acos(Math.max(-1, Math.min(1, esc(b.right, this.base.right)))) / RAD;
    // Quieto, filtra el temblor; en movimiento, responde sin retraso.
    const k = Math.min(0.9, Math.max(this.absoluta ? 0.06 : 0.25, ang / (this.absoluta ? 12 : 3)));
    const mez = (u, v) => [0, 1, 2].map(i => u[i] + (v[i] - u[i]) * k);
    const fwd = unit(mez(this.base.fwd, b.fwd));
    const r = mez(this.base.right, b.right), p = esc(r, fwd);
    const right = unit([0, 1, 2].map(i => r[i] - p * fwd[i]));
    this.base = { fwd, right, up: cruz(right, fwd) };
  }

  corrigeNorte(valor, fiable, t) {
    if (this.fijo) {
      if (!this.revisa || !fiable) return;
      this.revisa = false;
      if (Math.abs(diferencia(valor, this.norte || 0)) < 25) return;
      this.fijo = false; this.norte = null;
    }
    if (this.norte === null || (fiable && !this.fino)) {
      this.norte = valor;
      if (fiable) { this.fino = true; this.tFino = t; }
    } else if (fiable) {
      const dt = Math.min(0.5, Math.max(0, (t - this.tNorte) / 1000));
      const tau = t - this.tFino < 4000 ? 1 : 10;
      this.norte += diferencia(valor, this.norte) * (1 - Math.exp(-dt / tau));
    }
    this.tNorte = t;
  }

  /** Base de cámara con el norte aplicado, o null si aún no hay sensores. */
  actual() {
    return this.base && corrige(this.base, this.norte || 0);
  }
}
