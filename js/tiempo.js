// Descarga de la previsión (Open-Meteo) y del radar de lluvia (RainViewer).
import { deRed } from './almacen.js';
import { RAD, distanciaRumbo, teselaX, teselaY } from './geo.js';
import { serieFWI } from './incendio.js';
import { ALCANCE_RADAR, amenaza, dbzDe, movimiento, vientoComoMovimiento } from './meteo.js';

const Z = 7, T = 256; // el servicio gratuito no da más detalle
const CAMPOS = 'uv_index,weather_code,precipitation,temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_700hPa,wind_direction_700hPa';
const MIN = 60000;

async function tesela(url, coberturaSolo = false) {
  const bm = await createImageBitmap(await (await deRed(url)).blob());
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bm, 0, 0);
  const p = g.getImageData(0, 0, T, T).data, s = new Uint8Array(T * T);
  for (let i = 0; i < s.length; i++) s[i] = coberturaSolo ? +(p[4 * i + 3] < 128) : dbzDe(p[4 * i], p[4 * i + 1], p[4 * i + 2], p[4 * i + 3]);
  return s;
}

async function bajaRadar(lat, lon, prevision) {
  const m = await (await deRed('https://api.rainviewer.com/public/weather-maps.json')).json();
  const f = m.radar.past, ult = f.at(-1);
  if (!ult) throw new Error('Radar sin imágenes');
  // Media hora de diferencia basta para medir el movimiento con esta resolución.
  const ant = f.findLast(x => ult.time - x.time >= 1800);
  const px = teselaX(lon, Z) * T, py = teselaY(lat, Z) * T, kmpx = 40075 * Math.cos(lat * RAD) / (T * 2 ** Z);
  const r = Math.min(T / 2 - 1, (ALCANCE_RADAR + 10) / kmpx);
  const x0 = Math.floor((px - r) / T), x1 = Math.floor((px + r) / T), y0 = Math.floor((py - r) / T), y1 = Math.floor((py + r) / T);
  const w = (x1 - x0 + 1) * T, h = (y1 - y0 + 1) * T;
  const une = async (url, cob) => {
    const s = new Uint8Array(w * h), tareas = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tareas.push(tesela(url(x, y), cob).then(t => {
      for (let j = 0; j < T; j++) s.set(t.subarray(j * T, (j + 1) * T), ((y - y0) * T + j) * w + (x - x0) * T);
    }));
    await Promise.all(tareas);
    return s;
  };
  const cuadro = q => une((x, y) => `${m.host}${q.path}/${T}/${Z}/${x}/${y}/2/0_0.png`);
  const cx = px - x0 * T, cy = py - y0 * T;
  const [ahora, antes, cob] = await Promise.all([cuadro(ult), ant ? cuadro(ant).catch(() => null) : null,
    une((x, y) => `${m.host}/v2/coverage/0/${T}/${Z}/${x}/${y}/0/0_0.png`, true).catch(() => null)]);
  const horas = ant ? (ult.time - ant.time) / 3600 : 0;
  const mov = antes && movimiento(ahora, antes, w, h, 120 * horas / kmpx);
  let v = mov && { este: mov.dx * kmpx / horas, sur: mov.dy * kmpx / horas }, estimado = false;
  if (!v && prevision) { v = vientoComoMovimiento(prevision, ult.time); estimado = !!v; }
  return { t: ult.time, cubre: cob ? !!cob[Math.floor(cy) * w + Math.floor(cx)] : null, v, estimado, nucleo: amenaza(ahora, w, h, cx, cy, kmpx, v) };
}

export class Tiempo {
  constructor(avisa) {
    this.avisa = avisa;
    this.fallos = { prevision: 0, radar: 0, fuego: 0 };
    this.proxima = { prevision: 0, radar: 0, fuego: 0 };
    this.lugar = null; this.fuego = this.prevision = this.radar = null; this.vuelta = 0;
    try {
      const g = JSON.parse(localStorage.getItem('visor-tiempo') || 'null');
      if (g?.p?.time?.length) this.guardada = g;
      const f = JSON.parse(localStorage.getItem('visor-fuego') || 'null');
      if (Array.isArray(f?.dias)) this.fuegoGuardado = f;
    } catch { /* sin previsión guardada */ }
  }

