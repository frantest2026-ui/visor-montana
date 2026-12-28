// Dibujo del terreno: WebGL para relieve y curvas, y un lienzo 2D para crestas y rótulos.
import { RAD, diferencia } from './geo.js';
import { Mapa } from './mapa.js';
import { ZOOMS_ALUDES, urlAludes } from './aludes.js';
import { ALTO, ANCHO, CASILLAS, FILAS, PASO_TABLA, encajePlano, planoRegiones } from './boletin.js';
import { pal, rgb } from './temas.js';
import { FLOTANTES, N_AZ, N_SECTORES } from './terreno.js';

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 q; layout(location=2) in vec2 t; layout(location=3) in float e;
uniform mat4 m; out highp float h; out highp float d; out float luz; out highp vec2 merc; out float pend;
void main(){ pend=e; h=q.x; luz=q.y; merc=t; d=length(p.xz); gl_Position=m*vec4(p,1.);
  // Lo pegado a los pies no se recorta: al pie de una ladera empinada se vería a través de la montaña.
  if(gl_Position.w>0.) gl_Position.z=max(gl_Position.z,-gl_Position.w); }`;

// El fragmento más cercano sustituye a los demás aunque sea transparente:
// así lo que queda detrás de una montaña no se dibuja.
const FS = `#version 300 es
precision highp float;
in highp float h; in highp float d; in float luz; in highp vec2 merc; in float pend;
uniform float pendiente, aludes, trama, foto; uniform vec3 tramos[4], cAlud, encaje2[2]; uniform sampler2D t3, t4, t5, t6; uniform vec4 plano; uniform vec3 niveles[5];
uniform float paso, grosor, curvas, relieve, alcance, mapa, modo; uniform vec3 encaje[3], curva1, curva2;
uniform sampler2D t0, t1, t2; out vec4 color;
float borde(vec2 u){ vec2 b=min(u,1.-u); return smoothstep(0.,.04,min(b.x,b.y)); }
float raya(float v, float fw, float w){ float x=abs(fract(v-.5)-.5)/fw; return 1.-smoothstep(w*.5-.5,w*.5+.5,x); }
void main(){
  float fw=max(fwidth(h),1e-4), lejos=clamp(d/alcance,0.,1.);
  vec4 c=vec4(0.);
  if(relieve>0. && modo>.5){
    // Niebla y noche: relieve sintético, sin colores de paisaje.
    float s=.25+.9*max(luz,0.);
    vec3 b=modo<1.5?mix(vec3(.13,.20,.25)*s*1.5,vec3(.50,.58,.63),.8*sqrt(lejos)):vec3(.24,.035,.025)*s*(1.-.5*lejos);
    c=vec4(b*relieve,relieve);
  } else if(relieve>0.){
    vec3 b=mix(vec3(.30,.38,.24),vec3(.52,.47,.38),smoothstep(900.,1900.,h));
    b=mix(b,vec3(.80,.80,.80),smoothstep(2300.,3200.,h));
    if(h<.5) b=vec3(.20,.36,.48);
    b*=.35+.95*max(luz,0.);
    c=vec4(mix(b,vec3(.66,.76,.85),.75*sqrt(lejos)),1.);
  }
  vec2 u0=merc*encaje[0].x+encaje[0].yz, u1=merc*encaje[1].x+encaje[1].yz, u2=merc*encaje[2].x+encaje[2].yz;
  vec4 m0=texture(t0,u0)*borde(u0), m1=texture(t1,u1)*borde(u1), m2=texture(t2,u2)*borde(u2);
  if(mapa>0.){
    vec4 k=m0+(1.-m0.a)*(m1+(1.-m1.a)*m2);
    if(foto>.5) k.rgb=mix(k.rgb*(.72+.5*clamp(luz,0.,1.)),vec3(.66,.76,.85)*k.a,.6*sqrt(lejos));
    else k.rgb*=.62+.5*clamp(luz,0.,1.);
    if(modo>1.5) k.rgb=vec3(.62,.09,.06)*dot(k.rgb,vec3(.3,.59,.11)); // un mapa blanco deslumbraría
    c=k*mapa+c*(1.-k.a*mapa);
  }
  if(pendiente>.5 && pend>=30. && d<7900.){
    vec3 p=pend<35.?tramos[0]:pend<40.?tramos[1]:pend<45.?tramos[2]:tramos[3];
    float a=.5*smoothstep(60.,130.,d);
    c=vec4(p*a,a)+c*(1.-a);
  }
  if(aludes>.5){
    // Rayado, para que no se confunda con la pendiente.
    vec2 v0=merc*encaje2[0].x+encaje2[0].yz, v1=merc*encaje2[1].x+encaje2[1].yz;
    vec2 e0=step(vec2(0.),v0)*step(v0,vec2(1.)), e1=step(vec2(0.),v1)*step(v1,vec2(1.));
    float z=e0.x*e0.y>.5?texture(t3,v0).a:texture(t4,v1).a*e1.x*e1.y;
    if(z>.5){
      // Grado del boletín según la región y la altitud: a más peligro, otro color y rayas más anchas.
      vec2 v=merc*plano.xy+plano.zw;
      int g=0;
      if(all(greaterThan(v,vec2(0.))) && all(lessThan(v,vec2(1.)))){
        int id=int(texture(t5,v).r*255.+.5);
        g=int(texelFetch(t6,ivec2(clamp(int(h/${PASO_TABLA}.),0,${CASILLAS - 1}),id),0).r*255.+.5);
      }
      vec3 p=g>0?niveles[min(g,5)-1]:cAlud;
      float r=fract((gl_FragCoord.x+gl_FragCoord.y)/trama), a=(r<.22+.07*float(g)?.85:.1)*smoothstep(60.,130.,d);
      c=vec4(p*a,a)+c*(1.-a);
    }
  }
  if(curvas>.5 && h>.5){
    // Con el mapa, que ya trae sus curvas, solo se dibujan las maestras.
    float f1=(1.-smoothstep(.12,.3,fw/paso))*(mapa>0.&&foto<.5?0.:1.), f5=1.-smoothstep(.12,.3,fw/(paso*5.));
    float cerca=smoothstep(40.,120.,d);
    float n=raya(h/paso,fw/paso,grosor)*f1*.75, g=raya(h/(paso*5.),fw/(paso*5.),grosor*2.)*f5;
    float s=max(raya(h/paso,fw/paso,grosor*3.)*f1*.22, raya(h/(paso*5.),fw/(paso*5.),grosor*4.)*f5*.4)*cerca;
    float a=max(n,g)*cerca;
    vec3 t=mix(curva1,curva2,sqrt(lejos));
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
    this.nombres = [];
    this.track = null; // {linea, senales}
    this.mapa = new Mapa(this.gl, () => this.alCambiar?.());
    this.aludes = new Mapa(this.gl, () => this.alCambiar?.(), { zooms: ZOOMS_ALUDES, url: urlAludes, unidad: 3 });
    this.prepara();
    // Si el sistema libera la memoria gráfica en segundo plano, se rehace al volver.
    lienzoGL.addEventListener('webglcontextlost', e => e.preventDefault());
    lienzoGL.addEventListener('webglcontextrestored', () => {
      this.prepara();
      this.mapa.reinicia(); this.aludes.reinicia(); this.conPlano = false;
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
    this.u = Object.fromEntries(['m', 'paso', 'grosor', 'curvas', 'relieve', 'alcance', 'mapa', 'modo', 'curva1', 'curva2', 'encaje', 'pendiente', 'aludes', 'trama', 'foto', 'tramos', 'cAlud', 'encaje2', 'plano', 'niveles', 't0', 't1', 't2', 't3', 't4', 't5', 't6']
      .map(n => [n, gl.getUniformLocation(prog, n)]));
    [0, 1, 2, 3, 4, 5, 6].forEach(i => gl.uniform1i(this.u['t' + i], i));
    this.vb = gl.createBuffer(); this.ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, FLOTANTES * 4, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, FLOTANTES * 4, 12);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, FLOTANTES * 4, 20);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, FLOTANTES * 4, 28);
    gl.enable(gl.DEPTH_TEST);
  }

  /** Grados del boletín por región y altitud; el plano de regiones se crea la primera vez. */
  ponGrados(tabla) {
    const gl = this.gl, pone = (unidad, w, h, datos) => {
      gl.activeTexture(gl.TEXTURE0 + unidad);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, datos);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    };
    if (!this.conPlano) { pone(5, ANCHO, ALTO, planoRegiones()); pone(6, CASILLAS, FILAS, tabla); this.conPlano = true; return; }
    gl.activeTexture(gl.TEXTURE6);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CASILLAS, FILAS, gl.RED, gl.UNSIGNED_BYTE, tabla);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  sube(malla) {
    this.malla = malla;
    this.ordena();
    const gl = this.gl;
    gl.bufferData(gl.ARRAY_BUFFER, malla.vert, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, malla.ind, gl.STATIC_DRAW);
  }

  ponNombres(nombres) { this.nombres = nombres; this.ordena(); }

  /** Junta altitudes y nombres por importancia; un alto con nombre no se rotula dos veces. */
  ordena() {
    const cumbres = this.nombres.filter(n => n.tipo === 'cumbre');
    const altos = (this.malla?.etiquetas || []).map(e => e.tipo !== 'alto' ? e : {
      ...e, peso: 0.3 * e.peso,
      conNombre: cumbres.some(c => Math.abs(diferencia(c.az, e.az)) < 1.2 && Math.abs(c.d - e.d) < 0.12 * e.d + 100),
    });
    this.rotulos = [...(this.track?.senales || []), ...this.nombres, ...altos].sort((x, y) => y.peso - x.peso || x.d - y.d);
  }

  ponTrack(track) { this.track = track; this.ordena(); }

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
    gl.uniform1f(u.grosor, 1.1 * this.k * pal.trazo);
    gl.uniform1f(u.curvas, o.curvas ? 1 : 0);
    gl.uniform1f(u.relieve, pal.relieve ? (o.relieve ? 0.9 : pal.relieve) : o.relieve ? 1 : 0);
    gl.uniform1f(u.modo, pal.modo);
    gl.uniform3fv(u.curva1, pal.curva1); gl.uniform3fv(u.curva2, pal.curva2);
    gl.uniform1f(u.alcance, o.alcance);
    gl.uniform1f(u.mapa, o.mapa ? o.mapaOpacidad / 100 : 0);
    gl.uniform1f(u.foto, o.foto ? 1 : 0);
    gl.uniform1f(u.pendiente, o.pendiente ? 1 : 0);
    gl.uniform3fv(u.tramos, pal.pend.flatMap(rgb));
    gl.uniform1f(u.aludes, o.aludes ? 1 : 0);
    if (o.aludes) {
      this.aludes.prepara();
      gl.uniform3fv(u.encaje2, this.aludes.encaje(this.malla.lat, this.malla.lon));
      gl.uniform4fv(u.plano, encajePlano(this.malla.lat, this.malla.lon)); gl.uniform3fv(u.niveles, pal.niveles.flatMap(rgb));
      gl.uniform3fv(u.cAlud, rgb(pal.alud)); gl.uniform1f(u.trama, 10 * this.k);
    }
    if (o.mapa) {
      this.mapa.prepara();
      gl.uniform3fv(u.encaje, this.mapa.encaje(this.malla.lat, this.malla.lon));
    }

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
    if (o.track && this.track) this.pintaTrack(b, f, o.avance);
    this.pintaRotulos(proy, o);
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
    const traza = (v, col, an) => { g.strokeStyle = col; g.lineWidth = an * pal.trazo; g.stroke(v); };
    traza(dentro, 'rgba(0,0,0,.35)', 2.6); traza(dentro, pal.cresta, 1.1);
    traza(cielo, 'rgba(0,0,0,.45)', 4.2); traza(cielo, pal.cielo, 2.2);
  }

  /** Continuo donde se ve, a trazos donde lo tapa el terreno, y apagado lo ya recorrido. */
  pintaTrack({ right: R, up: U, fwd: F }, f, avance) {
    const l = this.track.linea, g = this.ctx, w = this.w / 2, h = this.h / 2, CERCA = 1.5;
    const t = { ve: new Path2D(), tapa: new Path2D(), hecho: new Path2D() };
    // Recorta el tramo que queda detrás de la cámara.
    const corta = (a, b) => {
      const k = (CERCA - a[2]) / (b[2] - a[2]);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, CERCA];
    };
    const px = q => [w + f * q[0] / q[2], h - f * q[1] / q[2]];
    let antes = null, abierto = null, fin = null;
    for (let i = 0; i < l.length; i += 6) {
      const x = l[i], y = l[i + 1], z = l[i + 2];
      const c = [x * R[0] + y * R[1] + z * R[2], x * U[0] + y * U[1] + z * U[2], x * F[0] + y * F[1] + z * F[2]];
      if (antes && !l[i + 5] && (antes[2] > CERCA || c[2] > CERCA)) {
        const pa = px(antes[2] < CERCA ? corta(antes, c) : antes), pb = px(c[2] < CERCA ? corta(c, antes) : c);
        const tipo = !l[i + 4] ? 'tapa' : avance !== null && l[i + 3] <= avance ? 'hecho' : 've';
        if (Math.max(...pa.map(Math.abs), ...pb.map(Math.abs)) < 20000) {
          if (abierto !== tipo || !fin || Math.abs(fin[0] - pa[0]) + Math.abs(fin[1] - pa[1]) > 0.5) t[tipo].moveTo(...pa);
          t[tipo].lineTo(...pb);
          abierto = tipo; fin = pb;
        } else fin = null;
      }
      antes = c;
    }
    g.lineCap = g.lineJoin = 'round';
    const traza = (v, col, an) => { g.strokeStyle = col; g.lineWidth = an; g.stroke(v); };
    g.setLineDash([2, 7]);
    traza(t.tapa, 'rgba(0,0,0,.5)', 4); traza(t.tapa, pal.tapado, 2.2);
    g.setLineDash([]);
    traza(t.hecho, 'rgba(0,0,0,.45)', 5); traza(t.hecho, pal.hecho, 2.6);
    traza(t.ve, 'rgba(0,0,0,.6)', 7); traza(t.ve, pal.track, 4.2);
  }

  pintaRotulos(proy, o) {
    const g = this.ctx, puestos = [];
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const libre = (x, y, w, h) => {
      if (x - w / 2 < (Math.abs(y - o.medio) < o.semialto ? o.izquierda : 4) || x + w / 2 > this.w - (Math.abs(y - o.medioD) < o.semialtoD ? o.derecha : 4) || y < o.arriba || y > this.h - o.abajo) return false;
      for (const r of puestos) if (Math.abs(r[0] - x) < (r[2] + w) / 2 && Math.abs(r[1] - y) < (r[3] + h) / 2) return false;
      puestos.push([x, y, w, h]);
      return true;
    };
    const riosPuestos = new Set(), textos = []; // los textos van al final, sobre todas las guías
    const escribe = (...a) => textos.push(a);
    for (const e of this.rotulos) {
      const { tipo } = e;
      if (tipo === 'curva' ? !(o.altitudes && o.curvas) : tipo === 'alto' ? !o.altitudes || (o.cumbres && e.conNombre)
        : !o[CAPA[tipo]] || (tipo === 'rio' && riosPuestos.has(e.n))) continue;
      const p = proy(...e.p);
      if (!p || p[0] < 0 || p[0] > this.w || p[1] < 0 || p[1] > this.h) continue;
      g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 3;
      if (tipo === 'curva') {
        if (libre(p[0], p[1], 74, 40)) escribe(miles(e.h), p[0], p[1], '600 11px system-ui', pal.curva);
        continue;
      }
      if (tipo === 'rio' || tipo === 'agua') {
        const f = 'italic 600 12px system-ui', t = recorta(e.n);
        g.font = f;
        if (!libre(p[0], p[1], g.measureText(t).width + 14, 34)) continue;
        escribe(t, p[0], p[1] - (tipo === 'agua' ? 6 : 0), f, pal.agua);
        if (tipo === 'agua') escribe(`${this.altura(e)} · ${distancia(e.d)}`, p[0], p[1] + 8, '11px system-ui', pal.agua);
        else riosPuestos.add(e.n);
        continue;
      }
      // Cumbres, collados y altos sin nombre: rótulo encima, con una guía hasta el punto.
      const nombre = e.n ? recorta(e.n) : this.altura(e), color = tipo === 'paso' ? pal.paso : tipo === 'hito' ? pal.tapado : pal.texto;
      const detalle = e.tapado ? `tapado · ${distancia(e.d)}` : e.n ? `${this.altura(e)} · ${distancia(e.d)}` : distancia(e.d);
      const f1 = `600 ${tipo === 'paso' ? 12 : 13}px system-ui`, f2 = '11px system-ui';
      g.font = f1; const a1 = g.measureText(nombre).width;
      g.font = f2; const ancho = Math.max(a1, g.measureText(detalle).width) + 12;
      // Si el sitio está ocupado, prueba algo más arriba.
      const sube = (tipo === 'cumbre' ? [30, 66, 102] : [30, 66]).find(s => libre(p[0], p[1] - s, ancho, 34));
      if (!sube) continue;
      const y = p[1] - sube;
      g.beginPath(); g.moveTo(p[0], p[1] - 3); g.lineTo(p[0], y + 16);
      g.stroke(); g.save(); g.strokeStyle = color; g.lineWidth = 1.2; g.stroke(); g.restore();
      escribe(nombre, p[0], y - 6, f1, color);
      escribe(detalle, p[0], y + 8, f2, pal.detalle);
    }
    g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 3.5;
    for (const t of textos) this.texto(...t);
  }

  /** Lejos, el relieve de reserva solo permite dar la altitud aproximada. */
  altura(e) {
    return this.malla.oficial && e.d < 6400 ? metros(e.h) : '≈' + metros(Math.round(e.h / 10) * 10);
  }

  texto(t, x, y, fuente, color) {
    const g = this.ctx;
    g.font = fuente; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
  }
}

const CAPA = { cumbre: 'cumbres', paso: 'collados', agua: 'aguas', rio: 'aguas', hito: 'track' };
const recorta = t => t.length > 28 ? t.slice(0, 27) + '…' : t;
export const miles = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '.');
export const metros = n => miles(n) + ' m';
export const distancia = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0).replace('.', ',') + ' km';
