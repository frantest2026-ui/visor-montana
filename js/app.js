import { RAD, distanciaRumbo, normaliza360, teselaX, teselaY } from './geo.js';
import { Orientacion, baseMirando, corrige, elevacionDe, rumboDe } from './orientacion.js';
import { Dibujo, distancia, metros, miles } from './dibujo.js';
import { PUNTOS, pintaCinta } from './cinta.js';
import { Desnivel, pintaAltimetro } from './altimetro.js';
import { pintaHueco, pintaPerfil } from './perfil.js';
import { boletines, conCartografia, resumenTrack, tramoDe, urlAludes } from './aludes.js';
import { NOMBRE_GRADO, bandas, gradoArriba, gradoEn, gradoTrack, regionDe, tablaGrados, tramoAltitud, vigente } from './boletin.js';
import { Boletines } from './boletines.js';
import { INICIO, TRACK, tiempoSimulado } from './ejemplo.js';
import { pintadoEn, url as urlMapa, urlFoto } from './mapa.js';
import { Repeticion } from './meteo.js';
import { Velocidad } from './velocidad.js';
import { TEMAS, pal, ponPaleta } from './temas.js';
import { preparaTiempo } from './panelmeteo.js';
import { Track, leeGPX } from './track.js';
import { preparaZonas } from './panelzonas.js';

const $ = id => document.getElementById(id);
const LUGARES = [
  { n: 'Peñalara, sierra de Guadarrama', lat: 40.8502, lon: -3.9561, rumbo: 190, el: -4 },
  { n: 'Ordesa, Pirineo aragonés', lat: 42.6497, lon: -0.0610, rumbo: 105, el: 12 },
  { n: 'Mulhacén, Sierra Nevada', lat: 37.0534, lon: -3.3114, rumbo: 290, el: -4 },
  { n: 'Teide, Tenerife', lat: 28.2724, lon: -16.6425, rumbo: 240, el: -8 },
];

// ---------- Opciones ----------
const opciones = { crestas: true, curvas: true, altitudes: true, cumbres: true, collados: true, aguas: true, track: true, corona: true, aire: true, regla: true, tormentas: true, avisoUV: 8, grafica: true, guantes: false, tema: 'dia', pendiente: false, aludes: false, mapa: false, mapaOpacidad: 60, paso: 50, alcance: 50000, ahorro: true, sonido: true, opacidad: 90, campo: 65, altura: 2, sabeEsconder: false };
try {
  const g = JSON.parse(localStorage.getItem('visor-opciones') || '{}');
  for (const k in opciones) if (typeof g[k] === typeof opciones[k]) opciones[k] = g[k];
} catch { /* sin almacenamiento, valen las de fábrica */ }
opciones.altura = 2; // depende del sitio: no se arrastra de un día a otro
const guarda = () => { try { localStorage.setItem('visor-opciones', JSON.stringify(opciones)); } catch { /* igual */ } };

// ---------- Estado ----------
const orient = new Orientacion();
let dibujo, modo = null;          // null, 'camara' o 'demo'
let sesion = 0;                   // cambia al entrar o salir; descarta respuestas tardías
let aMano = false;                // sin sensores: se mira arrastrando
let mirada = { rumbo: 0, el: 0 };
let ajuste = { rumbo: 0, el: 0, ladeo: 0 };
let zoom = 1;                     // solo al ajustar: amplía a la vez la cámara y el dibujo
let ajustando = false, pendiente = true, movido = false;
let reposo = null, tAbajo = 0;    // null, 'auto' (mirando al suelo) o 'manual'
let intentos = 0;                 // reintentos seguidos de descarga, para espaciarlos
let meteo = null;
const tumbado = matchMedia('(max-height: 480px) and (orientation: landscape)'); // la misma condición que en la hoja de estilo
let simula = null;                // en la simulación, {propio}: el track del usuario, para devolvérselo al salir
let andado = new Desnivel();       // subido y bajado desde que se abrió la cámara
let gps = null, observador = null, infoMalla = null;
let flujo = null, vigia = null, despierto = null;
let textoCarga = '', errorCarga = '', errorGPS = '', errorCamara = '', errorNombres = '';

const pide = () => { pendiente = true; };
const pantalla = () => normaliza360(screen.orientation?.angle ?? window.orientation ?? 0);

// ---------- Terreno ----------
const obrero = new Worker(new URL('./trabajador.js', import.meta.url), { type: 'module' });
let peticion = 0, cargando = false, tReintento = 0;
obrero.onerror = () => { errorCarga = 'No se ha podido preparar el relieve en este navegador.'; cargando = false; estado(); };
obrero.onmessage = ({ data }) => {
  if (data.tipo === 'rios') { $('v-aguas').textContent = data.estado; return; }
  if (data.id !== peticion || !modo) return;
  if (data.tipo === 'track') {
    if (!track || data.version !== versionTrack) return;
    dibujo.ponTrack(data);
    if (data.pend) {
      // Lo ya comprobado al pasar por otros sitios se conserva.
      if (pendTrack) data.pend.forEach((g, i) => { if (g === g) pendTrack[i] = g; });
      else pendTrack = data.pend;
      pintaRuta(); pintaAludes();
    }
    if (!track.conAltitud) {
      if (data.alturas) track.ponAlturas(data.alturas);
      pintaRuta();
    }
    pide();
    return;
  }
  if (data.tipo === 'nombres') {
    dibujo.ponNombres(data.nombres);
    errorNombres = data.fallo ? 'No se han podido descargar los nombres.' : '';
    estado(); pide();
    return;
  }
  if (data.tipo === 'avance') {
    textoCarga = data.hechas < data.todas ? `Cargando el relieve: ${data.hechas} de ${data.todas}` : 'Calculando lo que se ve…';
  } else {
    cargando = false; textoCarga = '';
    if (data.tipo === 'error') {
      errorCarga = navigator.onLine === false ? 'Sin conexión: no se ha podido descargar el relieve.' : data.mensaje + '. Se volverá a intentar.';
      tReintento = proximo();
    } else {
      errorCarga = data.fallos ? `Faltan ${data.fallos} de ${data.total} partes del relieve: el dibujo puede estar incompleto.` : '';
      if (data.fallos) tReintento = proximo();
      else { tReintento = 0; intentos = 0; }
      infoMalla = data;
      // Solo cuenta el desnivel de verdad caminado, no el de la demostración.
      if (modo === 'camara') { andado.anota(data.suelo, data.fino ? 5 : data.oficial ? 25 : 0); andado.pasa(data.lat, data.lon, data.suelo); }
      pintaRuta();
      dibujo.sube(data);
      centraImagen(data);
      cambiaAludes();
    }
  }
  estado(); pide();
};
const RESERVA = 'Copernicus EU-DEM · Terrain Tiles (Mapzen, AWS)';

/** Sin cobertura, insistir a menudo solo gasta batería: 15 s, 30 s… hasta 5 minutos. */
const proximo = () => performance.now() + Math.min(300000, 15000 * 2 ** intentos++);

function pideMalla(lat, lon) {
  observador = { lat, lon };
  cargando = true; tReintento = 0; errorCarga = '';
  textoCarga ||= 'Preparando el relieve…';
  obrero.postMessage({ id: ++peticion, lat, lon, alcance: opciones.alcance, alturaOjo: opciones.altura, rios: opciones.aguas, pendiente: opciones.pendiente });
  estado();
}
const rehazMalla = () => observador && pideMalla(observador.lat, observador.lon);

// ---------- Sensores ----------
let permiso = true;              // permiso de movimiento del iPhone
let tSensor = 0, tEscucha = 0;   // última lectura y último intento de reactivar los sensores
const pidePermiso = typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission;

/** Volver a apuntarse a los eventos hace que el iPhone arranque de nuevo los sensores. */
function escucha() {
  tEscucha = performance.now();
  for (const [n, f] of [['deviceorientation', alMover], ['deviceorientationabsolute', alMoverAbs]]) {
    removeEventListener(n, f); addEventListener(n, f);
  }
}
/** El iPhone envía lecturas sin parar; otros móviles callan si están quietos. */
const parados = () => !!pidePermiso && modo === 'camara' && !aMano && !!orient.base && performance.now() - tSensor > 2500;

function vigilaSensores(t) {
  if (modo === 'camara' && !document.hidden && permiso && t - tSensor > 2500 && t - tEscucha > 4000) escucha();
}

