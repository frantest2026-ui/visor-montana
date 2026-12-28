// Textos, etiquetas y avisos del tiempo.
import { distancia } from './dibujo.js';
import { PUNTOS } from './cinta.js';
import { Repeticion, enHora, nivelUV, tormentaPrevista } from './meteo.js';
import { Tiempo } from './tiempo.js';

const $ = id => document.getElementById(id);
const MIN = 60000;
const hacia = r => PUNTOS[Math.round(r / 45) % 8];
const hora = s => new Date(s * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const uno = n => n.toFixed(1).replace('.', ',');

export const textoSol = u => `Índice UV ${Math.round(u)}, ${nivelUV(u)}. Es buen momento para ponerse protector solar, también en labios, nariz y orejas. La nieve y la altitud aumentan la radiación.`;
export function textoNucleo(n) {
  const que = n.dbz >= 50 ? 'Tormenta fuerte, con posible granizo,' : 'Lluvia muy intensa, posible tormenta,';
  if (n.d < 5) return `${que} encima o muy cerca. Conviene alejarse de crestas, cumbres y árboles aislados.`;
  const llega = n.eta === null ? '' : n.eta < 10 ? ' Podría llegar en pocos minutos.' : ` Podría llegar en unos ${Math.round(n.eta / 5) * 5} minutos.`;
  return `${que} a ${distancia(n.d * 1000)} hacia el ${hacia(n.rumbo)}.${llega}${n.nivel === 2 ? ' Conviene ir dejando crestas y cumbres.' : ''}`;
}

/** «dame»: {opciones, guarda, suena, cambia}. */
export function preparaTiempo({ opciones, guarda, suena, cambia }) {
  let visto = 0;
  try { visto = +localStorage.getItem('visor-sol') || 0; } catch { /* igual */ }
  const sol = new Repeticion(visto), radar = new Repeticion(), previsto = new Repeticion(), cola = [];
  let lugar = null, real = false;
  const tiempo = new Tiempo(() => { mira(); cambia(); });

  /** Radar reciente y con cobertura; si no, no se saca ninguna conclusión de él. */
  const radarUtil = () => {
    const r = tiempo.radar;
    return r && r.cubre !== false && Date.now() / 1000 - r.t < 2400 ? r : null;
  };

  function avisa(tipo, texto, grave) {
    const i = cola.findIndex(a => a.tipo === tipo);
    if (i >= 0) cola.splice(i, 1);
    grave ? cola.unshift({ tipo, texto, grave }) : cola.push({ tipo, texto, grave });
    suena(); pintaAlerta();
  }
  function pintaAlerta() {
    const a = cola[0];
    $('alerta').hidden = !a;
    if (!a) return;
    $('alerta-texto').textContent = a.texto;
    $('alerta').classList.toggle('mal', a.grave);
  }
  $('alerta-cierra').onclick = () => { cola.shift(); pintaAlerta(); cambia(); };

  /** Comprueba si toca avisar de algo. Solo con la posición real, no en la demostración. */
  function mira() {
    if (!real) return;
    const ms = Date.now(), s = ms / 1000, p = tiempo.prevision;
    const u = p ? enHora(p, 'uv_index', s) : null;
    if (opciones.avisoUV && u !== null && sol.toca(Math.round(u) >= opciones.avisoUV ? 1 : 0, 120 * MIN, ms)) {
      try { localStorage.setItem('visor-sol', ms); } catch { /* igual */ }
      avisa('sol', textoSol(u), false);
    }
    if (!opciones.tormentas) return;
    const r = radarUtil();
    if (r) {
      const nivel = r.nucleo?.nivel || 0;
      if (radar.toca(nivel, (nivel === 2 ? 20 : 60) * MIN, ms)) avisa('radar', textoNucleo(r.nucleo), nivel === 2);
    }
    const t = p && tormentaPrevista(p, s);
    if (previsto.toca(t ? 1 : 0, 180 * MIN, ms)) avisa('previsto', textoPrevisto(t), false);
  }
  const textoPrevisto = t => `Hay tormentas previstas ${t.t - Date.now() / 1000 < 1800 ? 'para esta hora' : `hacia las ${hora(t.t)}`}${t.desde === null ? '' : `. Vendrían probablemente del ${hacia(t.desde)}`}.`;

  function pintaPanel() {
    if ($('panel-tiempo').hidden) return;
    const s = Date.now() / 1000, p = tiempo.prevision, r = tiempo.radar, l = [];
    const u = p ? enHora(p, 'uv_index', s) : null;
    if (u !== null) {
      let max = 0, cuando = 0;
      p.time.forEach((t, i) => { if (t > s && new Date(t * 1000).getDate() === new Date().getDate() && p.uv_index[i] > max) { max = p.uv_index[i]; cuando = t; } });
      l.push(['Sol', `Índice UV ${uno(u)}, ${nivelUV(u)}.${max > u + 0.3 ? ` Hoy subirá hasta ${uno(max)} hacia las ${hora(cuando)}.` : ''}`]);
    }
    if (!r) l.push(['Radar', tiempo.fallos.radar || navigator.onLine === false ? 'No se ha podido consultar.' : 'Consultando…']);
    else if (r.cubre === false) l.push(['Radar', 'No hay cobertura de radar en esta zona.']);
    else if (!radarUtil()) l.push(['Radar', `La última imagen es de las ${hora(r.t)}: ya no sirve para avisar.`]);
    else {
      const v = r.v && Math.hypot(r.v.este, r.v.sur), n = r.nucleo;
      const mueve = v >= 8 ? ` ${r.estimado ? 'Según el viento en altura, se movería' : 'La lluvia se mueve'} desde el ${hacia((Math.atan2(-r.v.este, r.v.sur) * 180 / Math.PI + 360) % 360)} a unos ${Math.round(v / 5) * 5} km/h.` : '';
      l.push(['Radar', `${n ? textoNucleo(n) : 'No aparece lluvia intensa a menos de 100 km.'}${n || !r.estimado ? mueve : ''} Imagen de las ${hora(r.t)}.`]);
    }
    if (p) {
      const t = tormentaPrevista(p, s, 12), v = c => enHora(p, c, s);
      l.push(['Previsión', t ? textoPrevisto(t) : v('uv_index') === null ? 'La previsión guardada ya ha caducado.' : 'El modelo no prevé tormentas en las próximas 12 horas.']);
      if (v('wind_speed_10m') !== null) l.push(['Ahora', `${Math.round(v('temperature_2m'))} °C, viento de ${Math.round(v('wind_speed_10m'))} km/h y rachas de ${Math.round(v('wind_gusts_10m'))} km/h.`]);
      if (Date.now() - p.bajada > 90 * MIN) l.push(['', `Previsión descargada a las ${hora(p.bajada / 1000)}.`]);
    } else l.push(['Previsión', tiempo.fallos.prevision || navigator.onLine === false ? 'No se ha podido consultar. Se volverá a intentar.' : 'Consultando…']);
    $('tiempo-datos').replaceChildren(...l.map(([a, b]) => {
      const e = document.createElement('p');
      if (a) { const f = document.createElement('strong'); f.textContent = a + ': '; e.append(f); }
      e.append(b);
      return e;
    }));
    if (lugar) {
      const la = lugar.lat.toFixed(2), lo = lugar.lon.toFixed(2);
      $('va-windy').href = `https://www.windy.com/?radar,${la},${lo},9`;
      $('va-meteoblue').href = `https://www.meteoblue.com/es/tiempo/maps/index#coords=8/${la}/${lo}`;
    }
  }

  $('o-uv').value = opciones.avisoUV;
  $('o-uv').onchange = e => { opciones.avisoUV = +e.target.value; guarda(); mira(); };
  $('o-tormentas').checked = opciones.tormentas;
  $('o-tormentas').onchange = e => { opciones.tormentas = e.target.checked; guarda(); mira(); };
  $('ejemplo').onclick = () => {
    avisa('ejemplo-sol', 'EJEMPLO. ' + textoSol(9), false);
    avisa('ejemplo-radar', 'EJEMPLO. ' + textoNucleo({ d: 22, rumbo: 225, dbz: 50, eta: 35, nivel: 2 }), true);
    abre(false);
  };
  $('tiempo-cierra').onclick = () => abre(false);
  function abre(si) {
    $('panel-tiempo').hidden = !si;
    $('tiempo').setAttribute('aria-expanded', si);
    pintaPanel();
  }

  let tMira = 0;
  return {
    abre,
    entra(m) { real = m === 'camara'; lugar = null; tiempo.olvida(); cola.length = 0; pintaAlerta(); radar.nivel = radar.ultimo = previsto.nivel = previsto.ultimo = 0; },
    vigila(l) {
      lugar = l;
      tiempo.vigila(l.lat, l.lon);
      if (Date.now() - tMira > MIN) { tMira = Date.now(); mira(); pintaPanel(); }
    },
    pintaPanel,
    /** Aviso pendiente, para mostrarlo también en reposo. */
    alerta: () => cola[0]?.texto || '',
    /** Etiquetas de la pantalla: [texto, malo]. */
    etiquetas() {
      const p = tiempo.prevision, u = p ? enHora(p, 'uv_index', Date.now() / 1000) : null, r = radarUtil(), n = r?.nucleo;
      const uv = u === null ? ['', false] : [`UV ${Math.round(u)} · ${nivelUV(u)}`, Math.round(u) >= 8];
      const sin = tiempo.radar || tiempo.fallos.radar || navigator.onLine === false;
      return { uv, radar: n ? [`⚡ ${distancia(n.d * 1000)} ${hacia(n.rumbo)}${n.eta === null ? '' : ` · ${n.eta < 10 ? '<10' : Math.round(n.eta / 5) * 5} min`}`, true]
        : r ? ['Radar: sin lluvia intensa', false] : sin && lugar ? ['Radar: sin datos', true] : ['', false] };
    },
    /** Dirección del núcleo, para señalarla en la brújula. */
    nucleo: () => radarUtil()?.nucleo || null,
  };
}
