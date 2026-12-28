// Geometría terrestre. Distancias en metros, ángulos en grados salvo que se indique.
export const RAD = Math.PI / 180;
export const RADIO_TIERRA = 6371000;
export const REFRACCION = 0.13; // coeficiente habitual para luz visible de día
const A = 6378137, E2 = 0.00669437999014; // WGS84

export const normaliza360 = a => ((a % 360) + 360) % 360;
/** Diferencia angular con signo, entre -180 y 180. */
export const diferencia = (a, b) => normaliza360(a - b + 180) - 180;

/** Cuánto «baja» el terreno a una distancia por la curvatura, descontada la refracción. */
export const caida = d => d * d * (1 - REFRACCION) / (2 * RADIO_TIERRA);

/**
 * Pasa desplazamientos (este, norte) en metros a latitud y longitud.
 * Serie de segundo orden: el error es de pocos metros a 60 km.
 */
export function proyector(lat0, lon0) {
  const s = Math.sin(lat0 * RAD), c = Math.cos(lat0 * RAD), t = s / c;
  const w = 1 - E2 * s * s;
  const N = A / Math.sqrt(w), M = A * (1 - E2) / (w * Math.sqrt(w));
  return (e, n, sal) => {
    sal[0] = lat0 + (n / M - t * e * e / (2 * M * N)) / RAD;
    sal[1] = lon0 + (e / (N * c)) * (1 + n * t / N) / RAD;
    return sal;
  };
}

/** Inversa de «proyector»: de latitud y longitud a metros (este, norte). */
export function localizador(lat0, lon0) {
  const p = proyector(lat0, lon0), ll = [0, 0], s = Math.sin(lat0 * RAD), w = 1 - E2 * s * s;
  const kn = RAD * A * (1 - E2) / (w * Math.sqrt(w)), ke = RAD * A / Math.sqrt(w) * Math.cos(lat0 * RAD);
  return (lat, lon, sal) => {
    let e = (lon - lon0) * ke, n = (lat - lat0) * kn;
    for (let i = 0; i < 3; i++) {
      p(e, n, ll);
      e += (lon - ll[1]) * ke; n += (lat - ll[0]) * kn;
    }
    sal[0] = e; sal[1] = n;
    return sal;
  };
}

/** Distancia (m) y rumbo inicial (grados) entre dos puntos, sobre la esfera. */
export function distanciaRumbo(lat1, lon1, lat2, lon2) {
  const f1 = lat1 * RAD, f2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
  const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return {
    d: 2 * RADIO_TIERRA * Math.asin(Math.min(1, Math.sqrt(h))),
    rumbo: normaliza360(Math.atan2(y, x) / RAD),
  };
}

/** Coordenadas de tesela web (con decimales) para un nivel de zoom. */
export const teselaX = (lon, z) => (lon + 180) / 360 * 2 ** z;
export const teselaY = (lat, z) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** z;
