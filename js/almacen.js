// Acceso a los datos: primero lo guardado en el móvil, después la red.
export const conCaches = typeof caches !== 'undefined';

export async function guardado(url) {
  if (!conCaches) return undefined;
  try { return await caches.match(url, { ignoreVary: true }); } catch { return undefined; }
}

export async function deRed(url, plazo = 20000) {
  const r = await fetch(url, { signal: AbortSignal.timeout?.(plazo) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r;
}

export const trae = async (url, plazo) => await guardado(url) || deRed(url, plazo);

/** Casillas de «lado» grados que tocan el cuadro de «margen» metros alrededor de un punto. */
export function casillas(lat, lon, margen, lado) {
  const dLat = margen / 111000, dLon = dLat / Math.cos((Math.abs(lat) + dLat) * Math.PI / 180), sal = [];
  for (let f = Math.floor((lat - dLat) / lado); f <= Math.floor((lat + dLat) / lado); f++) {
    for (let c = Math.floor((lon - dLon) / lado); c <= Math.floor((lon + dLon) / lado); c++) sal.push([f, c]);
  }
  return sal;
}
