#!/usr/bin/env python3
"""Prepara datos/nombres a partir del Nomenclátor Geográfico Básico de España (IGN, CC BY 4.0).

El servicio del IGN no permite leerlo desde el navegador, así que los nombres van en la web,
repartidos en celdas de medio grado. Uso:

    python3 herramientas/nombres.py CARPETA_TEMPORAL

Las páginas ya descargadas en la carpeta temporal se reutilizan.
"""
import json, math, re, subprocess, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

URL = ('https://www.ign.es/wfs-inspire/ngbe?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=gn:NamedPlace'
       '&NAMESPACES=xmlns(gn,http%3A%2F%2Finspire.ec.europa.eu%2Fschemas%2Fgn%2F4.0),'
       'xmlns(gmd,http%3A%2F%2Fwww.isotc211.org%2F2005%2Fgmd)')
TIPOS = {'Montaña': 'cumbre', 'Paso de montaña': 'paso', 'Masa de agua': 'agua', 'Glaciares': 'agua', 'Embalse': 'agua'}
PAGINA, CELDA = 4000, 0.5
SALIDA = Path(__file__).resolve().parent.parent / 'datos' / 'nombres'


def filtro(tipo):
    f = ("<fes:Filter xmlns:fes='http://www.opengis.net/fes/2.0' xmlns:gn='http://inspire.ec.europa.eu/schemas/gn/4.0' "
         "xmlns:gmd='http://www.isotc211.org/2005/gmd'><fes:PropertyIsEqualTo><fes:ValueReference>"
         "gn:localType/gmd:LocalisedCharacterString</fes:ValueReference><fes:Literal>%s</fes:Literal>"
         "</fes:PropertyIsEqualTo></fes:Filter>" % tipo)
    return '&FILTER=' + urllib.parse.quote(f)


def pide(url, *mas):
    return subprocess.run(['curl', '-sS', '--compressed', '-m', '240', '--retry', '3', url, *mas],
                          capture_output=True, check=True).stdout


def pagina(tmp, tipo, inicio):
    f = tmp / f"ng_{tipo.replace(' ', '_')}_{inicio}.json"
    for _ in range(3):
        try:
            return json.loads(f.read_text())['features']
        except (OSError, ValueError, KeyError):
            pide(f'{URL}&OUTPUTFORMAT=application/geo%2Bjson&COUNT={PAGINA}&STARTINDEX={inicio}{filtro(tipo)}', '-o', str(f))
    raise SystemExit(f'No se ha podido descargar {tipo} desde {inicio}')


def primero(x):
    return x[0] if isinstance(x, list) else x


def main():
    tmp = Path(sys.argv[1])
    tmp.mkdir(parents=True, exist_ok=True)
    celdas, vistos, cuenta = {}, set(), {}
    with ThreadPoolExecutor(3) as grupo:
        for tipo, clase in TIPOS.items():
            total = int(re.search(rb'numberMatched="(\d+)"', pide(URL + '&RESULTTYPE=hits' + filtro(tipo)))[1])
            ids = set()
            for rasgos in grupo.map(lambda i: pagina(tmp, tipo, i), range(0, total, PAGINA)):
                for r in rasgos:
                    ids.add(r['id'])
                    nombre = primero(primero(r['properties']['name'])['GeographicalName'])
                    texto = primero(primero(nombre['spelling'])['SpellingOfName'])['text'].strip()
                    lon, lat = r['geometry']['coordinates'][:2]
                    clave = (clase, texto, round(lat, 3), round(lon, 3))
                    if not texto or clave in vistos:
                        continue
                    vistos.add(clave)
                    f, c = math.floor(lat / CELDA), math.floor(lon / CELDA)
                    celdas.setdefault(f'{f}_{c}', {}).setdefault(clase, []).append(
                        [texto, round((lat - f * CELDA) * 1e5), round((lon - c * CELDA) * 1e5)])
                    cuenta[clase] = cuenta.get(clase, 0) + 1
            if len(ids) != total:
                raise SystemExit(f'{tipo}: se esperaban {total} y han llegado {len(ids)} distintos')
    SALIDA.mkdir(parents=True, exist_ok=True)
    for f in SALIDA.glob('*.json'):
        f.unlink()
    for k, d in celdas.items():
        for lista in d.values():
            lista.sort()
        (SALIDA / f'{k}.json').write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'), sort_keys=True))
    (SALIDA / 'indice.json').write_text(json.dumps(sorted(celdas), separators=(',', ':')))
    print(cuenta, len(celdas), 'celdas')


main()
