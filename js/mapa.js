// Mapa topográfico del IGN como textura: tres cuadros centrados en el observador,
// con más detalle el más cercano.
import { trae } from './almacen.js';
import { teselaX, teselaY } from './geo.js';

export const LADO = 6; // teselas por lado
export const ZOOMS = [15, 13, 11];
export const url = (z, x, y) => 'https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=MTN&STYLE=default'
  + `&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`;

/** Primera tesela del cuadro, para que el observador quede lo más centrado posible. */
export const origen = v => Math.round(v) - LADO / 2;

/** Cuadros de teselas que se usan desde un punto. */
export const ventanas = (lat, lon) => ZOOMS.map(z => ({ z, x0: origen(teselaX(lon, z)), y0: origen(teselaY(lat, z)), lado: LADO }));

export class Mapa {
  constructor(gl, avisa) {
    this.gl = gl; this.avisa = avisa;
    this.reinicia();
  }

  /** Crea las texturas vacías; también tras perder el contexto gráfico. */
  reinicia() {
    const gl = this.gl, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.turno = (this.turno || 0) + 1;
    this.niveles = ZOOMS.map((z, i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, LADO * 256, LADO * 256);
      return { i, z, x0: NaN, y0: NaN };
    });
    this.total = this.hechas = this.fallos = 0;
  }

  get cargando() { return this.hechas < this.total; }

  /** Descarga lo que falte alrededor del punto. */
  async centra(lat, lon) {
    const cola = [], gl = this.gl;
    for (const n of this.niveles) {
      const x = teselaX(lon, n.z), y = teselaY(lat, n.z), x0 = origen(x), y0 = origen(y);
      if (n.x0 === x0 && n.y0 === y0 && !n.faltan) continue;
      n.x0 = x0; n.y0 = y0; n.faltan = 0;
      n.version = (n.version || 0) + 1;
      gl.activeTexture(gl.TEXTURE0 + n.i);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LADO * 256, LADO * 256, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(LADO * LADO * 65536 * 4));
      gl.generateMipmap(gl.TEXTURE_2D);
      const version = n.version;
      for (let j = 0; j < LADO; j++) for (let i = 0; i < LADO; i++) {
        cola.push({ n, version, i, j, x: x0 + i, y: y0 + j, lejos: Math.hypot(x0 + i + 0.5 - x, y0 + j + 0.5 - y) + n.i * 0.5 });
      }
    }
    if (!cola.length) return;
    cola.sort((a, b) => a.lejos - b.lejos);
    if (!this.cargando) this.total = this.hechas = this.fallos = 0;
    this.total += cola.length;
    const turno = this.turno;
    const obrero = async () => {
      for (let t; (t = cola.shift());) {
        const vale = () => turno === this.turno && t.version === t.n.version;
        try {
          if (vale()) {
            const r = await trae(url(t.n.z, t.x, t.y));
            const img = await createImageBitmap(await r.blob());
            if (vale()) {
              gl.activeTexture(gl.TEXTURE0 + t.n.i);
              gl.texSubImage2D(gl.TEXTURE_2D, 0, t.i * 256, t.j * 256, gl.RGBA, gl.UNSIGNED_BYTE, img);
              t.n.sucio = true;
            }
            img.close();
          }
        } catch { if (vale()) { this.fallos++; t.n.faltan++; } }
        if (turno !== this.turno) return;
        this.hechas++;
        this.avisa();
      }
    };
    await Promise.all(Array.from({ length: 6 }, obrero));
  }

  /** Antes de dibujar: rehace las reducciones de lo que ha cambiado. */
  prepara() {
    const gl = this.gl;
    for (const n of this.niveles) if (n.sucio) {
      gl.activeTexture(gl.TEXTURE0 + n.i);
      gl.generateMipmap(gl.TEXTURE_2D);
      n.sucio = false;
    }
  }

  /** Por nivel: escala y desplazamiento de coordenadas mercator relativas a textura. */
  encaje(lat, lon) {
    return this.niveles.flatMap(n => Number.isNaN(n.x0) ? [0, -1, -1]
      : [2 ** n.z / LADO, (teselaX(lon, n.z) - n.x0) / LADO, (teselaY(lat, n.z) - n.y0) / LADO]);
  }
}
