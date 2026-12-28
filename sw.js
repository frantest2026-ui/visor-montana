// Guarda la web en el móvil para abrirla sin cobertura.
// La lista la escribe herramientas/version.js: cada archivo va con su huella, y así
// nunca se mezclan archivos de dos versiones distintas.
const ARCHIVOS = {
  'index.html': 'sha256-0Y9XhM0O0SWEWXMo3YCOtx5+0VRekTEmgmYnchuYuU4=',
  'manifest.webmanifest': 'sha256-Lj64J9pao1UI9j9diZIlx5CnTMigU5fYYpQuswhgqbA=',
  'css/estilo.css': 'sha256-SzvijSua0zGBJ4hNjx3DwMqWrya31azcACEGGOKfrNs=',
  'datos/nombres/indice.json': 'sha256-MOgcGGPTIusBCMGwmDJfDtkaayKp9wKZyCzvc0OpEJg=',
  'js/almacen.js': 'sha256-HFnWQf7E2Ip8538JHwy+GlT6mNN1LU636AUYHvRWF/4=',
  'js/altimetro.js': 'sha256-ZCofIKjnQvo9GbYeXbdtxlnrqGmDSuaHuEnTRVrzAMA=',
  'js/aludes.js': 'sha256-JoC4345qE0inyVHO10cwazkNuXlpF4uDmtEAxZbpTBE=',
  'js/app.js': 'sha256-lYVWeYkHX8imC73st/ub5z7YGyH14jn35vJkvyPsQRo=',
  'js/boletin.js': 'sha256-+VMTqQAkeQzYhlZkFWXBtIrxIZvdN4+VqJ+3FSQu5DU=',
  'js/boletines.js': 'sha256-mz+GqgjbceW61Hl/kDsyOoxTbOkJUZjv+KiT9ksdaMU=',
  'js/cinta.js': 'sha256-+Ye95n8HGrP6K7tn9Zh7uzh5dHNwCJMlB9lheZi60s0=',
  'js/dibujo.js': 'sha256-o/88c8u6QD/qu7JbRwgQuWZNaN+cZBpgMPRixkvY7ZY=',
  'js/ejemplo.js': 'sha256-CFPO6yh/juAXCy+L4s7EFSwxzTQ8HFZ6LjecWP5xuKo=',
  'js/geo.js': 'sha256-SQbt8nYV7fHXQr+TvTxrO5EsUucsOW8u+odFJOt/Ct0=',
  'js/mapa.js': 'sha256-SiS3RERUEGjOVaU0r+m9zH2GdApCaeYBdlfu2H+96vg=',
  'js/meteo.js': 'sha256-dD/qkwut/mTyOa5DP1rt0me/wzkXxij2W0KZAEupGEo=',
  'js/nombres.js': 'sha256-VmflUjbT2IWTzTKgC/F8NO8I3kNdiYZmo+2+4RwVA1U=',
  'js/orientacion.js': 'sha256-4bqYs8uAaDe5krmORZVaDcvzyJIalF3ip6jeXGGcrDE=',
  'js/panelmeteo.js': 'sha256-slUwv1oxsAS/X1f/WuoHfLgTqCzWPZKiyXd8ZqHOMYg=',
  'js/panelzonas.js': 'sha256-7Af9e2Er5KXoaCmDwzrqUHWajC0+RhCdaSFMFKkRRq8=',
  'js/perfil.js': 'sha256-5TlsGfR/80sjjIvs/Gy+pMvXQ4VHFm3vDA3qANVlkFI=',
  'js/png.js': 'sha256-Ujl7c2nEFiIIiUTaNrJTT730EkE2ec/fBat5H1/U0Ok=',
  'js/regiones.js': 'sha256-i8mQstJKJCA9laByIApkV2+VgCV5/F5h2rGGpOWmiq0=',
  'js/temas.js': 'sha256-4REyeZ7uzSX57Ik5QeUzw0Ay4bvLSUol4+C6vvpl7eA=',
  'js/terreno.js': 'sha256-sB1DtBQBUKM02wY1vCzT2i6peWMI70K2/pohKtlpwUo=',
  'js/tiempo.js': 'sha256-KKgq2IFOxRpCsJ6Gqh5UjTgkE/P1zxDmm2FeNgNHZnA=',
  'js/tiff.js': 'sha256-eZ9QGLADz2zAW/wdC+GCrL9AjKP5eXXIX5ip6mybmlA=',
  'js/trabajador.js': 'sha256-PPGQ3+QyjjhD+5TOczFKfP1kH349uh1oKV2IDdlwQhM=',
  'js/track.js': 'sha256-PtoThAV7qAAg1jH2SNTty6Yxy5pgiLaQaYMTzI0xJxE=',
  'js/zonas.js': 'sha256-pzdV3ahPoLrxaoidwYXflueP8mSAWLNPmu/0vP1K010=',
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