  /** Se llama a menudo; solo descarga cuando toca. */
  vigila(lat, lon, ahora = Date.now()) {
    if (this.simulado) return;
    if (!this.lugar || distanciaRumbo(this.lugar.lat, this.lugar.lon, lat, lon).d > 5000) {
      // Al servicio solo se le envía la posición redondeada, a un kilómetro más o menos.
      this.lugar = { lat: +lat.toFixed(2), lon: +lon.toFixed(2) };
      this.vuelta++; this.radar = null; this.prevision = null; this.fuego = null;
      this.proxima = { prevision: 0, radar: 0, fuego: 0 }; this.fallos = { prevision: 0, radar: 0, fuego: 0 };
      const g = this.guardada;
      if (g && distanciaRumbo(g.lat, g.lon, lat, lon).d < 30000) this.prevision = { ...g.p, bajada: g.t };
      const f = this.fuegoGuardado;
      if (f && distanciaRumbo(f.lat, f.lon, lat, lon).d < 30000) {
        this.fuego = f.dias;
        if (ahora - f.t < 360 * MIN) this.proxima.fuego = f.t + 360 * MIN;
      }
    }
    if (navigator.onLine === false) return;
    if (ahora >= this.proxima.prevision) this.pide('prevision', 45, () => this.bajaPrevision());
    // El radar espera a la previsión, que aporta el viento si no hay otra referencia.
    else if (ahora >= this.proxima.radar && !this.pidiendo) this.pide('radar', 8, async v => {
      const r = await bajaRadar(this.lugar.lat, this.lugar.lon, this.prevision);
      if (v === this.vuelta) this.radar = r;
    });
    else if (ahora >= this.proxima.fuego && !this.pidiendo && this.proxima.radar !== Infinity) this.pide('fuego', 360, () => this.bajaFuego());
  }

  async pide(que, minutos, f) {
    const v = this.vuelta;
    this.proxima[que] = Infinity;
    if (que === 'prevision') this.pidiendo = true;
    let ok = true;
    try { await f(v); } catch { ok = false; }
    if (que === 'prevision') this.pidiendo = false;
    if (v !== this.vuelta) return;
    this.fallos[que] = ok ? 0 : this.fallos[que] + 1;
    this.proxima[que] = Date.now() + (ok ? minutos : Math.min(10, 0.5 * 2 ** this.fallos[que])) * MIN;
    this.avisa();
  }

  async bajaPrevision() {
    const { lat, lon } = this.lugar, v = this.vuelta;
    const r = await (await deRed(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${CAMPOS}&past_hours=1&forecast_hours=36&timeformat=unixtime`)).json();
    if (v !== this.vuelta || !r.hourly?.time?.length) return;
    this.guardada = { lat, lon, t: Date.now(), p: { ...r.hourly, altitud: r.elevation ?? null } };
    this.prevision = { ...this.guardada.p, bajada: Date.now() };
    try { localStorage.setItem('visor-tiempo', JSON.stringify(this.guardada)); } catch { /* sin sitio */ }
  }

  /** El índice de incendios acumula la sequía: hace falta el tiempo de las semanas anteriores. */
  async bajaFuego() {
    const { lat, lon } = this.lugar, v = this.vuelta;
    const r = await (await deRed(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&past_days=92&forecast_days=3&timeformat=unixtime`)).json();
    if (v !== this.vuelta) return;
    const dias = serieFWI(r.hourly);
    if (dias.length < 40) throw new Error('Serie demasiado corta');
    this.fuego = dias.slice(-4);
    this.fuegoGuardado = { lat, lon, t: Date.now(), dias: this.fuego };
    try { localStorage.setItem('visor-fuego', JSON.stringify(this.fuegoGuardado)); } catch { /* sin sitio */ }
  }

  /** Índice del día que contiene «s» (segundos), o null. */
  indiceFuego(s) { return this.fuego?.find(x => x.dia === Math.floor(s / 86400))?.fwi ?? null; }

  /** Datos inventados para la simulación; no se descarga nada. */
  simula({ prevision, radar, fuego }) { this.vuelta++; this.simulado = true; this.prevision = prevision; this.radar = radar; this.fuego = fuego; }

  olvida() { this.simulado = false; this.fuego = this.prevision = this.radar = null; this.lugar = null; this.vuelta++; }
}
