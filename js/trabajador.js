// Descarga y cálculo fuera del hilo principal, para no congelar la cámara.
import { distanciaRumbo } from './geo.js';
import { Elevacion, construyeMalla } from './terreno.js';
import { Nomenclator, alturasTrack, bajaRios, nombresVisibles, pendientesTrack, trackEnTerreno } from './nombres.js';

const elev = new Elevacion();
let cadena = Promise.resolve(), ultimo = 0, bajando = false, noAntesDe = 0;
const nomenclator = new Nomenclator();
let vista = null;            // última malla enviada, para situar los nombres
let rios = null, bajandoRios = false;
let track = null;

self.onmessage = ({ data }) => {
  if (data.tipo === 'track') {
    track = data.track;
    cadena = cadena.then(enviaTrack).catch(() => {});
    return;
  }
  ultimo = data.id;
  cadena = cadena.then(() => trabaja(data));
};

async function trabaja(p) {
  if (p.id !== ultimo) return; // ya hay una petición más reciente
  try {
    const { total, fallos } = await elev.carga(p.lat, p.lon, p.alcance,
      (hechas, todas) => self.postMessage({ tipo: 'avance', id: p.id, hechas, todas }));
    envia(p, total, fallos);
    await enviaNombres();
    if (p.rios) refinaRios(p);
    if (!elev.tieneOficial(p.lat, p.lon)) refina(p, total, fallos);
  } catch (e) {
    self.postMessage({ tipo: 'error', id: p.id, mensaje: e.message });
  }
}

function envia(p, total, fallos) {
  const { perfil, ...m } = construyeMalla(elev, p);
  vista = { p, malla: { ojo: m.ojo, perfil, horizonte: m.horizonte.slice() } };
  self.postMessage({ tipo: 'malla', id: p.id, ...m, total, fallos, lat: p.lat, lon: p.lon },
    [m.vert.buffer, m.ind.buffer, m.crestas.buffer, m.inicio.buffer, m.horizonte.buffer]);
  enviaTrack();
}

/** Con el relieve de reserva ya a la vista, pide el oficial y rehace la malla si llega. */
async function refina(p, total, fallos) {
  if (bajando || Date.now() < noAntesDe) return;
  bajando = true;
  try {
    await elev.cargaOficial(p.lat, p.lon);
    // Si entretanto hay otra petición en cola, esa ya usará el dato nuevo.
    cadena = cadena.then(() => { if (p.id === ultimo) { envia(p, total, fallos); return enviaNombres(); } }).catch(() => {});
  } catch {
    noAntesDe = Date.now() + 30000; // se sigue con la reserva
  } finally { bajando = false; }
}

function enviaTrack() {
  if (!vista || !track) return;
  const { linea, senales } = trackEnTerreno(elev, vista.malla, vista.p, track);
  const alturas = track.conAltitud ? null : alturasTrack(elev, vista.p, track.puntos);
  self.postMessage({ tipo: 'track', id: vista.p.id, version: track.version, linea, senales, alturas,
    pend: vista.p.pendiente ? pendientesTrack(elev, vista.p, track) : null }, [linea.buffer]);
}

/** Los nombres llegan después del relieve: si faltan, lo demás sigue funcionando. */
async function enviaNombres() {
  const { p, malla } = vista;
  let lugares = [], fallo = false;
  try { lugares = await nomenclator.cerca(p.lat, p.lon, p.alcance); } catch { fallo = true; }
  const conRios = riosValen(p) ? rios.lista : [];
  self.postMessage({ tipo: 'nombres', id: p.id, fallo, nombres: nombresVisibles(elev, malla, p, lugares, conRios) });
}

const riosValen = p => !!rios && distanciaRumbo(rios.lat, rios.lon, p.lat, p.lon).d < 3000;

async function refinaRios(p) {
  if (bajandoRios || riosValen(p)) return;
  bajandoRios = true;
  const di = estado => self.postMessage({ tipo: 'rios', estado });
  di('cargando…');
  try {
    let lista;
    // Este servicio del IGN se satura a ratos: conviene insistir, cada vez más espaciado.
    for (const espera of [2000, 6000, 15000, 0]) {
      try { lista = await bajaRios(p.lat, p.lon); break; } catch (e) {
        if (!espera || p.id !== ultimo) throw e;
        await new Promise(s => setTimeout(s, espera));
      }
    }
    rios = { lat: p.lat, lon: p.lon, lista };
    di('');
    cadena = cadena.then(() => { if (vista && riosValen(vista.p)) return enviaNombres(); }).catch(() => {});
  } catch { di('no disponibles ahora'); }
  bajandoRios = false;
  // Si entretanto se ha cambiado de sitio, estos ríos ya no sirven.
  if (vista && vista.p.id !== p.id && vista.p.rios && !riosValen(vista.p)) refinaRios(vista.p);
}