/** Debe llamarse dentro de un toque: el iPhone solo muestra así la pregunta. */
async function activaBrujula() {
  if (pidePermiso) permiso = await DeviceOrientationEvent.requestPermission().then(r => r === 'granted', () => false);
  escucha(); estado(); pide();
}

function alMover(e) {
  if (modo !== 'camara') return;
  if (Number.isFinite(e.alpha)) tSensor = performance.now();
  orient.relativo(e, pantalla(), performance.now());
  if (orient.base) { aMano = false; movido = true; }
}
function alMoverAbs(e) {
  if (modo !== 'camara') return;
  if (Number.isFinite(e.alpha)) tSensor = performance.now();
  orient.absoluto(e, pantalla(), performance.now());
  if (orient.base) { aMano = false; movido = true; }
}

let marcha = new Velocidad();
function alSituar(p) {
  const c = p.coords;
  errorGPS = '';
  marcha.anota(c, Date.now());
  gps = { lat: c.latitude, lon: c.longitude, precision: c.accuracy };
  if (!observador) pideMalla(gps.lat, gps.lon);
  else if (!cargando) {
    // Se rehace al desplazarse de verdad, no por el baile normal del GPS.
    const { d } = distanciaRumbo(observador.lat, observador.lon, gps.lat, gps.lon);
    if (d > Math.max(25, gps.precision)) pideMalla(gps.lat, gps.lon);
    else if (observador.precision > 60 && gps.precision < observador.precision / 3 && d > 10) pideMalla(gps.lat, gps.lon);
  }
  observador.precision ??= gps.precision;
  sigueTrack();
  estado();
}
function alFallarGPS(e) {
  errorGPS = e.code === 1 ? 'Sin permiso de ubicación no se puede saber qué montañas tienes delante. Se activa en los ajustes del navegador.'
    : 'Buscando la ubicación… A cielo abierto llega antes.';
  estado();
}

async function mantenDespierto() {
  try { despierto = await navigator.wakeLock?.request('screen'); } catch { /* no es imprescindible */ }
}

async function abreCamara(s) {
  try {
    const f = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: opciones.ahorro ? 1280 : 1920 }, height: { ideal: opciones.ahorro ? 720 : 1080 } },
    });
    if (s !== sesion || reposo || flujo) { f.getTracks().forEach(t => t.stop()); return; }
    flujo = f;
    $('video').srcObject = f;
    await $('video').play().catch(() => {});
  } catch (e) {
    if (s !== sesion) return;
    errorCamara = e.name === 'NotAllowedError' ? 'Sin permiso de cámara: se muestra solo el dibujo.' : 'No se ha podido abrir la cámara: se muestra solo el dibujo.';
  }
  estado(); pide();
}

// ---------- Reposo y sonido ----------
function apagaCamara() {
  flujo?.getTracks().forEach(t => t.stop());
  flujo = null; $('video').srcObject = null;
}

function ponReposo(tipo) {
  if (modo !== 'camara' || reposo === tipo) return;
  reposo = tipo; tAbajo = 0;
  $('reposo').hidden = !tipo;
  if (tipo) {
    abrePanel(false);
    apagaCamara(); dibujo.limpia();
    $('reposo-ayuda').textContent = 'En reposo para ahorrar batería. ' + (tipo === 'auto' ? 'Levanta el móvil o toca dos veces para volver.' : 'Toca dos veces para volver.');
  } else { errorCamara = ''; abreCamara(sesion); }
  estado(); pide();
}

function vigilaReposo(t) {
  if (modo !== 'camara' || !orient.base || aMano) return;
  const el = elevacionDe(orient.base);
  if (reposo === 'auto') { if (el > -45) ponReposo(null); return; }
  if (reposo || !opciones.ahorro || ajustando || !$('panel').hidden || !$('panel-tiempo').hidden || el > -60) { tAbajo = 0; return; }
  tAbajo ||= t;
  if (t - tAbajo > 15000) ponReposo('auto');
}

let audio = null;
/** El audio solo se puede activar dentro de un toque: se deja listo al abrir la cámara. */
function preparaSonido() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  try { audio ??= new Audio(); audio.resume().catch(() => {}); } catch { /* sin sonido */ }
}
function suena() {
  if (!opciones.sonido || !audio) return;
  audio.resume().then(() => [0, 0.35, 0.7].forEach(d => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.3);
  })).catch(() => {});
}

// ---------- Entrar y salir ----------
function entra(m) {
  modo = m; sesion++; intentos = 0;
  reposo = null; $('reposo').hidden = true;
  orient.reinicia();
  ajuste = { rumbo: 0, el: 0, ladeo: 0 };
  textoAyuda = avisoVisto = '';
  aMano = m === 'demo';
  asoma();
  andado = new Desnivel(); marcha = new Velocidad();
  meteo.entra(m);
  observador = infoMalla = gps = null;
  errorCarga = errorGPS = errorCamara = errorNombres = textoCarga = '';
  dibujo.malla = null; dibujo.track = null; dibujo.ponNombres([]);
  track?.reinicia(); lugarTrack = null; recorre = false;
  document.body.classList.toggle('demo', m === 'demo');
  $('inicio').hidden = true; $('visor').hidden = false;
  $('ajustar').hidden = m === 'demo';
  ponAjuste(false);
  pintaRuta(); pintaAludes();
  dibujo.mide();
}

async function empiezaCamara() {
  $('fallo').textContent = '';
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.geolocation) {
    $('fallo').textContent = 'La cámara y la ubicación necesitan una dirección que empiece por https. La demostración sí funciona aquí.';
    return;
  }
  preparaSonido();
  // En iPhone este permiso debe pedirse lo primero, dentro del propio toque.
  permiso = true;
  if (pidePermiso) permiso = await DeviceOrientationEvent.requestPermission().then(r => r === 'granted', () => false);
  entra('camara');
  tSensor = 0; escucha();
  const s = sesion;
  mirada = { rumbo: 0, el: 0 };
  setTimeout(() => {
    if (s === sesion && !orient.base) { aMano = true; estado(); pide(); }
  }, permiso ? 2500 : 0);
  errorGPS = 'Buscando la ubicación…';
  estado();
  mantenDespierto();
  await abreCamara(s);
  if (s === sesion) vigia = navigator.geolocation.watchPosition(alSituar, alFallarGPS, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}

function leeCoordenadas(texto) {
  const m = texto.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  const p = m && [+m[1].replace(',', '.'), +m[2].replace(',', '.')];
  return p && Math.abs(p[0]) <= 80 && Math.abs(p[1]) <= 180 ? p : null;
}

/** Montaña y ortofoto reales, con un track y un tiempo inventados. */
function empiezaSimulacion() {
  $('fallo').textContent = '';
  simula = { propio: track };
  ponTrack(new Track(TRACK));
  const v = vistaTrack(INICIO);
  entra('demo');
  $('sello').hidden = false;
  mirada = { rumbo: v.rumbo, el: 9 };
  recorre = true;
  $('ruta-avance').value = INICIO / track.largo * 1000;
  lugarTrack = { ...track.situa(v.lat, v.lon), avance: INICIO, tocado: true };
  meteo.simula(tiempoSimulado(Date.now() / 1000));
  pintaRuta();
  pideMalla(v.lat, v.lon);
}

function empiezaDemo() {
  $('fallo').textContent = '';
  const i = $('lugar').value;
  let l = LUGARES[i];
  if (i === 'track' && track) l = vistaTrack(0);
  else if (!l) {
    const c = leeCoordenadas($('coordenadas').value);
    if (!c) {
      $('fallo').textContent = 'Escribe la latitud y la longitud, por ejemplo: 40.8502, -3.9561';
      return;
    }
    l = { lat: c[0], lon: c[1], rumbo: 0, el: 0 };
  }
  entra('demo');
  mirada = { rumbo: l.rumbo, el: l.el };
  recorre = i === 'track';
  if (recorre) { $('ruta-avance').value = 0; lugarTrack = track.situa(l.lat, l.lon); }
  pintaRuta();
  pideMalla(l.lat, l.lon);
}

