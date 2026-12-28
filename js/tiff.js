// Lector mínimo del GeoTIFF que entrega el IGN: una banda de enteros de 16 bits, sin comprimir.
export function leeGeoTIFF(buffer) {
  const v = new DataView(buffer), orden = v.getUint16(0);
  if (orden !== 0x4949 && orden !== 0x4d4d) throw new Error('No es un TIFF');
  const le = orden === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
  if (u16(2) !== 42) throw new Error('No es un TIFF');
  const et = {}, dir = u32(4);
  for (let i = 0, n = u16(dir); i < n; i++) {
    const p = dir + 2 + i * 12, tipo = u16(p + 2), cuantos = u32(p + 4);
    const largo = { 3: 2, 4: 4, 12: 8 }[tipo];
    if (!largo) continue;
    const ini = largo * cuantos > 4 ? u32(p + 8) : p + 8;
    et[u16(p)] = Array.from({ length: cuantos }, (_, k) =>
      tipo === 3 ? u16(ini + k * 2) : tipo === 4 ? u32(ini + k * 4) : v.getFloat64(ini + k * 8, le));
  }
  const [ancho] = et[256], [alto] = et[257], tiras = et[273], bytes = et[279], escala = et[33550], ancla = et[33922];
  if (et[258][0] !== 16 || et[259][0] !== 1 || (et[339]?.[0] ?? 1) !== 2 || !escala || !ancla) throw new Error('TIFF no admitido');
  const m = new Float32Array(ancho * alto);
  let k = 0;
  tiras.forEach((ini, t) => {
    for (let p = ini; p < ini + bytes[t] && k < m.length; p += 2) {
      // El servicio pone 0 donde no tiene datos (mar y fuera de España).
      const h = v.getInt16(p, le);
      m[k++] = h === 0 || h < -500 ? NaN : Math.max(0, h);
    }
  });
  if (k !== m.length) throw new Error('TIFF incompleto');
  return {
    w: ancho, h: alto, m, dx: escala[0], dy: escala[1],
    oeste: ancla[3] - ancla[0] * escala[0], norte: ancla[4] + ancla[1] * escala[1],
  };
}
