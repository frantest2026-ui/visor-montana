// Lector mínimo de PNG de 8 bits (RGB o RGBA, sin entrelazar).
// Se evita leer los píxeles con canvas porque algunos navegadores alteran esos
// valores para dificultar el rastreo, y aquí un punto de rojo son 256 m.

async function descomprime(trozos) {
  const flujo = new Blob(trozos).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

export async function leePNG(buffer) {
  const vista = new DataView(buffer), bytes = new Uint8Array(buffer);
  if (vista.getUint32(0) !== 0x89504e47) throw new Error('No es un PNG');
  let ancho = 0, alto = 0, canales = 0;
  const datos = [];
  for (let p = 8; p < bytes.length;) {
    const largo = vista.getUint32(p), tipo = vista.getUint32(p + 4);
    if (tipo === 0x49484452) { // IHDR
      ancho = vista.getUint32(p + 8);
      alto = vista.getUint32(p + 12);
      canales = { 2: 3, 6: 4 }[bytes[p + 17]];
      if (bytes[p + 16] !== 8 || !canales || bytes[p + 20]) throw new Error('PNG no admitido');
    } else if (tipo === 0x49444154) datos.push(bytes.subarray(p + 8, p + 8 + largo)); // IDAT
    else if (tipo === 0x49454e44) break; // IEND
    p += largo + 12;
  }
  const crudo = await descomprime(datos);
  const fila = ancho * canales;
  if (crudo.length < (fila + 1) * alto) throw new Error('PNG incompleto');
  const pix = new Uint8Array(fila * alto);
  for (let y = 0, o = 0; y < alto; y++) {
    const filtro = crudo[o++], ini = y * fila;
    for (let i = 0; i < fila; i++) {
      const a = i >= canales ? pix[ini + i - canales] : 0;
      const b = y ? pix[ini + i - fila] : 0;
      let pred = 0;
      if (filtro === 1) pred = a;
      else if (filtro === 2) pred = b;
      else if (filtro === 3) pred = (a + b) >> 1;
      else if (filtro === 4) {
        const c = y && i >= canales ? pix[ini + i - fila - canales] : 0;
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pix[ini + i] = crudo[o++] + pred;
    }
  }
  return { ancho, alto, canales, pix };
}

/** Altitudes en metros de una tesela Terrarium. El fondo marino se deja a 0. */
export async function leeTerrarium(buffer) {
  const { ancho, alto, canales, pix } = await leePNG(buffer);
  const h = new Float32Array(ancho * alto);
  for (let i = 0, p = 0; i < h.length; i++, p += canales) {
    h[i] = Math.max(0, pix[p] * 256 + pix[p + 1] + pix[p + 2] / 256 - 32768);
  }
  return h;
}