function sale() {
  modo = null; sesion++; peticion++; cargando = false; tReintento = 0;
  reposo = null; $('reposo').hidden = true;
  apagaCamara();
  if (vigia !== null) navigator.geolocation.clearWatch(vigia);
  vigia = null;
  despierto?.release().catch(() => {}); despierto = null;
  document.body.classList.remove('demo');
  dibujo.malla = null; dibujo.limpia();
  abrePanel(false);
  $('sello').hidden = true;
  if (simula) { const { propio } = simula; simula = null; ponTrack(propio); }
  $('visor').hidden = true; $('inicio').hidden = false;
  if (hayNueva) location.reload();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden || modo !== 'camara') return;
  mantenDespierto();
  tSensor = performance.now(); escucha(); // al volver, los sensores pueden no arrancar solos
  if (reposo) return;
  if (flujo && flujo.getVideoTracks().every(t => t.readyState === 'ended')) abreCamara(sesion);
  else $('video').play().catch(() => {});
  pide();
});

// ---------- Vista ----------
/** Focal en píxeles CSS, según cómo recorta la pantalla la imagen de la cámara. */
function focal() {
  const v = $('video'), w = innerWidth, h = innerHeight;
  let largo = Math.max(w, h);
  if (modo === 'camara' && v.videoWidth) {
    largo = Math.max(v.videoWidth, v.videoHeight) * Math.max(w / v.videoWidth, h / v.videoHeight);
  }
  return zoom * largo / 2 / Math.tan(opciones.campo * RAD / 2);
}

function base() {
  if (aMano) return corrige(baseMirando(mirada.rumbo, mirada.el), 0, 0, ajuste.ladeo);
  const b = orient.actual();
  return b && corrige(b, ajuste.rumbo, ajuste.el, ajuste.ladeo);
}

// ---------- Track ----------
let track = null, versionTrack = 0, panelZonas = null;
let pendTrack = null;    // pendiente del terreno a lo largo del track
let lugarTrack = null;   // última posición sobre el track
let recorre = false;     // demostración que recorre el track

function mandaTrack() {
  obrero.postMessage({ tipo: 'track', track: track && {
    version: versionTrack, puntos: track.puntos, dist: track.dist, hitos: track.hitos, conAltitud: track.conAltitud } });
}

function ponTrack(nuevo) {
  track = nuevo; versionTrack++; lugarTrack = null; pendTrack = null;
  dibujo?.ponTrack(null);
  mandaTrack();
  const hay = !!track;
  $('track-quita').hidden = $('track-invierte').hidden = $('fila-track').hidden = !hay;
  panelZonas?.cambiaTrack(hay);
  const op = $('lugar').querySelector('[value=track]');
  if (hay && !op) $('lugar').add(new Option('Recorrer tu track', 'track'), 0);
  if (!hay) op?.remove();
  $('lugar').selectedIndex = 0; $('propias').hidden = true;
  if (hay) {
    const r = track.resta(0);
    $('track-resumen').textContent = `${track.nombre || 'Track sin nombre'}: ${km(r.d)}${desnivel(r)}`;
  } else $('track-resumen').textContent = 'Un archivo GPX, para verlo sobre el terreno y seguirlo. Se queda en tu móvil: no se envía a ningún sitio.';
}

function guardaTrack() {
  try {
    if (track) localStorage.setItem('visor-track', JSON.stringify({ nombre: track.nombre, puntos: track.puntos, hitos: track.hitos }));
    else localStorage.removeItem('visor-track');
    return true;
  } catch { return false; }
}

async function importa(archivo) {
  $('track-fallo').textContent = '';
  try {
    if (archivo.size > 30e6) throw new Error('El archivo es demasiado grande');
    ponTrack(new Track(leeGPX(await archivo.text())));
    if (!guardaTrack()) $('track-fallo').textContent = 'El track funciona, pero no cabe en la memoria del navegador: habrá que elegirlo otra vez la próxima.';
  } catch (e) { $('track-fallo').textContent = e.message + '.'; }
}

const km = d => (d / 1000).toFixed(d < 99950 ? 1 : 0).replace('.', ',') + ' km';
const desnivel = r => r.sube === null ? '' : ` · ↑ ${metros(r.sube)} · ↓ ${metros(r.baja)}`;

/** Punto del track y hacia dónde mirar para seguirlo. */
function vistaTrack(s) {
  const p = track.puntoEn(s), q = track.puntoEn(Math.min(track.largo, s + 300)), o = track.puntoEn(Math.max(0, s - 300));
  const rumbo = track.largo - s > 20 ? distanciaRumbo(p.lat, p.lon, q.lat, q.lon).rumbo : distanciaRumbo(o.lat, o.lon, p.lat, p.lon).rumbo;
  return { ...p, rumbo, el: -4 };
}

function sigueTrack() {
  if (!track || !gps) return;
  // Con una ubicación muy imprecisa es mejor no opinar.
  if (gps.precision <= 100) {
    const antes = lugarTrack?.fuera;
    lugarTrack = track.situa(gps.lat, gps.lon, gps.precision);
    if (lugarTrack.fuera && !antes) { navigator.vibrate?.([200, 100, 200]); suena(); }
  }
  pintaRuta(); pide();
}

function avisoTrack() {
  if (!track || !opciones.track || !lugarTrack || recorre || modo !== 'camara') return '';
  const hacia = `${distancia(lugarTrack.desvio)}, hacia el ${PUNTOS[Math.round(lugarTrack.rumbo / 45) % 8]}`;
  if (lugarTrack.fuera) return `Te has apartado del track: está a ${hacia}.`;
  return '';
}

/** Una casilla del panel inferior: etiqueta, valor y detalle. */
function celda(n, etiqueta, valor = '', detalle = '') {
  const [a, b, c] = $('dato' + n).children;
  $('dato' + n).hidden = !valor;
  a.textContent = etiqueta; b.textContent = valor; c.textContent = detalle;
}

let textoRuta = '';   // resumen para la pantalla de reposo
/** Regla de altitud, casillas y gráfica. Con track salen de él; sin track, de lo andado. */
function pintaRuta() {
  const conTrack = !!track && opciones.track && (modo === 'camara' || recorre), l = lugarTrack;
  const sobre = conTrack && l?.tocado && !l.fuera, s = sobre ? l.avance : null, perfil = conTrack && track.alturas;
  // Recorriendo el track en la demostración, la altitud es la del punto elegido.
  const h = perfil && recorre && sobre ? track.en(perfil, s) : infoMalla?.suelo ?? null;
  const sig = perfil && sobre ? track.siguiente(s) : null;
  let cota = null;
  textoRuta = '';

  if (sig) {
    cota = sig.h;
    const falta = sig.h - h;
    celda(1, { alto: 'Próximo alto', bajo: 'Próximo bajo', final: 'Final' }[sig.tipo], `${falta >= 0 ? '↑' : '↓'} ${metros(Math.abs(falta))}`, `${metros(sig.h)}·${distancia(sig.d)}`);
  } else if (h !== null && !sobre) {
    cota = (Math.floor(h / 100) + 1) * 100;
    celda(1, 'Siguiente cota', `↑ ${metros(cota - h)}`, metros(cota));
  } else celda(1);

  if (conTrack) {
    if (!l) { textoRuta = 'Track: esperando una ubicación precisa'; celda(2, 'Track', '···', 'esperando GPS'); }
    else if (!l.tocado) {
      const p = PUNTOS[Math.round(l.rumbo / 45) % 8];
      textoRuta = `El track está a ${distancia(l.desvio)}, hacia el ${p}`; celda(2, 'Track a', distancia(l.desvio), `hacia el ${p}`);
    } else {
      const r = track.resta(l.avance), fin = r.d < 30;
      textoRuta = fin ? 'Has llegado al final del track' : `Quedan ${km(r.d)}${desnivel(r)}`;
      celda(2, 'Queda', fin ? 'Final' : km(r.d), r.sube === null ? '' : `↑${miles(r.sube)} ↓${miles(r.baja)}`);
    }
    if (perfil) {
      const v = l?.tocado ? l.avance : 0; // al desviarse se conserva lo hecho
      celda(3, 'Desnivel', `↑${miles(track.en(track.sube, v))}/${miles(track.sube.at(-1))}`, `↓${miles(track.en(track.baja, v))}/${miles(track.baja.at(-1))}`);
    } else celda(3);
  } else if (modo === 'camara' && h !== null) {
    celda(2, 'Andado', distancia(andado.largo)); celda(3, 'Desnivel', `↑ ${metros(andado.sube)}`, `↓ ${metros(andado.baja)}`);
  } else { celda(2); celda(3); }

  pintaMarcha();
  $('ruta').hidden = [1, 2, 3, 4].every(n => $('dato' + n).hidden);
  const hay = perfil || (!conTrack && modo === 'camara' && andado.h.length > 1);
  // En horizontal la gráfica tiene su sitio al lado de los datos: vacía, explica cómo llenarla.
  const falta = hay || modo !== 'camara' || !tumbado.matches ? null
    : conTrack ? ['Perfil: el GPX no trae', 'altitudes. Saldrá al acercarte'] : ['Perfil: carga un GPX al', 'inicio o empieza a andar'];
  $('grafica').hidden = !(hay || falta) || !(opciones.grafica || recorre);
  $('casillas').setAttribute('aria-expanded', !$('grafica').hidden);
  $('ruta-avance').hidden = !recorre;
  colocaAltitud();
  if (!$('altitud').hidden) pintaAltimetro($('altimetro'), h, cota);
  if ($('grafica').hidden) return;
  if (falta) { pintaHueco($('ruta-perfil'), falta); return; }
  pintaPerfil($('ruta-perfil'), perfil
    ? { en: x => track.en(perfil, x), h: perfil, largo: track.largo, avance: l?.tocado ? l.avance : null, cota: sig && { s: s + sig.d, h: sig.h }, pend: opciones.pendiente ? pendTrack : null }
    : { en: x => andado.en(x), h: andado.h, largo: andado.largo, avance: andado.largo, cota: null });
}

