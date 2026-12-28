// Guarda la web en el móvil para abrirla sin cobertura.
// La lista la escribe herramientas/version.js: cada archivo va con su huella, y así
// nunca se mezclan archivos de dos versiones distintas.
const ARCHIVOS = {
  'index.html': 'sha256-ZLd5rRxdllZigqf9wznkEdcegmb/2wDTG7R2rJNSsNE=',
  'manifest.webmanifest': 'sha256-Lj64J9pao1UI9j9diZIlx5CnTMigU5fYYpQuswhgqbA=',
  'css/estilo.css': 'sha256-Ax+4e/b6Wd1YHn1OuvacjPXADmMS2lRk5Fdr4+lQt9Q=',
  'datos/nombres/indice.json': 'sha256-MOgcGGPTIusBCMGwmDJfDtkaayKp9wKZyCzvc0OpEJg=',
  'js/almacen.js': 'sha256-HFnWQf7E2Ip8538JHwy+GlT6mNN1LU636AUYHvRWF/4=',
  'js/altimetro.js': 'sha256-ZCofIKjnQvo9GbYeXbdtxlnrqGmDSuaHuEnTRVrzAMA=',
  'js/app.js': 'sha256-6KebxkAnUiDFW/ADAK5olIho4BCLqK7gtU2v/1kKB5o=',
  'js/cinta.js': 'sha256-+Ye95n8HGrP6K7tn9Zh7uzh5dHNwCJMlB9lheZi60s0=',
  'js/dibujo.js': 'sha256-K3stSk40irBO4nDW5Y2s8x7j025qI53CjxVFlFSdh+M=',
  'js/geo.js': 'sha256-SQbt8nYV7fHXQr+TvTxrO5EsUucsOW8u+odFJOt/Ct0=',
  'js/mapa.js': 'sha256-v6bvBWaGSV6ue8CMutc+F/5qS/fyCTMiCFZcqUeiTtg=',
  'js/meteo.js': 'sha256-dD/qkwut/mTyOa5DP1rt0me/wzkXxij2W0KZAEupGEo=',
  'js/nombres.js': 'sha256-xrrgfLtCF2hFkFcamT1QhgCYP8b6enw5DU+4AuUWxtI=',
  'js/orientacion.js': 'sha256-4bqYs8uAaDe5krmORZVaDcvzyJIalF3ip6jeXGGcrDE=',
  'js/panelmeteo.js': 'sha256-xkacAf0/XZBCN3luil0e9EIonT5LCfN4UBqLFZ7k2xM=',
  'js/panelzonas.js': 'sha256-1zVppaC7uBrtOniPfI/gRUsfmkj1zCzLusPbkaCcDLM=',
  'js/perfil.js': 'sha256-m5GSqjOjft7QYzraitNi3yFaNHpIjP98gShoDO3xuIU=',
  'js/png.js': 'sha256-Ujl7c2nEFiIIiUTaNrJTT730EkE2ec/fBat5H1/U0Ok=',
  'js/temas.js': 'sha256-0oE4YBdw1Z9akyLh4KK1SQaXpJea5xu1+3uJVK7kXxw=',
  'js/terreno.js': 'sha256-ZA8jCVFiThtzz28fmceRLPXnHCB2Btu2c0EkmDi8mcQ=',
  'js/tiempo.js': 'sha256-mND6WpMfJR6smfq9roCIHeaALXfVBeiL+p2i1w4WjJ0=',
  'js/tiff.js': 'sha256-eZ9QGLADz2zAW/wdC+GCrL9AjKP5eXXIX5ip6mybmlA=',
  'js/trabajador.js': 'sha256-tPYNVupiR93LAJ6vE+ZapGl24mIwM4XNkWQ8gZv3kEM=',
  'js/track.js': 'sha256-PtoThAV7qAAg1jH2SNTty6Yxy5pgiLaQaYMTzI0xJxE=',
  'js/zonas.js': 'sha256-4IxgRWZe3P4Q9DjSTVR9sU9loz+/a9xDhqldqlmgKZg=',
  'iconos/180.png': 'sha256-u7Jo/WNxXi1ElHj9Oauws2dwGeoEsPhH4yVKs+J1bkg=',
  'iconos/192.png': 'sha256-lIZmIK0oaNn10fJxzgBs8truUId3qWSz+G82u5vpu/A=',
  'iconos/512.png': 'sha256-xZkAYMlGb7eEbh6q6NxdUFwY7waSwjOBrpb9lCVowSc=',
};
const VERSION = 'web-' + Object.values(ARCHIVOS).join('').replace(/[^a-zA-Z0-9]/g, '').split('')
  .reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36);

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(VERSION);
  await Promise.all(Object.entries(ARCHIVOS).map(async ([ruta, integrity]) => {
    const r = await fetch(ruta, { cache: 'no-cache', integrity });
    if (!r.ok) throw new Error(ruta + ': HTTP ' + r.status);
    await cache.put(ruta, r);
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('web-') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    return await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }) || fetch(e.request);
  })());
});
