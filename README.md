# Visor de montaña

Web para el móvil que dibuja el relieve de España sobre la imagen de la cámara: crestas, horizonte, curvas de nivel, mapa del IGN y nombres de cumbres, collados, lagos y ríos. También sigue tracks GPX. Es una ayuda, no un instrumento de navegación.

La guía del proyecto y sus fases están en [CLAUDE.md](CLAUDE.md). Están escritas las fases 1, 2 y 3; falta comprobarlas en un mirador real.

## Probarla
- Necesita HTTPS (GitHub Pages) para la cámara, la ubicación y los sensores.
- «Ver una demostración» funciona sin cámara, también en un ordenador.
- En local: `python3 -m http.server` y abrir `http://localhost:8000`.
- Pruebas del cálculo: `npm test` (Node 22, sin dependencias).

## Cómo funciona
- `js/terreno.js`: descarga la elevación y crea una malla polar alrededor del observador, con curvatura terrestre y refracción. Calcula crestas, horizonte y altitudes visibles.
- `js/tiff.js`: lee la elevación oficial del IGN. Se usa en los 8 km más cercanos y se mezcla con la de reserva.
- `js/dibujo.js`: WebGL para el relieve y las curvas; la profundidad oculta lo que queda detrás. Un lienzo 2D para crestas y rótulos.
- `js/orientacion.js`: el giroscopio da el movimiento y la brújula solo marca el norte. Tras un ajuste manual la brújula deja de corregir, hasta pulsar «Usar brújula».
- `js/nombres.js`: elige los nombres visibles y su importancia, según lo aislada que esté cada cumbre.
- `js/track.js`: lee el GPX y calcula avance, desnivel y desvío. El track se guarda solo en el navegador.
- `js/mapa.js`: mapa del IGN como textura, en tres niveles de detalle: hasta unos 2,5, 10 y 40 km.
- `datos/nombres`: nomenclátor en celdas de medio grado. Se rehace con `python3 herramientas/nombres.py CARPETA_TEMPORAL`.
- `js/png.js`: lee las teselas sin pasar por canvas, porque algunos navegadores alteran esos píxeles.
- `js/app.js`: permisos, avisos, gestos y opciones.

## Acceso a los datos
| Fuente | Resultado |
|---|---|
| Terrain Tiles (AWS) | Permite lecturas desde el navegador (`Access-Control-Allow-Origin: *`). En España la base es EU-DEM, de unos 25 m. Se usa de reserva y para lo lejano. |
| IGN, elevación (WCS) | Permite lecturas desde el navegador. `image/tiff` da enteros de 16 bits y ocupa unas 4 veces menos que `application/asc`, que trae decimales. Pone 0 en el mar y fuera de España. También hay coberturas de 5 y 2 m. |
| IGN, mapa topográfico (WMTS, capa `MTN`) | Permite lecturas desde el navegador. |
| IGN, nombres (WFS NGBE) | No permite lecturas desde el navegador: por eso van incluidos en `datos/nombres`. De cada río solo da la desembocadura. |
| IGN, ríos (WFS de hidrografía) | Permite lecturas desde el navegador. Da nombre y trazado. Se satura a ratos (error 503) y se reintenta. |
| ICGC, aludes (WMS) | Responde y permite lecturas desde el navegador; capa `NZ.SnowAvalanche`. Dibujo sin probar. |

## Límites conocidos
- El seguimiento del track solo funciona con la web abierta y la pantalla encendida.
- El aviso de desvío salta a partir de 40 m, o del doble del margen del GPS si es mayor, y tras dos lecturas seguidas.
- El desnivel no cuenta altibajos de menos de 5 m, así que puede diferir del que dan otras aplicaciones. Si el GPX no trae altitudes se usa el relieve, siempre que el track entero quede dentro del alcance.
- En rutas de ida y vuelta, al abrir la web a mitad de camino hacen falta unos metros andando para saber en qué sentido se va.
- La altitud de cumbres y collados se calcula con el relieve, no es la cota oficial. Va con «≈» cuando procede de la elevación de reserva.
- El mapa se ve desde donde está el observador: mirando al sur, sus letras quedan del revés.
- Solo se rotulan los cursos de agua llamados «Río» o «Riu», no los arroyos y barrancos.
- El nomenclátor es solo de España: no hay nombres al otro lado de la frontera.
- El terreno a menos de 100 m no oculta lo que hay detrás, porque el error del GPS lo haría poco fiable. En esos casos se pueden ver líneas dibujadas sobre una loma cercana.
- Más allá de 8 km, o si el IGN no responde, se usa EU-DEM, que suaviza las cumbres: Peñalara sale con 2.413 m en vez de 2.428.
- La brújula da el norte magnético; la declinación se compensa con el ajuste manual.
- El campo de visión de 65° es una estimación: conviene calibrarlo una vez en cada móvil.
- Tras un ajuste manual, el giroscopio puede desviarse con los minutos.
- Necesita conexión para descargar el relieve.
