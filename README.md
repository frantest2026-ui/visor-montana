# Visor de montaña

Web para el móvil que dibuja el relieve de España sobre la imagen de la cámara: crestas, horizonte, curvas de nivel y altitudes. Es una ayuda, no un instrumento de navegación.

La guía del proyecto y sus fases están en [CLAUDE.md](CLAUDE.md). Está escrita la fase 1; falta comprobarla en un mirador real.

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
- `js/png.js`: lee las teselas sin pasar por canvas, porque algunos navegadores alteran esos píxeles.
- `js/app.js`: permisos, avisos, gestos y opciones.

## Acceso a los datos
| Fuente | Resultado |
|---|---|
| Terrain Tiles (AWS) | Permite lecturas desde el navegador (`Access-Control-Allow-Origin: *`). En España la base es EU-DEM, de unos 25 m. Se usa de reserva y para lo lejano. |
| IGN, elevación (WCS) | Permite lecturas desde el navegador. `image/tiff` da enteros de 16 bits y ocupa unas 4 veces menos que `application/asc`, que trae decimales. Pone 0 en el mar y fuera de España. También hay coberturas de 5 y 2 m. |
| IGN, mapa topográfico (WMTS, capa `MTN`) | Permite lecturas desde el navegador. Listo para la fase 2. |
| ICGC, aludes (WMS) | Responde y permite lecturas desde el navegador; capa `NZ.SnowAvalanche`. Dibujo sin probar. |

## Límites conocidos
- El terreno a menos de 100 m no oculta lo que hay detrás, porque el error del GPS lo haría poco fiable. En esos casos se pueden ver líneas dibujadas sobre una loma cercana.
- Más allá de 8 km, o si el IGN no responde, se usa EU-DEM, que suaviza las cumbres: Peñalara sale con 2.413 m en vez de 2.428.
- La brújula da el norte magnético; la declinación se compensa con el ajuste manual.
- El campo de visión de 65° es una estimación: conviene calibrarlo una vez en cada móvil.
- Tras un ajuste manual, el giroscopio puede desviarse con los minutos.
- Necesita conexión para descargar el relieve.
