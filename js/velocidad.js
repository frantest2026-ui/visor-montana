// Velocidad de marcha, en km/h, a partir de las lecturas del GPS.
import { distanciaRumbo } from './geo.js';

export class Velocidad {
  constructor() { this.v = null; this.t = 0; this.puntos = []; }

  /** «c»: coords del navegador; «t» en ms. */
  anota(c, t) {
    let v = Number.isFinite(c.speed) && c.speed >= 0 ? c.speed * 3.6 : null;
    this.puntos.push({ lat: c.latitude, lon: c.longitude, t, p: c.accuracy });
    while (this.puntos.length > 1 && t - this.puntos[0].t > 30000) this.puntos.shift();
    if (v === null) {
      // Sin dato del sensor: distancia en el último medio minuto, si supera el error del GPS.
      const a = this.puntos[0], s = (t - a.t) / 1000;
      if (s < 10) return;
      const { d } = distanciaRumbo(a.lat, a.lon, c.latitude, c.longitude);
      v = d > Math.max(a.p, c.accuracy) ? d / s * 3.6 : 0;
    }
    const k = this.v === null || t - this.t > 8000 ? 1 : 1 - Math.exp(-Math.max(0, t - this.t) / 3000);
    this.v = this.v === null ? v : this.v + (v - this.v) * k;
    this.t = t;
  }

  /** Texto, o vacío si no hay una lectura reciente. */
  texto(t) {
    if (this.v === null || t - this.t > 15000) return '';
    return (this.v < 0.7 ? '0' : this.v < 10 ? this.v.toFixed(1).replace('.', ',') : Math.round(this.v)) + ' km/h';
  }
}