/** Centra la regla en el hueco libre del lateral. */
/** Borde superior de los datos de abajo. En vertical bajan al esconderse los botones. */
const cimaPie = () => $('visor').lastElementChild.getBoundingClientRect().top
  + (!tumbado.matches && apartados() ? document.querySelector('nav').offsetHeight + 6 : 0);
/** Velocidad de marcha, entre lo andado y el desnivel. Sin lectura reciente, una raya. */
function pintaMarcha() {
  const v = modo === 'camara' ? marcha.texto(Date.now()) || '–' : simula ? '3,8 km/h' : '';
  celda(4, 'Velocidad', v.split(' ')[0], v && 'km/h');
}
function colocaAltitud() {
  const e = $('altitud'), y = $('leyenda'), lejos = apartados();
  $('visor').style.setProperty('--baja', document.querySelector('nav').offsetHeight + 6 + 'px');
  $('visor').style.setProperty('--bajo-rumbo', Math.round($('rumbo').getBoundingClientRect().bottom - $('visor').firstElementChild.getBoundingClientRect().top + 4) + 'px');
  const base = $('estado').getBoundingClientRect().bottom, pie = cimaPie() - 6;
  colocaLeyenda(y, base, pie, lejos);
  let arriba = base + 6, abajo = pie, alto = Math.min(220, abajo - arriba);
  if (tumbado.matches) {
    // Con los botones a la vista, la regla va encima de los de la izquierda; sin ellos, entre las casillas y los datos.
    const izq = [...document.querySelectorAll('.lado:not(.der), #aire .dato:first-child')].reduce((m, x) => Math.max(m, x.getBoundingClientRect().bottom), 0);
    const con = [$('cinta').getBoundingClientRect().bottom - 8, $('tema').getBoundingClientRect().top - 6];
    const sin = [izq + 4, $('ruta').hidden ? innerHeight - 8 : pie];
    const a = con[1] - con[0], b = sin[1] - sin[0];
    [arriba, abajo] = lejos ? sin : con;
    // La misma altura en los dos sitios, si cabe, para que solo se desplace.
    alto = Math.min(220, lejos ? (a < 80 ? b : Math.min(a, b)) : b < 80 ? a : Math.min(a, b));
  }
  const oculta = !opciones.regla || !infoMalla || alto < (tumbado.matches && lejos ? 50 : 80), sale = e.hidden && !oculta;
  e.hidden = oculta;
  if (oculta) return;
  $('altimetro').style.height = alto + 'px';
  e.style.top = Math.round((arriba + abajo - alto) / 2) + 'px';
  if (sale) aparece(e);
}
const aparece = e => e.animate?.([{ opacity: 0 }, { opacity: 1 }], 600);
function colocaLeyenda(y, base, pie, lejos) {
  if (y.hidden) return;
  if (!tumbado.matches) {
    y.classList.remove('tira');
    y.classList.toggle('tira', y.offsetHeight > pie - base - 6);
    y.style.visibility = y.offsetHeight > pie - base ? 'hidden' : '';
    y.style.top = Math.round(Math.max(base + 6, pie - y.offsetHeight)) + 'px';
    return;
  }
  // Sin botones, los datos de abajo se corren a la izquierda y la leyenda dispone de toda la esquina derecha.
  const arriba = base + 4, abajo = lejos ? innerHeight - 6 : pie + 2, antes = y.classList.contains('tira');
  y.classList.remove('tira');
  const tira = y.offsetHeight > abajo - arriba;
  y.classList.toggle('tira', tira);
  const fin = tira ? pie + 2 : abajo, h = y.offsetHeight;
  y.style.visibility = h > fin - arriba + 2 ? 'hidden' : '';
  y.style.top = Math.round(Math.max(arriba, (arriba + fin - h) / 2)) + 'px';
  if (tira !== antes) aparece(y);
}
// ---------- Aludes ----------
let zonaAlud = null, consulta = 0;   // 'dentro', 'fuera', 'sin datos', 'fallo' o null mientras se consulta
const avisoAlud = new Repeticion();
let boletin = null;                  // región donde estás y su boletín vigente, si lo hay
let tablaAnterior = '', tBoletin = 0;
const oficiales = new Boletines(() => { cambiaBoletin(); pintaAludes(); });

