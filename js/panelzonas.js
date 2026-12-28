// Apartado «Sin cobertura» de la pantalla de inicio.
import { conCaches } from './almacen.js';
import { Nomenclator, bajaJSON } from './nombres.js';
import { distanciaRumbo } from './geo.js';
import * as zonas from './zonas.js';

const $ = id => document.getElementById(id);
const NOMBRES = { todo: 'todo', elevacion: 'relieve', ign: 'relieve de detalle', fino: 'relieve de 5 m', nombres: 'nombres', rios: 'ríos', aludes: 'zonas de aludes', mapa: 'mapa' };
const tam = b => b < 1e6 ? '<1 MB' : Math.round(b / 1e6) + ' MB';

/** «dame» ofrece {track(), lugares, leeCoordenadas(texto), alcance()}. */
export function preparaZonas(dame) {
  if (!conCaches || !window.isSecureContext) {
    $('zona-estado').textContent = 'Este navegador no permite guardar zonas.';
    $('zona-form').hidden = true;
    return { cambiaTrack() {} };
  }
  let corte = null, cuenta = 0;
  const di = (t, mal = false) => { $('zona-estado').textContent = t; $('zona-estado').classList.toggle('fallo', mal); };

  const ubicacion = () => new Promise((si, no) => {
    if (!navigator.geolocation) no(new Error('Este navegador no da la ubicación'));
    else navigator.geolocation.getCurrentPosition(p => si([p.coords.latitude, p.coords.longitude]),
      () => no(new Error('No se ha podido obtener tu ubicación')), { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
  });

  /** Lo elegido en el formulario, listo para descargar. */
  async function ficha() {
    const v = $('zona-lugar').value, radio = +$('zona-radio').value;
    const opciones = { mapa: $('zona-mapa').checked, fino: $('zona-fino').checked, alcance: dame.alcance() };
    const base = { id: Date.now().toString(36), opciones, fecha: Date.now() };
    if (v === 'track') {
      const t = dame.track();
      return { ...base, nombre: `Track ${t.nombre || 'sin nombre'}`, centros: zonas.centrosTrack(t.puntos) };
    }
    let p, nombre;
    if (v === 'aqui') p = await ubicacion();
    else if (v === 'propias') {
      p = dame.leeCoordenadas($('zona-coordenadas').value);
      if (!p) throw new Error('Escribe la latitud y la longitud, por ejemplo: 40.8502, -3.9561');
    } else { const l = dame.lugares[v]; p = [l.lat, l.lon]; nombre = l.n.split(',')[0]; }
    if (!nombre) {
      const cerca = await new Nomenclator().cerca(...p, 6000).catch(() => []);
      const d = l => distanciaRumbo(...p, l.lat, l.lon).d;
      const m = cerca.reduce((a, b) => !a || d(b) < d(a) ? b : a, null);
      nombre = m ? `Cerca de ${m.n}` : p.map(x => x.toFixed(3)).join(', ');
    }
    return { ...base, nombre: `${nombre}, ${radio / 1000} km`, centros: zonas.centrosCirculo(...p, radio) };
  }

  /** Estimación sin pedir la ubicación: el tamaño apenas depende del lugar. */
  async function estima() {
    const n = ++cuenta, v = $('zona-lugar').value;
    $('zona-radio').parentElement.hidden = v === 'track';
    $('zona-coordenadas').hidden = v !== 'propias';
    const l = dame.lugares[v] || dame.lugares[0];
    const centros = v === 'track' ? zonas.centrosTrack(dame.track().puntos) : zonas.centrosCirculo(l.lat, l.lon, +$('zona-radio').value);
    const indice = new Set(await bajaJSON('indice.json').catch(() => []));
    if (n !== cuenta) return;
    const mb = zonas.estima(zonas.contenido(centros, { mapa: $('zona-mapa').checked, fino: $('zona-fino').checked, alcance: dame.alcance() }, indice));
    $('zona-peso').textContent = `Ocupará unos ${mb} MB. Mejor con wifi.`;
  }

  async function baja(f) {
    corte = new AbortController();
    $('zona-baja').textContent = 'Detener';
    let vela = null;
    try {
      di('Preparando…');
      navigator.storage?.persist?.().catch(() => {});
      navigator.wakeLock?.request('screen').then(v => { vela = v; }, () => {});
      f = typeof f === 'function' ? await f() : f;
      const indice = new Set(await bajaJSON('indice.json'));
      const r = await zonas.descarga(f, indice, {
        senal: corte.signal,
        avisa: (h, t, b) => di(`Descargando «${f.nombre}»: ${Math.floor(h / t * 100)} % · ${tam(b)}. Mantén la web abierta.`),
      });
      const n = Object.values(r.faltan).reduce((a, b) => a + b, 0);
      if (corte.signal.aborted) di('Descarga detenida. Con «Completar» sigue donde se quedó.');
      else if (n) di(`Han faltado algunas partes (${falta(r)}). «Completar» vuelve a intentarlo.`, true);
      else di(`«${f.nombre}» está lista para usarse sin cobertura.`);
    } catch (e) { di(e.message + '.', true); }
    vela?.release().catch(() => {});
    corte = null;
    $('zona-baja').textContent = 'Descargar';
    pinta();
  }
  const falta = z => Object.keys(z.faltan || {}).map(k => NOMBRES[k]).join(', ');

  async function pinta() {
    const l = await zonas.lista().catch(() => []);
    $('zona-lista').replaceChildren(...l.map(z => {
      const li = document.createElement('li'), t = document.createElement('span');
      const incompleta = falta(z);
      t.textContent = `${z.nombre} · ${tam(z.bytes)}${incompleta ? ` · falta: ${incompleta}` : ''}`;
      li.append(t);
      const boton = (texto, f) => { const b = document.createElement('button'); b.textContent = texto; b.onclick = f; li.append(b); return b; };
      if (incompleta) boton('Completar', () => { if (!corte) baja(z); });
      let seguro = false;
      const b = boton('Borrar', async () => {
        if (corte) return;
        if (!seguro) { seguro = true; b.textContent = '¿Borrar?'; setTimeout(() => { seguro = false; b.textContent = 'Borrar'; }, 4000); return; }
        await zonas.borra(z.id); di(''); pinta();
      });
      return li;
    }));
  }

  $('zona-lugar').add(new Option('Alrededor de mí', 'aqui'));
  dame.lugares.forEach((l, i) => $('zona-lugar').add(new Option(l.n, i)));
  $('zona-lugar').add(new Option('Otras coordenadas…', 'propias'));
  for (const i of ['zona-radio', 'zona-mapa', 'zona-fino']) $(i).onchange = estima;
  // En una zona redonda el relieve de 5 m pesa mucho: solo se propone a lo largo de un track.
  const cambiaLugar = () => { $('zona-fino').checked = $('zona-lugar').value === 'track'; };
  $('zona-lugar').onchange = () => { cambiaLugar(); estima(); };
  $('zonas').addEventListener('toggle', () => { if ($('zonas').open) { estima(); pinta(); } });
  $('zona-baja').onclick = () => corte ? corte.abort() : baja(ficha);

  return {
    /** El track se ofrece como primera opción cuando lo hay. */
    cambiaTrack(hay) {
      const op = $('zona-lugar').querySelector('[value=track]');
      if (hay && !op) $('zona-lugar').add(new Option('A lo largo de tu track', 'track'), 0);
      if (!hay) op?.remove();
      $('zona-lugar').selectedIndex = 0; cambiaLugar();
      if ($('zonas').open) estima();
    },
  };
}
