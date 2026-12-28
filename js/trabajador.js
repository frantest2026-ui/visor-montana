// Descarga y cálculo fuera del hilo principal, para no congelar la cámara.
import { Elevacion, construyeMalla } from './terreno.js';

const elev = new Elevacion();
let cadena = Promise.resolve(), ultimo = 0, bajando = false, noAntesDe = 0;

self.onmessage = ({ data }) => {
  ultimo = data.id;
  cadena = cadena.then(() => trabaja(data));
};

async function trabaja(p) {
  if (p.id !== ultimo) return; // ya hay una petición más reciente
  try {
    const { total, fallos } = await elev.carga(p.lat, p.lon, p.alcance,
      (hechas, todas) => self.postMessage({ tipo: 'avance', id: p.id, hechas, todas }));
    envia(p, total, fallos);
    if (!elev.tieneOficial(p.lat, p.lon)) refina(p, total, fallos);
  } catch (e) {
    self.postMessage({ tipo: 'error', id: p.id, mensaje: e.message });
  }
}

function envia(p, total, fallos) {
  const m = construyeMalla(elev, p);
  self.postMessage({ tipo: 'malla', id: p.id, ...m, total, fallos, lat: p.lat, lon: p.lon },
    [m.vert.buffer, m.ind.buffer, m.crestas.buffer, m.inicio.buffer, m.horizonte.buffer]);
}

/** Con el relieve de reserva ya a la vista, pide el oficial y rehace la malla si llega. */
async function refina(p, total, fallos) {
  if (bajando || Date.now() < noAntesDe) return;
  bajando = true;
  try {
    await elev.cargaOficial(p.lat, p.lon);
    // Si entretanto hay otra petición en cola, esa ya usará el dato nuevo.
    cadena = cadena.then(() => { if (p.id === ultimo) envia(p, total, fallos); }).catch(() => {});
  } catch {
    noAntesDe = Date.now() + 30000; // se sigue con la reserva
  } finally { bajando = false; }
}
