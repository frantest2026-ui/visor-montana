// Descarga de los boletines oficiales de peligro de aludes: Aragón, Aran e ICGC.
import { deRed } from './almacen.js';
import { leeCaaml, leeIcgc } from './boletin.js';

const MIN = 60000;
const fecha = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const con = (fuente, l) => l.map(b => ({ ...b, fuente }));
const lee = async (url, ahora) => (await deRed(url + Math.floor(ahora / (10 * MIN)))).json(); // sin copias viejas del navegador
const FUENTES = {
  aragon: async t => con('Aragón', leeCaaml(await lee('https://static-aludes.aragon.es/bulletins/latest/ES-AR_es_CAAMLv6.json?v=', t))),
  aran: async t => con('Val d’Aran', leeCaaml(await lee('https://static.lauegi.report/albina_files/latest/ES-CT-L_es_CAAMLv6.json?v=', t))),
  // El de hoy puede ser ya el de mañana: el de ayer da el que sigue vigente.
  icgc: async t => (await Promise.all([t, t - 24 * 60 * MIN].map(d => lee(`https://bpa.icgc.cat/api/apiext/butlletiglobal?values=${fecha(d)};2&v=`, t)))).flatMap(leeIcgc),
};

export class Boletines {
  constructor(avisa) {
    this.avisa = avisa;
    this.por = {}; this.fallos = {}; this.proxima = {};
    try { this.por = JSON.parse(localStorage.getItem('visor-boletines') || '{}') || {}; } catch { /* sin guardar */ }
  }
  get lista() { return Object.values(this.por).flat(); }
  /** Si no se han podido actualizar los de una región. */
  falla(id) { return id.startsWith('ES-AR') ? !!this.fallos.aragon : !!this.fallos.icgc || (/L-0[123]$/.test(id) && !!this.fallos.aran); }

  /** Se llama a menudo; solo descarga cuando toca. */
  vigila(ahora = Date.now()) {
    if (navigator.onLine === false) return;
    for (const [n, baja] of Object.entries(FUENTES)) if (ahora >= (this.proxima[n] || 0)) {
      this.proxima[n] = Infinity;
      baja(ahora).then(l => { this.por[n] = l; this.fallos[n] = 0; }, () => { this.fallos[n] = (this.fallos[n] || 0) + 1; }).then(() => {
        this.proxima[n] = Date.now() + (this.fallos[n] ? Math.min(15, 2 ** this.fallos[n]) : 20) * MIN;
        try { localStorage.setItem('visor-boletines', JSON.stringify(this.por)); } catch { /* sin sitio */ }
        this.avisa();
      });
    }
  }
}
