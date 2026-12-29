// Textos, etiquetas y avisos del tiempo.
import { distancia } from './dibujo.js';
import { PUNTOS } from './cinta.js';
import { CLASES, claseFWI } from './incendio.js';
import { Repeticion, aAltitud, componentes, enHora, horaria, nivelUV, tormentaPrevista } from './meteo.js';
import { Tiempo } from './tiempo.js';

const $ = id => document.getElementById(id);
const MIN = 60000;
const hacia = r => PUNTOS[Math.round(r / 45) % 8];
const hora = s => new Date(s * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const uno = n => n.toFixed(1).replace('.', ',');

/** «cara 18 · dcha 12»: solo las partes que se notan. */
export function textoComponentes({ cara, derecha }) {
  const c = Math.round(Math.abs(cara)), d = Math.round(Math.abs(derecha));
  return [c >= 2 && `${cara > 0 ? 'cara' : 'cola'} ${c}`, d >= 2 && `${derecha > 0 ? 'dcha' : 'izq'} ${d}`].filter(Boolean).join(' · ');
}

export const textoSol = u => `Índice UV ${Math.round(u)}, ${nivelUV(u)}. Es buen momento para ponerse protector solar, también en labios, nariz y orejas. La nieve y la altitud aumentan la radiación.`;
export function textoNucleo(n) {
  const que = n.dbz >= 50 ? 'Tormenta fuerte, con posible granizo,' : 'Lluvia muy intensa, posible tormenta,';
  if (n.d < 5) return `${que} encima o muy cerca. Conviene alejarse de crestas, cumbres y árboles aislados.`;
  const llega = n.eta === null ? '' : n.eta < 10 ? ' Podría llegar en pocos minutos.' : ` Podría llegar en unos ${Math.round(n.eta / 5) * 5} minutos.`;
  return `${que} a ${distancia(n.d * 1000)} hacia el ${hacia(n.rumbo)}.${llega}${n.nivel === 2 ? ' Conviene ir dejando crestas y cumbres.' : ''}`;
}

// Lo mismo, repartido para la banda de aviso: título, cifra grande, detalle y consejo.
const enMin = n => n.eta === null ? '' : n.eta < 10 ? 'en pocos minutos' : `en unos ${Math.round(n.eta / 5) * 5} min`;
export const avisoSol = u => ({ icono: 'sol', titulo: `Radiación solar ${nivelUV(u).replace(/o$/, 'a')}`, cifra: `UV ${Math.round(u)}`, sub: 'toca protector solar',
  consejo: 'También en labios, nariz y orejas. La nieve y la altitud la aumentan.', texto: textoSol(u) });
export const avisoNucleo = n => ({ icono: 'rayo', titulo: n.dbz >= 50 ? 'Tormenta fuerte' : 'Lluvia muy intensa', texto: textoNucleo(n),
  cifra: n.d < 5 ? 'Encima' : `${distancia(n.d * 1000)} ${hacia(n.rumbo)}`, sub: n.d < 5 ? 'o muy cerca' : enMin(n),
  consejo: n.d < 5 ? 'Conviene alejarse de crestas, cumbres y árboles aislados.' : n.nivel === 2 ? 'Conviene ir dejando crestas y cumbres.' : n.dbz >= 50 ? 'Posible granizo.' : 'Posible tormenta.' });

const ICONOS = {
  rayo: 'M13 2 5 14h6l-2 8 9-13h-6z', alud: 'M2 20 9 6l4 7 2-3 7 10zM15 4h.01M19 7h.01M17 2h.01',
  sol: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 1.500v2.500M12 20v2.500M1.500 12H4M20 12h2.500M4.600 4.600l1.800 1.800M17.600 17.600l1.800 1.800M4.600 19.400l1.800-1.800M17.600 6.400l1.800-1.800',
  luna: 'M19 14.500A8 8 0 1 1 9.500 5a6.500 6.500 0 0 0 9.500 9.500Z', nube: 'M7 18a4 4 0 1 1 .8-7.900A5.500 5.500 0 0 1 18 12a3 3 0 0 1 0 6Z',
  lluvia: 'M7 14a4 4 0 1 1 .8-7.900A5.500 5.500 0 0 1 18 8a3 3 0 0 1 0 6ZM8 17l-1 4M12.500 17l-1 4M17 17l-1 4',
  nieve: 'M7 14a4 4 0 1 1 .8-7.900A5.500 5.500 0 0 1 18 8a3 3 0 0 1 0 6ZM8 18.500h.01M12 20.500h.01M16 18.500h.01', niebla: 'M4 8h16M2 12h16M6 16h16',
};
const NOMBRE = { rayo: 'tormenta', sol: 'despejado', luna: 'despejado', nube: 'nubes', lluvia: 'lluvia', nieve: 'nieve', niebla: 'niebla' };
/** Icono de un código del tiempo de la OMM. */
export const iconoTiempo = (c, noche) => c >= 95 ? 'rayo' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'nieve' : c >= 51 ? 'lluvia' : c === 45 || c === 48 ? 'niebla' : c >= 2 ? 'nube' : noche ? 'luna' : 'sol';

const SVG = 'http://www.w3.org/2000/svg';
const crea = (n, clase, ...hijos) => { const e = document.createElement(n); if (clase) e.className = clase; e.append(...hijos); return e; };
const svg = (n, at, ...hijos) => { const e = document.createElementNS(SVG, n); for (const k in at) e.setAttribute(k, at[k]); e.append(...hijos); return e; };
const icono = n => svg('svg', { viewBox: '0 0 24 24', class: 'icono ' + n, 'aria-hidden': 'true' }, svg('path', { d: ICONOS[n] }));

/** Esfera con el norte arriba: dónde está la lluvia fuerte y hacia dónde va. */
function esfera(n, v) {
  const s = svg('svg', { viewBox: '-54 -54 108 108', class: 'esfera', 'aria-hidden': 'true' });
  for (const r of [16, 32, 48]) s.append(svg('circle', { r, class: 'aro' }));
  s.append(svg('path', { d: 'M0-48v8M0 48v-8M-48 0h8M48 0h-8', class: 'aro' }), Object.assign(svg('text', { x: 0, y: -29, class: 'norte' }), { textContent: 'N' }), svg('circle', { r: 3.5, class: 'yo' }));
  if (n) {
    const a = n.rumbo * Math.PI / 180, r = Math.max(9, Math.min(46, Math.sqrt(n.d / 100) * 48)), px = r * Math.sin(a), py = -r * Math.cos(a), m = v ? Math.hypot(v.este, v.sur) : 0;
    if (m >= 8) { const q = 15 / m; s.append(svg('path', { d: `M${px} ${py}l${v.este * q} ${v.sur * q}`, class: 'va' })); }
    s.append(svg('circle', { cx: px, cy: py, r: 7, class: 'foco' }));
  }
  return s;
}

/** «dame»: {opciones, guarda, suena, cambia}. */
export function preparaTiempo({ opciones, guarda, suena, cambia }) {
  let visto = 0;
  try { visto = +localStorage.getItem('visor-sol') || 0; } catch { /* igual */ }
  const sol = new Repeticion(visto), radar = new Repeticion(), previsto = new Repeticion(), cola = [];
  let lugar = null, real = false, suelo = null;
  /** Temperatura prevista, llevada a la altitud del suelo que se pisa. */
  const aqui = t => t == null ? null : aAltitud(t, tiempo.prevision?.altitud, suelo);
  const tiempo = new Tiempo(() => { mira(); cambia(); });

  /** Radar reciente y con cobertura; si no, no se saca ninguna conclusión de él. */
  const radarUtil = () => {
    const r = tiempo.radar;
    return r && r.cubre !== false && Date.now() / 1000 - r.t < 2400 ? r : null;
  };

  /** «aviso»: {icono, titulo, cifra, sub, consejo, texto, marca}; «texto» es la versión para el reposo. */
  function avisa(tipo, aviso, grave) {
    const i = cola.findIndex(a => a.tipo === tipo);
    if (i >= 0) cola.splice(i, 1);
    grave ? cola.unshift({ tipo, ...aviso, grave }) : cola.push({ tipo, ...aviso, grave });
    suena(); pintaAlerta();
  }
  function pintaAlerta() {
    const a = cola[0];
    $('alerta').hidden = !a;
    if (!a) return;
    $('alerta-icono').setAttribute('d', ICONOS[a.icono]);
    $('alerta-marca').textContent = [a.marca, cola.length > 1 && `1 de ${cola.length} avisos`].filter(Boolean).join(' · ');
    $('alerta-titulo').textContent = a.titulo;
    $('alerta-cifra').textContent = a.cifra;
    $('alerta-sub').textContent = a.sub;
    $('alerta-cifras').hidden = !a.cifra;
    $('alerta-texto').textContent = a.consejo;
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
      avisa('sol', avisoSol(u), false);
    }
    if (!opciones.tormentas) return;
    const r = radarUtil();
    if (r) {
      const nivel = r.nucleo?.nivel || 0;
      if (radar.toca(nivel, (nivel === 2 ? 20 : 60) * MIN, ms)) avisa('radar', avisoNucleo(r.nucleo), nivel === 2);
    }
    const t = p && tormentaPrevista(p, s);
    if (previsto.toca(t ? 1 : 0, 180 * MIN, ms)) avisa('previsto', { icono: 'rayo', titulo: 'Tormentas previstas', cifra: cuandoPrevista(t), sub: t.desde === null ? '' : `probablemente del ${hacia(t.desde)}`,
      consejo: 'Conviene tenerlo en cuenta para el horario y las salidas.', texto: textoPrevisto(t) }, false);
  }
  const cuandoPrevista = t => t.t - Date.now() / 1000 < 1800 ? 'Ahora' : hora(t.t);
  const textoPrevisto = t => `Hay tormentas previstas ${t.t - Date.now() / 1000 < 1800 ? 'para esta hora' : `hacia las ${hora(t.t)}`}${t.desde === null ? '' : `. Vendrían probablemente del ${hacia(t.desde)}`}.`;

  function pintaPanel() {
    if ($('panel-tiempo').hidden) return;
    const s = Date.now() / 1000, p = tiempo.prevision, r = tiempo.radar, util = radarUtil(), n = util?.nucleo, v = c => p ? enHora(p, c, s) : null;
    const sinRed = navigator.onLine === false, t = p && tormentaPrevista(p, s, 12);

    // 1. Lo primero, las tormentas. La falta de datos nunca se presenta como buena noticia.
    let nivel = '', marca = 'Radar', titulo, cifra = '', sub = '', detalle = '';
    if (n) {
      const a = avisoNucleo(n);
      nivel = n.nivel === 2 ? 'mal' : 'atento'; ({ titulo, cifra, sub } = a); detalle = a.consejo;
    } else if (util) { titulo = 'Sin lluvia fuerte'; sub = 'a menos de 100 km'; }
    else {
      nivel = 'sin';
      titulo = r?.cubre === false ? 'Sin cobertura de radar' : r ? 'Radar sin actualizar' : tiempo.fallos.radar || sinRed ? 'Radar sin datos' : 'Consultando el radar…';
      detalle = r?.cubre === false ? 'En esta zona no se puede ver la lluvia.' : r ? `La última imagen es de las ${hora(r.t)}: ya no sirve para avisar.` : tiempo.fallos.radar || sinRed ? 'No se ha podido consultar.' : '';
    }
    if (util) {
      const m = util.v && Math.hypot(util.v.este, util.v.sur);
      marca = `Radar de las ${hora(r.t)}`;
      if (m >= 8 && (n || !r.estimado)) detalle += ` ${r.estimado ? 'Según el viento en altura, se movería' : 'La lluvia se mueve'} desde el ${hacia((Math.atan2(-util.v.este, util.v.sur) * 180 / Math.PI + 360) % 360)} a unos ${Math.round(m / 5) * 5} km/h.`;
    }
    const caja = crea('div', '', crea('small', '', (tiempo.simulado ? 'Simulación · ' : '') + marca), crea('strong', '', titulo));
    if (cifra) caja.append(crea('b', 'cifra', cifra));
    if (sub) caja.append(crea('span', 'sub', sub));
    const l = [crea('div', `ahora ${nivel}`, esfera(n, util?.v), caja, detalle && crea('p', '', detalle.trim()))];
    if (t) l.push(crea('p', `previsto ${n ? '' : 'solo'}`, icono('rayo'), crea('span', '', textoPrevisto(t))));
    else if (p && v('uv_index') !== null) l.push(crea('p', 'previsto nada', crea('span', '', 'El modelo no prevé tormentas en las próximas 12 horas.')));
    $('tiempo-ahora').replaceChildren(...l);

    // 2. Radiación y viento.
    const u = v('uv_index'), c = [], num = (k, f = 1) => v(k) === null ? '–' : String(Math.round(v(k) * f));
    if (u !== null) {
      let max = 0, cuando = 0;
      p.time.forEach((x, i) => { if (x > s && new Date(x * 1000).getDate() === new Date().getDate() && p.uv_index[i] > max) { max = p.uv_index[i]; cuando = x; } });
      const escala = crea('div', 'escala-uv', crea('i'));
      escala.firstChild.style.left = Math.min(100, u / 12 * 100) + '%';
      c.push(crea('div', 'tarjeta uv' + (Math.round(u) >= 8 ? ' mal' : Math.round(u) >= 6 ? ' atento' : ''), crea('small', '', 'Índice UV'), crea('b', '', String(Math.round(u))), crea('span', '', nivelUV(u)), escala,
        max > u + 0.3 ? crea('p', '', `Máximo de hoy: ${uno(max)}, hacia las ${hora(cuando)}`) : ''));
      const racha = v('wind_gusts_10m');
      c.push(crea('div', 'tarjeta' + (racha >= 70 ? ' mal' : racha >= 50 ? ' atento' : ''), crea('small', '', 'Rachas'), crea('b', '', num('wind_gusts_10m')), crea('span', '', 'km/h'), crea('p', '', `Viento medio: ${num('wind_speed_10m')} km/h${horaria(p, 'wind_direction_10m', s) === null ? '' : ', del ' + hacia(horaria(p, 'wind_direction_10m', s))}`)));
      c.push(crea('div', 'tarjeta', crea('small', '', 'Temperatura'), crea('b', '', (v('temperature_2m') === null ? '–' : Math.round(aqui(v('temperature_2m')))) + '°'),
        crea('p', '', [v('apparent_temperature') !== null && `Sensación: ${Math.round(aqui(v('apparent_temperature')))}°`, v('relative_humidity_2m') !== null && `Humedad: ${num('relative_humidity_2m')} %`].filter(Boolean).join('. '))));
    } else c.push(crea('p', 'nota ancho', p ? 'La previsión guardada ya ha caducado.' : tiempo.fallos.prevision || sinRed ? 'No se ha podido consultar la previsión. Se volverá a intentar.' : 'Consultando la previsión…'));
    const f = tiempo.indiceFuego(s), man = tiempo.indiceFuego(s + 86400);
    if (f !== null) {
      const k = claseFWI(f), escala = crea('div', 'escala-uv fuego', crea('i'));
      escala.firstChild.style.left = Math.min(100, f / 60 * 100) + '%';
      c.push(crea('div', 'tarjeta uv' + (k >= 4 ? ' mal' : k === 3 ? ' atento' : ''), crea('small', '', 'Peligro de incendio hoy, estimado'), crea('b', '', CLASES[k]), escala,
        crea('p', '', `Índice FWI ${Math.round(f)}${man === null ? '' : `. Mañana: ${CLASES[claseFWI(man)]}`}. ${k >= 3 ? 'Conviene no usar fuego y mirar si hay accesos cerrados. ' : ''}Emergencias: 112.`)));
    } else c.push(crea('p', 'nota ancho', tiempo.fallos.fuego || sinRed ? 'Peligro de incendio: sin datos.' : 'Calculando el peligro de incendio…'));
    if (p && Date.now() - p.bajada > 90 * MIN) c.push(crea('p', 'nota ancho', `Previsión descargada a las ${hora(p.bajada / 1000)}.`));
    $('tiempo-datos').replaceChildren(...c);

    // 3. Horas siguientes.
    const horas = [];
    if (p) for (let i = 0; i < p.time.length && horas.length < 12; i++) {
      if (p.time[i] + 3600 <= s) continue;
      const h = new Date(p.time[i] * 1000).getHours(), que = iconoTiempo(p.weather_code[i], h < 7 || h > 20);
      const e = crea('div', que === 'rayo' ? 'mal' : '', crea('small', '', horas.length ? h + ' h' : 'Ahora'), icono(que), crea('b', '', p.temperature_2m[i] == null ? '–' : Math.round(aqui(p.temperature_2m[i])) + '°'),
        crea('span', '', p.wind_gusts_10m[i] == null ? '' : Math.round(p.wind_gusts_10m[i]) + ' km/h'));
      e.setAttribute('role', 'img');
      e.setAttribute('aria-label', `${h} horas: ${NOMBRE[que]}, ${e.children[2].textContent}, rachas de ${e.children[3].textContent}`);
      horas.push(e);
    }
    $('tiempo-horas').replaceChildren(...(horas.length ? horas : [crea('p', 'nota', 'Sin previsión por ahora.')]));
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
    avisa('ejemplo-sol', { ...avisoSol(9), marca: 'Ejemplo' }, false);
    avisa('ejemplo-radar', { ...avisoNucleo({ d: 22, rumbo: 225, dbz: 50, eta: 35, nivel: 2 }), marca: 'Ejemplo' }, true);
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
    abre, avisa,
    entra(m) { real = m === 'camara'; lugar = suelo = null; tiempo.olvida(); cola.length = 0; pintaAlerta(); radar.nivel = radar.ultimo = previsto.nivel = previsto.ultimo = 0; },
    vigila(l, h) {
      lugar = l; suelo = h ?? null;
      tiempo.vigila(l.lat, l.lon);
      if (Date.now() - tMira > MIN) { tMira = Date.now(); mira(); pintaPanel(); }
    },
    pintaPanel,
    /** Aviso pendiente, para mostrarlo también en reposo. */
    alerta: () => cola[0]?.texto ? (cola[0].marca ? cola[0].marca.toUpperCase() + '. ' : '') + cola[0].texto : '',
    /** Datos y avisos inventados, siempre marcados como simulación. */
    simula(datos) {
      tiempo.simula(datos);
      const marca = 'Simulación';
      avisa('sol', { ...avisoSol(enHora(datos.prevision, 'uv_index', Date.now() / 1000)), marca }, false);
      avisa('alud', { icono: 'alud', titulo: 'Zona de aludes', cifra: 'Peligro 3', sub: 'notable, a tu altitud', consejo: 'Conviene leer el boletín completo.', texto: '', marca }, true);
      avisa('radar', { ...avisoNucleo(datos.radar.nucleo), marca }, true);
    },
    /** 2 con tormenta cerca, 1 si hay algo que mirar. */
    nivel() {
      const n = radarUtil()?.nucleo, p = tiempo.prevision;
      return n?.nivel === 2 ? 2 : n || (p && tormentaPrevista(p, Date.now() / 1000)) ? 1 : 0;
    },
    /** Etiquetas de la pantalla: [texto, malo]. */
    etiquetas(rumbo) {
      const p = tiempo.prevision, u = p ? enHora(p, 'uv_index', Date.now() / 1000) : null, r = radarUtil(), n = r?.nucleo;
      const s = Date.now() / 1000, t = p ? aqui(enHora(p, 'temperature_2m', s)) : null, h = p ? enHora(p, 'relative_humidity_2m', s) : null, f = tiempo.indiceFuego(s);
      const st = p ? aqui(enHora(p, 'apparent_temperature', s)) : null, vv = p ? enHora(p, 'wind_speed_10m', s) : null, vd = p ? horaria(p, 'wind_direction_10m', s) : null;
      const uv = u === null ? ['', false] : [`${Math.round(u)} ${nivelUV(u)}`, Math.round(u) >= 8];
      const sin = tiempo.radar || tiempo.fallos.radar || navigator.onLine === false;
      return { uv, sens: [st === null ? '' : `${Math.round(st)}°`],
        viento: [vv === null ? '' : `${Math.round(vv)} km/h${vd === null || vv < 1 ? '' : ' ' + hacia(vd)}`, vv >= 50],
        comp: vv === null || vd === null || rumbo === null || vv < 1 ? null : { texto: textoComponentes(componentes(vv, vd, rumbo)), giro: vd + 180 - rumbo },
        temp: [t === null ? '' : `${Math.round(t)}°`], hum: [h === null ? '' : `${Math.round(h)} %`],
        fuego: f !== null ? [CLASES[claseFWI(f)], claseFWI(f) >= 3] : tiempo.fallos.fuego && lugar ? ['sin datos', true] : ['', false], radar: n ? [`${distancia(n.d * 1000)} ${hacia(n.rumbo)}${n.eta === null ? '' : `\nen ${n.eta < 10 ? '<10' : Math.round(n.eta / 5) * 5} min`}`, true]
        : r ? ['sin lluvia fuerte', false] : sin && lugar ? ['sin datos', true] : ['', false] };
    },
    /** Dirección del núcleo, para señalarla en la brújula. */
    nucleo: () => radarUtil()?.nucleo || null,
  };
}