/** Aplica al dibujo los grados vigentes. También caducan solos. */
function cambiaBoletin(fuerza) {
  const m = infoMalla;
  boletin = null;
  if (!opciones.aludes || !m) return;
  const t = tablaGrados(oficiales.lista, Date.now()), c = t.join('');
  if (fuerza || c !== tablaAnterior) { tablaAnterior = c; dibujo.ponGrados(t); pide(); }
  const r = regionDe(m.lat, m.lon);
  if (r) boletin = { ...r, ...vigente(oficiales.lista, r.id, Date.now()) };
}
const hora = t => new Date(t).toLocaleString('es-ES', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
const grado = g => `${g}, ${NOMBRE_GRADO[g]}`;

/** Frases del panel sobre el boletín de la región donde estás. */
function textoBoletin() {
  const m = infoMalla, { nombre, id, b, motivo, de } = boletin || {};
  if (!boletin) return ['Para esta zona el visor no puede leer ningún boletín: conviene consultar los enlaces.'];
  const l = [];
  if (!b) {
    l.push(`${nombre}: ` + (motivo === 'futuro' ? `el boletín publicado empieza a valer el ${hora(de.desde)}. Ahora no hay ninguno vigente.`
      : motivo === 'caducado' ? `el último boletín caducó el ${new Date(de.hasta).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} y no se aplica.`
        : 'no hay un boletín disponible.'));
  } else {
    const g = gradoEn(b, m.suelo), sobre = gradoArriba(b, m.suelo);
    l.push(`${nombre}${boletin.borde ? ', la región más cercana' : ''} (boletín: ${b.fuente}). ${g ? `A tu altitud, ${metros(m.suelo)}: peligro ${grado(g)}.${sobre ? ` Más arriba sube a ${grado(sobre)}, y un alud puede llegar desde allí.` : ''}` : 'El boletín no da un grado para tu altitud.'}`);
    if (b.texto) l.push(`El boletín dice: «${b.texto}»`);
    else l.push('Peligro ' + bandas(b).map(x => x.g ? `${grado(x.g)}, ${tramoAltitud(x)}` : `sin grado ${tramoAltitud(x)}`).join('; ') + '.');
    if (b.problemas.length) l.push('Problemas: ' + b.problemas.map(p => p.tipo + (p.bosque ? ' (según el límite del bosque)' : p.min || p.max < 9999 ? ` ${tramoAltitud(p)}` : '')
      + (p.orientaciones?.length ? p.orientaciones.length === 8 ? ', en todas las orientaciones' : `, en ${p.orientaciones.join(', ')}` : '')).join('; ') + '.');
    l.push(`Válido hasta el ${hora(b.hasta - 1000)}.`);
  }
  if (oficiales.falla(id)) l.push('No se han podido actualizar los boletines: puede haber uno más reciente.');
  return l;
}

/** Capa oficial alrededor del último punto, y si ese punto está dentro de una zona. */
async function cambiaAludes() {
  const m = infoMalla, n = ++consulta;
  zonaAlud = null;
  cambiaBoletin();
  if (opciones.aludes && m) {
    dibujo.aludes.centra(m.lat, m.lon);
    if (!conCartografia(m.lat, m.lon)) zonaAlud = 'sin datos';
    else {
      const x = teselaX(m.lon, 14), y = teselaY(m.lat, 14), u = urlAludes(14, Math.floor(x), Math.floor(y));
      const r = u ? await pintadoEn(u, x % 1, y % 1).then(v => v ? 'dentro' : 'fuera', () => 'fallo') : 'fuera';
      if (n !== consulta) return;
      zonaAlud = r;
    }
  }
  pintaAludes();
}

/** Aviso al entrar en una zona cartografiada, una vez por hora o si sube el grado. */
function avisaAludes() {
  if (zonaAlud !== 'dentro' || modo !== 'camara' || !opciones.aludes) return;
  const g = gradoEn(boletin?.b, infoMalla.suelo), sobre = gradoArriba(boletin?.b, infoMalla.suelo);
  if (!avisoAlud.toca(sobre || g || 1, 3600000, Date.now())) return;
  const texto = 'Estás en una zona de aludes cartografiada por el ICGC. ' + (g
    ? `Boletín vigente (${boletin.b.fuente}): peligro ${grado(g)}, a tu altitud${sobre ? `, y ${grado(sobre)}, más arriba` : ''}.` : 'No hay un boletín vigente que aplicar.');
  meteo.avisa('alud', { icono: 'alud', titulo: 'Zona de aludes', texto, cifra: g ? `Peligro ${sobre || g}` : 'Sin grado',
    sub: !g ? 'no hay boletín vigente' : sobre ? `${NOMBRE_GRADO[sobre]}, más arriba; ${g} a tu altitud` : `${NOMBRE_GRADO[g]}, a tu altitud`,
    consejo: g ? `Boletín: ${boletin.b.fuente}. Conviene leerlo completo.` : 'Conviene consultar el boletín.' }, Math.max(g, sobre) >= 3);
}

function pintaAludes() {
  const p = opciones.pendiente, a = opciones.aludes, m = infoMalla, l = [];
  $('leyenda').hidden = !m || ajustando || !(p || a);
  $('ley-pend').hidden = !p; $('ley-alud').hidden = !a;
  [...$('ley-pend').querySelectorAll('i')].forEach((e, i) => e.style.setProperty('--c', pal.pend[3 - i]));
  const filas = boletin?.b ? bandas(boletin.b).map(x => ({ c: x.g ? pal.niveles[x.g - 1] : pal.alud, r: 1.5 + 0.7 * x.g,
    t: `${x.g || '?'}${x.min ? ' >' + x.min : x.max < 9999 ? ' <' + x.max : ' aquí'}` })) : [{ c: pal.alud, r: 2, t: 'sin grado' }];
  $('ley-grados').replaceChildren(...filas.map(({ c, r, t }) => {
    const e = Object.assign(document.createElement('i'), { textContent: t });
    e.style.setProperty('--c', c); e.style.setProperty('--r', r + 'px');
    return e;
  }));
  $('escala').replaceChildren(...pal.niveles.flatMap((c, i) => {
    const e = Object.assign(document.createElement('b'), { textContent: `${i + 1} ${NOMBRE_GRADO[i + 1]}` });
    e.style.setProperty('--c', c);
    return i ? [', ', e] : [e];
  }));
  const g = p && m?.pendAqui >= 0 ? Math.round(m.pendAqui) : null;
  $('pend-aqui').textContent = g === null ? '' : `aquí ${g}°`;
  $('pend-aqui').style.color = g !== null && tramoDe(g) >= 0 ? 'var(--mal)' : '';
  const zona = { dentro: 'estás en\nuna zona', fuera: '', 'sin datos': 'zonas:\nsin datos', fallo: 'zonas: sin\nrespuesta' }[zonaAlud] ?? '···';
  $('alud-aqui').textContent = zona;
  $('alud-aqui').style.color = 'var(--mal)';
  if (a && m) l.push(...textoBoletin());
  if (g !== null) l.push(`Pendiente donde estás: unos ${g}°${m.oficial ? '' : ', con el relieve menos preciso'}.`);
  if (p && track && pendTrack) {
    const r = resumenTrack(pendTrack);
    if (r.conocido) l.push(`Track: ${r.inclinado ? `${distancia(r.inclinado)} sobre terreno de 30° o más, con un máximo de ${Math.round(r.max)}°` : 'ningún tramo llega a 30° en este relieve'}. Comprobados ${km(r.conocido)} de ${km(track.largo)}, los que han quedado a menos de 8 km.`);
  }
  if (a && m) l.push({
    dentro: 'Estás dentro de una zona de aludes cartografiada.',
    fuera: 'No estás dentro de una zona cartografiada. No significa que no pueda haber aludes.',
    'sin datos': 'Aquí no hay cartografía oficial disponible: sin datos.',
    fallo: 'El ICGC no ha respondido: por ahora, sin datos.',
  }[zonaAlud] || 'Consultando la cartografía oficial…');
  if (a && track?.alturas && m) {
    const r = gradoTrack(oficiales.lista, track.puntos, track.alturas, track.dist, Date.now());
    if (r.g) l.push(`Track: el grado mayor por regiones y altitudes es ${grado(r.g)}, en ${distancia(r.metros)} del recorrido${r.sin > 50 ? `; ${distancia(r.sin)} sin boletín vigente` : ''}.`);
    else l.push('Track: sin boletín vigente que aplicar.');
  }
  if (a && dibujo?.aludes.fallos) l.push('Faltan partes de la capa oficial: puede haber zonas que no aparezcan.');
  $('aludes-datos').replaceChildren(...l.map(t => Object.assign(document.createElement('p'), { textContent: t })));
  if (!$('leyenda').hidden) colocaAltitud();
  avisaAludes();
  $('boletines').replaceChildren(...(m ? boletines(m.lat, m.lon) : boletines(0, 0)).map(b =>
    Object.assign(document.createElement('a'), { className: 'boton', href: b.u, target: '_blank', rel: 'noopener', textContent: b.n })));
}

function margenAltitud() {
  const q = $('leyenda').hidden ? null : $('leyenda').getBoundingClientRect();
  if (tumbado.matches) { // columnas laterales de arriba abajo
    const m = innerHeight / 2, n = $('capas').getBoundingClientRect();
    const izq = Math.max(0, $('tema').getBoundingClientRect().right, $('altitud').hidden ? 0 : $('altitud').getBoundingClientRect().right);
    return { izquierda: izq + 4, medio: m, semialto: m, derecha: Math.max(0, innerWidth - (q && !$('leyenda').classList.contains('tira') ? q : n).left) + 4, medioD: m, semialtoD: m };
  }
  const der = q ? { derecha: innerWidth - q.left + 4, medioD: (q.top + q.bottom) / 2, semialtoD: q.height / 2 + 14 } : { derecha: 4, medioD: 0, semialtoD: 0 };
  if ($('altitud').hidden) return { izquierda: 4, medio: 0, semialto: 0, ...der };
  const r = $('altitud').getBoundingClientRect();
  return { ...der, izquierda: r.right + 4, medio: (r.top + r.bottom) / 2, semialto: r.height / 2 + 14 };
}

let tTexto = 0, tDibujo = 0, ultimaBase = null;
const gira = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function cuadro(t) {
  requestAnimationFrame(cuadro);
  if (!modo) return;
  if (tReintento && t > tReintento && !cargando && navigator.onLine !== false) rehazMalla();
  if (t - tTexto > 250) {
    tTexto = t; vigilaBotones(t); vigilaSensores(t); vigilaReposo(t);
    const l = (modo === 'camara' && gps) || observador;
    if (l) meteo.vigila(l, infoMalla?.suelo);
    if (opciones.aludes) oficiales.vigila();
    if (opciones.aludes && t - tBoletin > 60000) { tBoletin = t; cambiaBoletin(); pintaAludes(); }
    estado();
  }
  if (reposo || !(pendiente || movido)) return;
  if (!pendiente && opciones.ahorro && t - tDibujo < 32) return; // unas 30 imágenes por segundo
  const b = base();
  // Un temblor de menos de medio píxel no merece redibujar.
  if (!pendiente && b && ultimaBase && Math.max(gira(b.fwd, ultimaBase.fwd), gira(b.up, ultimaBase.up)) < 0.0004 / zoom) { movido = false; return; }
  pendiente = movido = false;
  tDibujo = t; ultimaBase = b;
  ponRumbo(b);
  if (!b) { dibujo.limpia(); return; }
  dibujo.pinta(b, focal(), {
    ...opciones, mapa: conImagen(), foto: !opciones.mapa && !!simula, mapaOpacidad: opciones.mapa ? opciones.mapaOpacidad : 100, relieve: modo === 'demo', avance: lugarTrack?.tocado ? lugarTrack.avance : null,
    ...margenAltitud(), arriba: $('visor').firstElementChild.getBoundingClientRect().bottom + 14,
    abajo: innerHeight - cimaPie() + 10,
  });
}

function avisoMapa() {
  const m = dibujo.mapa;
  if (!opciones.mapa || !m.total) return '';
  if (m.cargando) return `Cargando el mapa: ${m.hechas} de ${m.total}`;
  return m.fallos ? `Faltan ${m.fallos} partes del mapa. Al tocar «Mapa» dos veces se vuelve a intentar.` : '';
}

/** Imagen sobre el relieve: el mapa si está puesto o, en la simulación, la ortofoto. */
const conImagen = () => opciones.mapa || !!simula;
function centraImagen(m) {
  if (!conImagen() || !m) return;
  dibujo.mapa.usa(opciones.mapa ? urlMapa : urlFoto);
  dibujo.mapa.centra(m.lat, m.lon);
}
function ponMapa(si) {
  opciones.mapa = si;
  $('mapa').setAttribute('aria-pressed', si);
  $('o-mapa').checked = si;
  guarda();
  centraImagen(dibujo.malla);
  estado(); pide();
}

function pon(id, texto, mal = false) {
  const e = $(id);
  if (e.textContent !== texto) e.textContent = texto;
  e.classList.toggle('mal', mal);
}

/** Rumbo en cifras y, si se pide, la corona girada hasta él. */
function ponRumbo(b, corona = true) {
  const r = b ? Math.round(rumboDe(b)) % 360 : 0;
  // Sin un norte fiable, el rumbo se marca como dudoso.
  pon('rumbo', b ? `${PUNTOS[Math.round(r / 45) % 8]} ${r}°` : '', modo === 'camara' && (parados() || !orient.fijo && !orient.fino));
  if (corona && opciones.corona) pintaCinta($('cinta'), b && { rumbo: rumboDe(b), el: elevacionDe(b) }, focal(), meteo?.nucleo());
}

let avisoVisto = '', tAviso = 0;
function estado() {
  if (!modo) return;
  const b = base();
  ponRumbo(b, false);
  const ign = [infoMalla?.fino && 'MDT05', infoMalla?.oficial && 'MDT25', opciones.mapa ? 'MTN' : simula && 'PNOA', (opciones.cumbres || opciones.collados || opciones.aguas) && 'NGBE', opciones.aguas && 'IGR Hidrografía'].filter(Boolean);
  pon('fuente', `${opciones.aludes ? `Aludes: ICGC CC BY 4.0${boletin?.b && boletin.b.fuente !== 'ICGC' ? `, boletín ${boletin.b.fuente}` : ''} · ` : ''}${ign.length ? ign.join(', ') + ' CC BY 4.0 ign.es · ' : ''}${RESERVA}`);
  const alt = infoMalla ? metros(infoMalla.suelo) : '';
  let aviso = '', grave = false, sensor = false;
  const sinRed = navigator.onLine === false;
  if (modo === 'demo') {
    $('gps-l').textContent = 'Altitud'; pon('gps', alt); pon('brujula', '');
    aviso = errorCarga || textoCarga || avisoMapa() || errorNombres;
  } else {
    $('gps-l').textContent = 'GPS';
    const pg = gps ? Math.round(gps.precision) : 0;
    pon('gps', gps ? `±${pg}\u00a0m${alt && !opciones.regla ? ' · ' + alt : ''}` : 'buscando', !gps || pg > 30);
    const p = orient.precision, conocida = p != null && p >= 0;
    let bien = true, tb;
    if (aMano) { tb = permiso ? 'sin sensores' : 'sin permiso'; bien = false; }
    else if (parados()) { tb = 'parada'; bien = false; }
    else if (orient.fijo) tb = 'ajustada';
    else if (orient.norte === null) { tb = 'sin norte'; bien = false; }
    else if (!orient.fino) { tb = 'sin fijar'; bien = false; }
    else if (conocida) { tb = `±${Math.round(p)}°`; bien = p <= 15; }
    else { tb = '± desconocido'; bien = false; }
    pon('brujula', tb, !bien);

    sensor = aMano || parados();
    if (avisoTrack()) { aviso = avisoTrack(); grave = true; } // un desvío importa más que la brújula
    else if (sensor) {
      aviso = !permiso ? 'La brújula no tiene permiso. Toca «Activar brújula» y acepta «Movimiento y orientación». Si no aparece la pregunta, cierra del todo la web, también en las aplicaciones abiertas, y vuelve a entrar.'
        : aMano ? 'El móvil no envía su orientación. Toca «Activar brújula»; mientras tanto puedes mirar arrastrando.'
          : 'La brújula se ha parado y el dibujo ya no sigue al móvil. Toca «Activar brújula».';
    } else if (errorGPS) aviso = errorGPS;
    else if (errorCarga || textoCarga) aviso = errorCarga || textoCarga;
    else if (avisoMapa()) aviso = avisoMapa();
    else if (errorCamara) aviso = errorCamara;
    else if (!orient.fijo && orient.norte === null) aviso = 'Este navegador no indica el norte. Con «Ajustar» puedes llevar el dibujo a su sitio.';
    else if (!orient.fijo && !orient.fino) aviso = 'Para fijar el rumbo, sujeta el móvil en vertical y apunta un momento por debajo del horizonte.';
    else if (!orient.fijo && ((conocida && p > 15) || p < 0)) aviso = 'La brújula está poco fina. Suele mejorar al mover el móvil en forma de ocho, lejos de metales.';
    else if (pg > 30) aviso = `La ubicación tiene un margen de ${pg} m: lo cercano puede no coincidir.`;
    else if (errorNombres) aviso = errorNombres;
    else if (sinRed) aviso = 'Sin conexión: se usa lo que hay guardado en el móvil.';
  }
  // Los avisos leves se retiran al rato para despejar la vista; las casillas siguen en rojo.
  if (aviso !== avisoVisto) { avisoVisto = aviso; tAviso = performance.now(); }
  pon('aviso', aviso, grave);
  $('aviso').hidden = !aviso || (!grave && !sensor && !errorGPS && !errorCarga && performance.now() - tAviso > 9000);
  $('activa').hidden = !sensor;
  const seguro = modo === 'demo' || (!parados() && !aMano && (orient.fijo || orient.fino));
  const e = meteo.etiquetas(b && seguro ? rumboDe(b) : null);
  $('aire').hidden = !opciones.aire;
  pon('uv', ...e.uv); pon('radar', ...e.radar); pon('temp', ...e.temp); pon('hum', ...e.hum); pon('fuego', ...e.fuego);
  pon('sens', ...e.sens); pon('viento', ...e.viento);
  $('comp').hidden = !e.comp;
  pon('comp-t', e.comp?.texto || '');
  if (e.comp) { $('flecha').style.transform = `rotate(${Math.round(e.comp.giro)}deg)`; }
  pintaMarcha();
  $('tiempo').dataset.nivel = meteo.nivel();
  if (reposo) {
    pon('reposo-aviso', [meteo.alerta(), grave || errorGPS ? aviso : ''].filter(Boolean).join('\n'));
    pon('reposo-ruta', textoRuta);
  }
}

// ---------- Ajuste con los dedos ----------
function ponZoom(v) {
  zoom = v;
  $('video').style.transform = v > 1 ? `scale(${v})` : '';
  for (const b of $('zoom').children) b.setAttribute('aria-pressed', +b.value === v);
  pide();
}

// ---------- Botones que se apartan (en horizontal) ----------
const ESPERA = 5000, AYUDA_BOTONES = 'Toca la pantalla para volver a ver los botones.';
let tUso = 0, despierta = false;   // último toque, y si ese toque los ha hecho volver
const apartados = () => document.body.classList.contains('apartados');

/** Al salir o volver los botones, la regla y la leyenda cambian de sitio. */
function recoloca() {
  if ($('visor').hidden) return;
  pintaRuta(); pide(); setTimeout(pide, 650);
}
function asoma() {
  tUso = performance.now();
  if (!apartados()) return;
  document.body.classList.remove('apartados'); recoloca();
  if (textoAyuda === AYUDA_BOTONES) ayuda('');
}
function vigilaBotones(t) {
  const ocupado = ajustando || dedos.size || !$('activa').hidden || !$('alerta').hidden
    || !$('panel').hidden || !$('panel-tiempo').hidden || document.querySelector('nav :focus-visible');
  if (ocupado) { asoma(); return; }
  if (apartados() || t - tUso < ESPERA) return;
  document.body.classList.add('apartados'); recoloca();
  if (!opciones.sabeEsconder) { opciones.sabeEsconder = true; guarda(); ayuda(AYUDA_BOTONES); }
}
addEventListener('pointerdown', () => { despierta = apartados(); asoma(); }, true);
for (const n of ['pointermove', 'keydown', 'wheel']) addEventListener(n, asoma, { capture: true, passive: true });
document.querySelector('nav').addEventListener('focusin', asoma);
// El toque que los hace volver no pulsa el botón que llega bajo el dedo.
document.querySelector('nav').addEventListener('click', e => {
  if (despierta && e.detail) { e.stopPropagation(); e.preventDefault(); }
}, true);
$('visor').addEventListener('transitionend', e => { if (e.propertyName === 'transform' && modo) pide(); });

let tAyuda = 0, textoAyuda = '';
/** Las indicaciones se retiran solas: basta con leerlas una vez. */
function ayuda(t) {
  if (t === textoAyuda) return;
  textoAyuda = t;
  clearTimeout(tAyuda);
  $('ayuda').textContent = t; $('ayuda').hidden = !t;
  const cabe = () => { if (!tumbado.matches && !$('visor').hidden) colocaAltitud(); }; // la leyenda le deja sitio
  cabe();
  tAyuda = setTimeout(() => { $('ayuda').hidden = true; cabe(); }, 8000);
}

function ponTema(t) {
  opciones.tema = TEMAS[t] ? t : 'dia';
  ponPaleta(opciones.tema);
  document.documentElement.dataset.tema = opciones.tema;
  $('tema').lastElementChild.textContent = TEMAS[opciones.tema].nombre;
  for (const b of $('o-tema').children) b.setAttribute('aria-pressed', b.value === opciones.tema);
  document.querySelector('meta[name=theme-color]').content = opciones.tema === 'noche' ? '#000000' : '#0b1216';
  guarda();
  if (modo) { pintaRuta(); pintaAludes(); }
  pide();
}

function ponAjuste(si) {
  ajustando = si;
  if (!si) ponZoom(1);
  $('zoom').hidden = !si;
  pintaAludes();
  $('ajustar').setAttribute('aria-pressed', si);
  $('ajustar').lastElementChild.textContent = si ? 'Listo' : 'Ajustar';
  $('mira').hidden = !si;
  document.body.classList.toggle('ajustando', si);
  if (modo) pintaRuta(); // en horizontal, los datos se apartan y vuelven
  $('tiempo').hidden = si; if (si) meteo.abre(false);
  $('deshacer').hidden = !si || !(orient.fijo || ajuste.el || ajuste.ladeo);
  ayuda(si
    ? zoom > 1 ? 'Lleva una cumbre al círculo y arrastra: con el zoom, el dibujo se mueve más despacio y afinas mejor.'
      : 'Arrastra hasta que la línea del horizonte coincida con las cumbres. Con dos dedos cambias el tamaño y el ladeo.'
    : modo === 'demo' ? 'Arrastra para mirar alrededor: aquí la vista no sigue al móvil. Con dos dedos cambias el tamaño.' : '');
}

const dedos = new Map(), zona = $('gestos');
zona.addEventListener('pointerdown', e => {
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  try { zona.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
  abrePanel(false);
});
for (const n of ['pointerup', 'pointercancel']) zona.addEventListener(n, e => {
  dedos.delete(e.pointerId);
  if (ajustando) ponAjuste(true);
  guarda();
});
zona.addEventListener('pointermove', e => {
  const antes = dedos.get(e.pointerId);
  if (!antes) return;
  const ahora = [e.clientX, e.clientY];
  dedos.set(e.pointerId, ahora);
  if (!modo || !(ajustando || aMano)) return;
  if (dedos.size === 1) mueve(ahora[0] - antes[0], ahora[1] - antes[1]);
  else if (dedos.size === 2) {
    const otro = [...dedos.entries()].find(([id]) => id !== e.pointerId)[1];
    const v0 = [antes[0] - otro[0], antes[1] - otro[1]], v1 = [ahora[0] - otro[0], ahora[1] - otro[1]];
    const l0 = Math.hypot(...v0), l1 = Math.hypot(...v1);
    if (l0 < 20 || l1 < 20) return;
    ponCampo(2 * Math.atan(Math.tan(opciones.campo * RAD / 2) * l0 / l1) / RAD);
    if (modo === 'camara') {
      const giro = Math.atan2(v0[0] * v1[1] - v0[1] * v1[0], v0[0] * v1[0] + v0[1] * v1[1]) / RAD;
      ajuste.ladeo = Math.max(-15, Math.min(15, ajuste.ladeo + giro));
    }
  }
  pide();
});
zona.addEventListener('wheel', e => {
  if (modo && (ajustando || aMano)) { ponCampo(opciones.campo * Math.exp(e.deltaY / 1000)); guarda(); }
}, { passive: true });

/** El dibujo sigue al dedo. */
function mueve(dx, dy) {
  const f = focal(), b = base();
  if (!b) return;
  const el = elevacionDe(b);
  const dr = -dx / f / RAD / Math.max(0.25, Math.cos(el * RAD)), de = dy / f / RAD;
  if (aMano) {
    mirada.rumbo = normaliza360(mirada.rumbo + dr);
    mirada.el = Math.max(-85, Math.min(85, mirada.el + de));
  } else {
    orient.fijo = true;
    ajuste.rumbo += dr;
    ajuste.el = Math.max(-30, Math.min(30, ajuste.el + de));
  }
}

function ponCampo(v) {
  opciones.campo = Math.max(40, Math.min(90, v));
  $('o-campo').value = opciones.campo;
  $('v-campo').textContent = Math.round(opciones.campo) + '°';
  pide();
}

// ---------- Panel ----------
function abrePanel(si) {
  meteo?.abre(false);
  if (si && modo) pintaAludes();
  $('panel').hidden = !si;
  $('capas').setAttribute('aria-expanded', si);
}
/** Botones más grandes para manejarlo con guantes. */
function ponGuantes(si) {
  opciones.guantes = si;
  document.documentElement.toggleAttribute('data-guantes', si);
  $('o-guantes').checked = $('i-guantes').checked = si;
  guarda();
  if (modo) { pintaRuta(); pintaAludes(); pide(); }
}
/** Con guantes es fácil rozar un botón: salir pide confirmarlo con un segundo toque. */
let tSalir = 0;
function pideSalir() {
  const texto = $('salir').lastElementChild;
  clearTimeout(tSalir);
  if (!opciones.guantes || texto.textContent !== 'Salir') { texto.textContent = 'Salir'; sale(); return; }
  texto.textContent = '¿Seguro?';
  tSalir = setTimeout(() => { texto.textContent = 'Salir'; }, 4000);
}
function ponOpacidad() {
  $('v-opacidad').textContent = opciones.opacidad + ' %';
  $('gl').style.opacity = $('rotulos').style.opacity = opciones.opacidad / 100;
}

function preparaPanel() {
  ponTema(opciones.tema);
  ponGuantes(opciones.guantes);
  for (const i of ['o-guantes', 'i-guantes']) $(i).onchange = e => ponGuantes(e.target.checked);
  const temas = Object.keys(TEMAS);
  $('tema').onclick = () => ponTema(temas[(temas.indexOf(opciones.tema) + 1) % temas.length]);
  for (const b of $('o-tema').children) b.onclick = () => ponTema(b.value);
  const grafica = v => { opciones.grafica = v; $('o-grafica').checked = v; guarda(); if (modo) pintaRuta(); pide(); };
  $('o-grafica').checked = opciones.grafica;
  $('o-grafica').onchange = e => grafica(e.target.checked);
  $('casillas').onclick = () => { if (!recorre) grafica(!opciones.grafica); };
  $('estado').onclick = () => { tAviso = performance.now(); estado(); };
  for (const k of ['crestas', 'curvas', 'altitudes', 'cumbres', 'collados', 'aguas']) {
    $('o-' + k).checked = opciones[k];
    $('o-' + k).onchange = e => { opciones[k] = e.target.checked; guarda(); pide(); if (k === 'aguas' && opciones.aguas) rehazMalla(); };
  }
  $('o-pendiente').checked = opciones.pendiente;
  $('o-pendiente').onchange = e => { opciones.pendiente = e.target.checked; guarda(); rehazMalla(); pintaRuta(); pintaAludes(); pide(); };
  $('o-aludes').checked = opciones.aludes;
  $('o-aludes').onchange = e => { opciones.aludes = e.target.checked; guarda(); cambiaAludes(); pide(); };
  $('leyenda').onclick = () => { abrePanel(true); $('sec-aludes').scrollIntoView(); };
  $('o-regla').checked = opciones.regla;
  $('o-regla').onchange = e => { opciones.regla = e.target.checked; pintaRuta(); guarda(); pide(); };
  const corona = () => { $('cinta').hidden = !opciones.corona; };
  $('o-aire').checked = opciones.aire;
  $('o-aire').onchange = e => { opciones.aire = e.target.checked; estado(); pintaRuta(); guarda(); pide(); };
  $('o-corona').checked = opciones.corona; corona();
  $('o-corona').onchange = e => { opciones.corona = e.target.checked; corona(); guarda(); pide(); };
  $('o-track').checked = opciones.track;
  $('o-track').onchange = e => { opciones.track = e.target.checked; guarda(); pintaRuta(); pide(); };
  for (const k of ['ahorro', 'sonido']) {
    $('o-' + k).checked = opciones[k];
    $('o-' + k).onchange = e => { opciones[k] = e.target.checked; guarda(); if (k === 'sonido' && opciones.sonido) { preparaSonido(); suena(); } };
  }
  $('descansa').onclick = () => ponReposo('manual');
  $('o-mapa').onchange = e => ponMapa(e.target.checked);
  $('mapa').setAttribute('aria-pressed', opciones.mapa);
  $('o-mapa').checked = opciones.mapa;
  const opMapa = () => { $('v-mapa').textContent = opciones.mapaOpacidad + ' %'; };
  $('o-mapa-op').value = opciones.mapaOpacidad; opMapa();
  $('o-mapa-op').oninput = e => { opciones.mapaOpacidad = +e.target.value; opMapa(); guarda(); pide(); };
  $('o-paso').value = opciones.paso;
  $('o-paso').onchange = e => { opciones.paso = +e.target.value; guarda(); pide(); };
  $('o-alcance').value = opciones.alcance;
  $('o-alcance').onchange = e => { opciones.alcance = +e.target.value; guarda(); rehazMalla(); };
  $('o-opacidad').value = opciones.opacidad; ponOpacidad();
  $('o-opacidad').oninput = e => { opciones.opacidad = +e.target.value; ponOpacidad(); guarda(); };
  ponCampo(opciones.campo);
  $('o-campo').oninput = e => { ponCampo(+e.target.value); guarda(); };
  const altura = () => { $('v-altura').textContent = opciones.altura + ' m'; };
  $('o-altura').value = opciones.altura; altura();
  $('o-altura').oninput = e => { opciones.altura = +e.target.value; altura(); };
  $('o-altura').onchange = rehazMalla;
}

// ---------- Uso sin cobertura ----------
let hayNueva = false;
if ('serviceWorker' in navigator && window.isSecureContext) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  // Con una versión nueva ya guardada se recarga, pero nunca con el visor en uso.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habia) return;
    hayNueva = true;
    if (!modo && !$('zonas').open) location.reload();
  });
}
$('instala').hidden = navigator.standalone === true || !/iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent);

