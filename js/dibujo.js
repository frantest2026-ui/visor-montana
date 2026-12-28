// Dibujo del terreno: WebGL para relieve y curvas, y un lienzo 2D para crestas y rótulos.
import { RAD, diferencia } from './geo.js';
import { FLOTANTES, N_AZ, N_SECTORES } from './terreno.js';

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 q;
uniform mat4 m; out highp float h; out highp float d; out float luz;
void main(){ h=q.x; luz=q.y; d=length(p.xz); gl_Position=m*vec4(p,1.); }`;

// El fragmento más cercano sustituye a los demás aunque sea transparente:
// así lo que queda detrás de una montaña no se dibuja.
const FS = `#version 300 es
precision highp float;
in highp float h; in highp float d; in float luz;
uniform float paso, grosor, curvas, relieve, alcance; out vec4 color;
float raya(float v, float fw, float w){ float x=abs(fract(v-.5)-.5)/fw; return 1.-smoothstep(w*.5-.5,w*.5+.5,x); }
void main(){
  float fw=max(fwidth(h),1e-4), lejos=clamp(d/alcance,0.,1.);
  vec4 c=vec4(0.);
  if(relieve>.5){
    vec3 b=mix(vec3(.30,.38,.24),vec3(.52,.47,.38),smoothstep(900.,1900.,h));
    b=mix(b,vec3(.80,.80,.80),smoothstep(2300.,3200.,h));
    if(h<.5) b=vec3(.20,.36,.48);
    b*=.35+.95*max(luz,0.);
    c=vec4(mix(b,vec3(.66,.76,.85),.75*sqrt(lejos)),1.);
  }
  if(curvas>.5 && h>.5){
    float f1=1.-smoothstep(.12,.3,fw/paso), f5=1.-smoothstep(.12,.3,fw/(paso*5.));
    float cerca=smoothstep(40.,120.,d);
    float n=raya(h/paso,fw/paso,grosor)*f1*.75, g=raya(h/(paso*5.),fw/(paso*5.),grosor*2.)*f5;
    float s=max(raya(h/paso,fw/paso,grosor*3.)*f1*.22, raya(h/(paso*5.),fw/(paso*5.),grosor*4.)*f5*.4)*cerca;
    float a=max(n,g)*cerca;
    vec3 t=mix(vec3(1.,.82,.25),vec3(1.,.95,.75),sqrt(lejos));
    c=c*(1.-s);
    c.a=max(c.a,s);
    c=vec4(t*a,a)+c*(1.-a);
  }
  color=c;
}`;

export class Dibujo {
  constructor(lienzoGL, lienzo2D) {
    this.c3 = lienzoGL; this.c2 = lienzo2D;
    this.ctx = lienzo2D.getContext('2d');
    this.gl = lienzoGL.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!this.gl) throw new Error('Este navegador no ofrece WebGL 2');
    this.malla = null;
    this.prepara();
    // Si el sistema libera la memoria gráfica en segundo plano, se rehace al volver.
    lienzoGL.addEventListener('webglcontextlost', e => e.preventDefault());
    lienzoGL.addEventListener('webglcontextrestored', () => {
      this.prepara();
      if (this.malla) this.sube(this.malla);
      this.alRestaurar?.();
    });
  }

  prepara() {
    const gl = this.gl, prog = gl.createProgram();
    for (const [t, f] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(t);
      gl.shaderSource(s, f); gl.compileShader(s); gl.attachShader(prog, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(prog); gl.useProgram(prog);
    this.u = Object.fromEntries(['m', 'paso', 'grosor', 'curvas', 'relieve', 'alcance']
      .map(n => [n, gl.getUniformLocation(prog, n)]));
    this.vb = gl.createBuffer(); this.ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, FLOTANTES * 4, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FLOTANTES * 4, 12);
    gl.enable(gl.DEPTH_TEST);
  }

  sube(malla) {
    this.malla = malla;
    const gl = this.gl;
    gl.bufferData(gl.ARRAY_BUFFER, malla.vert, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, malla.ind, gl.STATIC_DRAW);
  }

  mide() {
    const k = Math.min(2, window.devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    for (const c of [this.c3, this.c2]) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    this.w = w; this.h = h; this.k = k;
  }

  limpia() {
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.c2.width, this.c2.height);
  }

  /** b: base de cámara; f: focal en píxeles CSS; o: opciones de capas. */
  pinta(b, f, o) {
    this.limpia();
    if (!this.malla) return;
    const { gl, w, h, u } = this, R = b.right, U = b.up, F = b.fwd;
    const n = 2.5, l = o.alcance * 1.3, sx = 2 * f / w, sy = 2 * f / h, A = (l + n) / (l - n), B = -2 * l * n / (l - n);
    gl.viewport(0, 0, this.c3.width, this.c3.height);
    gl.uniformMatrix4fv(u.m, false, [
      sx * R[0], sy * U[0], A * F[0], F[0], sx * R[1], sy * U[1], A * F[1], F[1],
      sx * R[2], sy * U[2], A * F[2], F[2], 0, 0, B, 0]);
    gl.uniform1f(u.paso, o.paso);
    gl.uniform1f(u.grosor, 1.1 * this.k);
    gl.uniform1f(u.curvas, o.curvas ? 1 : 0);
    gl.uniform1f(u.relieve, o.relieve ? 1 : 0);
    gl.uniform1f(u.alcance, o.alcance);

    // Solo los sectores que pueden entrar en pantalla.
    const rumbo = Math.atan2(F[0], -F[2]) / RAD, elev = Math.asin(Math.max(-1, Math.min(1, F[1]))) / RAD;
    const semi = Math.atan(Math.hypot(w, h) / 2 / f) / RAD;
    const todo = Math.abs(elev) + semi > 75;
    const margen = todo ? 181 : Math.min(181, semi / Math.cos((Math.abs(elev) + semi) * RAD) + 2);
    const ancho = 360 / N_SECTORES, porSector = this.malla.ind.length / N_SECTORES;
    for (let s = 0; s < N_SECTORES; s++) {
      if (Math.abs(diferencia((s + 0.5) * ancho, rumbo)) <= margen + ancho / 2) {
        gl.drawElements(gl.TRIANGLES, porSector, gl.UNSIGNED_INT, s * porSector * 4);
      }
    }
    this.ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    const proy = (x, y, z) => {
      const p = x * F[0] + y * F[1] + z * F[2];
      if (p <= 1) return null;
      return [w / 2 + f * (x * R[0] + y * R[1] + z * R[2]) / p, h / 2 - f * (x * U[0] + y * U[1] + z * U[2]) / p];
    };
    if (o.crestas) this.pintaCrestas(proy, rumbo, margen);
    if (o.altitudes) this.pintaRotulos(proy, o);
  }

  pintaCrestas(proy, rumbo, margen) {
    const { crestas: c, inicio } = this.malla, g = this.ctx;
    const dentro = new Path2D(), cielo = new Path2D(), paso = 360 / N_AZ;
    const a0 = Math.floor((rumbo - margen) / paso), n = Math.min(N_AZ, Math.ceil(2 * margen / paso) + 1);
    for (let i = 0; i < n; i++) {
      const a = ((a0 + i) % N_AZ + N_AZ) % N_AZ;
      for (let s = inicio[a]; s < inicio[a + 1]; s++) {
        const k = s * 7, p = proy(c[k], c[k + 1], c[k + 2]), q = proy(c[k + 3], c[k + 4], c[k + 5]);
        if (!p || !q) continue;
        const v = c[k + 6] ? cielo : dentro;
        v.moveTo(p[0], p[1]); v.lineTo(q[0], q[1]);
      }
    }
    g.lineCap = 'round';
    const traza = (v, col, an) => { g.strokeStyle = col; g.lineWidth = an; g.stroke(v); };
    traza(dentro, 'rgba(0,0,0,.35)', 2.6); traza(dentro, 'rgba(255,255,255,.85)', 1.1);
    traza(cielo, 'rgba(0,0,0,.45)', 4.2); traza(cielo, '#ff5a7a', 2.2);
  }

  pintaRotulos(proy, o) {
    const g = this.ctx, puestos = [];
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const libre = (x, y, w, h) => {
      if (x - w / 2 < 4 || x + w / 2 > this.w - 4 || y < o.arriba || y > this.h - o.abajo) return false;
      for (const r of puestos) if (Math.abs(r[0] - x) < (r[2] + w) / 2 && Math.abs(r[1] - y) < (r[3] + h) / 2) return false;
      puestos.push([x, y, w, h]);
      return true;
    };
    for (const e of this.malla.etiquetas) {
      const alto = e.tipo === 'alto';
      if (!alto && !o.curvas) continue;
      const p = proy(...e.p);
      if (!p) continue;
      const y = alto ? p[1] - 30 : p[1];
      if (!libre(p[0], y, alto ? 66 : 74, alto ? 34 : 40)) continue;
      g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 3;
      if (alto) {
        g.beginPath(); g.moveTo(p[0], p[1] - 3); g.lineTo(p[0], p[1] - 14);
        g.stroke(); g.save(); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(); g.restore();
        this.texto(metros(e.h), p[0], y - 6, '600 13px system-ui', '#fff');
        this.texto(distancia(e.d), p[0], y + 8, '11px system-ui', '#dfe7ee');
      } else this.texto(miles(e.h), p[0], p[1], '600 11px system-ui', '#ffd84d');
    }
  }

  texto(t, x, y, fuente, color) {
    const g = this.ctx;
    g.font = fuente; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
  }
}

export const miles = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '.');
export const metros = n => miles(n) + ' m';
export const distancia = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0).replace('.', ',') + ' km';
