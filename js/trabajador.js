// Descarga y cálculo fuera del hilo principal, para no congelar la cámara.
import { Elevacion, construyeMalla } from './terreno.js';

const elev = new Elevacion();
let cadena = Promise.resolve(), ultimo = 0;

self.onmessage = ({ data }) => {
  ultimo = data.id;
  cadena = cadena.then(() => trabaja(data));
};

async function trabaja(p) {
  if (p.id !== ultimo) return; // ya hay una petición más reciente
  try {
    const { total, fallos } = await elev.carga(p.lat, p.lon, p.alcance,
      (hechas, todas) => self.postMessage({ tipo: 'avance', id: p.id, hechas, todas }));
    const m = construyeMalla(elev, p);
    self.postMessage({ tipo: 'malla', id: p.id, ...m, total, fallos, lat: p.lat, lon: p.lon },
      [m.vert.buffer, m.ind.buffer, m.crestas.buffer, m.inicio.buffer, m.horizonte.buffer]);
  } catch (e) {
    self.postMessage({ tipo: 'error', id: p.id, mensaje: e.message });
  }
}
