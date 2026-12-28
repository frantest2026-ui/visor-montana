"""Genera js/regiones.js con los límites de las regiones de los boletines de aludes.
Uso: python3 -I herramientas/regiones.py <copia de https://gitlab.com/eaws/eaws-regions> (CC0)."""
import json, math, sys
base = sys.argv[1] + '/public/'
nombres = json.load(open(base + 'micro-regions_names/es.json'))
K = math.cos(math.radians(42.5))
def dp(a, e):
    if len(a) < 3: return a
    (x0, y0), (x1, y1) = a[0], a[-1]; L = math.hypot((x1 - x0) * K, y1 - y0); m = j = 0
    for i, (x, y) in enumerate(a[1:-1], 1):
        d = abs((x1 - x0) * K * (y - y0) - (x - x0) * K * (y1 - y0)) / L if L else math.hypot((x - x0) * K, y - y0)
        if d > m: m, j = d, i
    return dp(a[:j + 1], e)[:-1] + dp(a[j:], e) if m > e else [a[0], a[-1]]
sal = []
for f in ('ES-AR', 'ES-CT-L', 'ES-CT'):
    for g in json.load(open(f'{base}micro-regions/{f}_micro-regions.geojson.json'))['features']:
        i, c = g['properties']['id'], g['geometry']['coordinates']
        if g['properties'].get('end_date'): continue
        anillos = []
        for p in ([c] if g['geometry']['type'] == 'Polygon' else c):
            for r in p:
                r = [q[:2] for q in r]; h = len(r) // 2
                s = dp(r[:h + 1], .0007)[:-1] + dp(r[h:], .0007)
                if len(s) > 4: anillos.append([round(v, 4) for x, y in s for v in (y, x)])
        sal.append([i, ' '.join(nombres[i].replace('- ', ' - ').split()), anillos])
print('// Generado por herramientas/regiones.py. Límites de los servicios de aludes (EAWS, eaws-regions, CC0).\n// Cada región: código, nombre y anillos [lat, lon, lat, lon…].\nexport const REGIONES = [')
for r in sal: print(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + ',')
print('];')
