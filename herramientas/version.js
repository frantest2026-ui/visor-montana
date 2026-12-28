// Actualiza en sw.js la lista de archivos de la web y sus huellas.
// Hay que ejecutarlo antes de publicar cualquier cambio: node herramientas/version.js
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../', import.meta.url);

export function conHuellas() {
  const rutas = ['index.html', 'manifest.webmanifest', 'css/estilo.css', 'datos/nombres/indice.json',
    ...['js', 'iconos'].flatMap(d => readdirSync(new URL(d + '/', raiz)).sort().map(f => `${d}/${f}`))];
  const huella = r => 'sha256-' + createHash('sha256').update(readFileSync(new URL(r, raiz))).digest('base64');
  return readFileSync(new URL('sw.js', raiz), 'utf8')
    .replace(/const ARCHIVOS = \{[^}]*\};/, `const ARCHIVOS = {\n${rutas.map(r => `  '${r}': '${huella(r)}',\n`).join('')}};`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('sw.js', raiz), conHuellas());