// ---------- Arranque ----------
LUGARES.forEach((l, i) => $('lugar').add(new Option(l.n, i)));
$('lugar').add(new Option('Otras coordenadas…', 'propias'));
$('lugar').onchange = () => { $('propias').hidden = $('lugar').value !== 'propias'; };
$('archivo').onchange = async e => {
  if (e.target.files[0]) await importa(e.target.files[0]);
  e.target.value = ''; // permite volver a elegir el mismo archivo
};
$('track-quita').onclick = () => { ponTrack(null); guardaTrack(); $('track-fallo').textContent = ''; };
$('track-invierte').onclick = () => { ponTrack(track.invertido()); guardaTrack(); };
$('ruta-avance').oninput = e => {
  const s = e.target.value / 1000 * track.largo;
  lugarTrack = { ...lugarTrack, avance: s, tocado: true };
  pintaRuta(); pide();
};
$('ruta-avance').onchange = e => {
  const v = vistaTrack(e.target.value / 1000 * track.largo);
  mirada = { rumbo: v.rumbo, el: v.el };
  pideMalla(v.lat, v.lon);
};
let tToque = 0;
$('reposo').addEventListener('pointerup', e => {
  if (e.timeStamp - tToque < 500) { tToque = 0; ponReposo(null); } else tToque = e.timeStamp;
});
$('demo').onclick = empiezaDemo;
$('simula').onclick = empiezaSimulacion;
$('abrir').onclick = () => {
  $('abrir').disabled = true;
  empiezaCamara().finally(() => { $('abrir').disabled = false; });
};
$('activa').onclick = activaBrujula;
$('salir').onclick = pideSalir;
$('mapa').onclick = () => ponMapa(!opciones.mapa);
$('capas').onclick = () => abrePanel($('panel').hidden);
$('tiempo').onclick = () => { const si = $('panel-tiempo').hidden; abrePanel(false); meteo.abre(si); };
$('cerrar').onclick = () => abrePanel(false);
$('ajustar').onclick = () => { ponAjuste(!ajustando); pide(); };
for (const b of $('zoom').children) b.onclick = () => { ponZoom(+b.value); ponAjuste(true); };
$('deshacer').onclick = () => {
  ajuste = { rumbo: 0, el: 0, ladeo: 0 };
  orient.fijo = false;
  orient.fino = orient.absoluta; // vuelve a tomar el norte con la próxima lectura fiable
  ponAjuste(true); pide();
};
$('video').addEventListener('resize', pide);
addEventListener('online', () => { intentos = 0; if (tReintento) tReintento = 1; });
/** Lado en que queda la cámara del iPhone, para no reservar hueco en el otro. */
function ponMuesca() {
  asoma();
  const a = pantalla(), d = document.documentElement.dataset;
  if (a === 90) d.muesca = 'izq'; else if (a === 270) d.muesca = 'der'; else delete d.muesca;
  if (dibujo && modo) { pintaRuta(); pide(); }
}
ponMuesca();
addEventListener('orientationchange', ponMuesca);
screen.orientation?.addEventListener?.('change', ponMuesca);
addEventListener('resize', () => { ponMuesca(); if (dibujo) { dibujo.mide(); pintaRuta(); pide(); } });

try {
  dibujo = new Dibujo($('gl'), $('rotulos'));
  oficiales.vigila(); // así queda guardado el último, por si después no hay cobertura
  dibujo.alCambiar = pide;
  dibujo.alRestaurar = () => { cambiaBoletin(true); cambiaAludes(); centraImagen(dibujo.malla); pide(); };
  dibujo.mide();
  preparaPanel();
  meteo = preparaTiempo({ opciones, guarda, suena, cambia: () => { estado(); if (modo) pintaRuta(); meteo.pintaPanel(); pide(); } });
  panelZonas = preparaZonas({ track: () => track, lugares: LUGARES, leeCoordenadas, alcance: () => opciones.alcance });
  try {
    const g = JSON.parse(localStorage.getItem('visor-track') || 'null');
    if (g) ponTrack(new Track(g));
  } catch { /* guardado ilegible: se empieza sin track */ }
  requestAnimationFrame(cuadro);
} catch (e) {
  $('fallo').textContent = e.message + '. Conviene actualizar el navegador.';
  $('abrir').disabled = $('demo').disabled = true;
}
