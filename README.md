# Visor de montaña

Web para el móvil que dibuja el relieve de España sobre la imagen de la cámara: crestas, horizonte, curvas de nivel, mapa del IGN y nombres de cumbres, collados, lagos y ríos. También sigue tracks GPX. Es una ayuda, no un instrumento de navegación.

La guía del proyecto y sus fases están en [CLAUDE.md](CLAUDE.md). Están escritas las fases 1 a 5; falta comprobarlas en un mirador real.

## Probarla
- Necesita HTTPS (GitHub Pages) para la cámara, la ubicación y los sensores.
- «Ver la simulación completa» y los demás lugares funcionan sin cámara, también en un ordenador. La simulación usa montaña y ortofoto reales, pero el track, la tormenta y los avisos son inventados (`js/ejemplo.js`); el track no es un camino comprobado.
- En local: `python3 -m http.server` y abrir `http://localhost:8000`.
- **Antes de publicar cualquier cambio:** `node herramientas/version.js`. Actualiza en `sw.js` las huellas de los archivos; sin eso, los móviles que ya tienen la web guardada no reciben la versión nueva. `npm test` avisa si falta.
- Pruebas del cálculo: `npm test` (Node 22, sin dependencias).

## Cómo funciona
- `js/terreno.js`: descarga la elevación y crea una malla polar alrededor del observador, con curvatura terrestre y refracción. Calcula crestas, horizonte y altitudes visibles.
- `js/tiff.js`: lee la elevación oficial del IGN. El MDT25 se usa en los 8 km más cercanos y se mezcla con la de reserva. El MDT05 (5 m) se usa hasta 1,5 km, por casillas fijas de 0,02° (unos 0,4 MB cada una), suavizado porque llega en metros enteros.
- `js/dibujo.js`: WebGL para el relieve y las curvas; la profundidad oculta lo que queda detrás. Un lienzo 2D para crestas y rótulos.
- `js/orientacion.js`: el giroscopio da el movimiento y la brújula solo marca el norte. Tras un ajuste manual la brújula deja de corregir, hasta pulsar «Usar brújula». Si el iPhone deja de enviar lecturas, se avisa y se intenta reactivar. El zoom de «Ajustar» (2× y 4×) amplía a la vez la cámara y el dibujo, y se quita al terminar.
- `js/nombres.js`: elige los nombres visibles y su importancia, según lo aislada que esté cada cumbre.
- `js/track.js`: lee el GPX y calcula avance, desnivel y desvío. El track se guarda solo en el navegador.
- `js/cinta.js`: corona de grados de la brújula, a la misma escala que el paisaje.
- `js/temas.js`: colores del dibujo en día, niebla y noche; los de la interfaz son variables de `css/estilo.css`. Un color nuevo debe definirse en los tres.
- `js/perfil.js`: gráfica del desnivel.
- `js/altimetro.js`: regla de altitud y desnivel andado. La siguiente cota (altos y bajos separados al menos 30 m) la calcula `js/track.js`.
- `js/incendio.js`: índice FWI con 92 días de tiempo horario (se guarda solo el resultado, cada 6 horas) y clases de EFFIS. `js/velocidad.js`: velocidad de marcha con el GPS.
- `js/meteo.js`: cálculos del tiempo (UV, previsión, lectura del radar, movimiento de la lluvia y cuándo repetir avisos). `js/tiempo.js` descarga y `js/panelmeteo.js` redacta y muestra. Los avisos llevan `{icono, titulo, cifra, sub, consejo, texto, marca}`; `texto` es la versión para el reposo.
- En horizontal, `css/estilo.css` reparte altitud a la izquierda, botones a la derecha y datos abajo; `tumbado` en `js/app.js` usa la misma condición. A los 5 segundos sin tocar, los botones se retiran hacia su lado, y en vertical hacia abajo (clase `apartados`); el toque que los hace volver no pulsa ninguno. El modo guantes es el atributo `data-guantes` y agranda todas las superficies de toque.
- `js/aludes.js`: tramos de pendiente, cobertura de la cartografía oficial y boletines. La pendiente se calcula en `js/terreno.js` sobre 50 m.
- `js/boletin.js`, `js/boletines.js`: grado de peligro por región y altitud, y su descarga. `js/regiones.js` se genera con `herramientas/regiones.py` a partir de [eaws-regions](https://gitlab.com/eaws/eaws-regions) (CC0).
- `js/zonas.js`: qué necesita cada zona y su descarga. Cada zona es una caché `zona-…` del navegador. `js/almacen.js` busca primero en lo guardado y después en la red.
- `sw.js`: guarda la propia web para abrirla sin red.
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
| ICGC, aludes (WMS) | Funciona, con lecturas desde el navegador. Capa `NZ.SnowAvalanche`: solo Cataluña y sin grados de peligro. |
| Boletines de aludes: Aragón, Aran (CAAML 6) e ICGC (JSON) | Funcionan, con lecturas desde el navegador. Direcciones tomadas de pyAvaCore; no se ha encontrado documentación oficial, así que pueden cambiar. |

## Límites conocidos
- Aludes: la pendiente se mide sobre 50 m, con relieve de 5 m hasta 1,5 km y de 25 m más lejos, lo que suaviza los resaltes, y solo se pinta hasta 8 km. No se calculan zonas de llegada. Fuera de Cataluña no se ha encontrado un servicio oficial de cartografía: se indica «sin datos». Aplicar el grado del boletín a las zonas cartografiadas es una combinación propia, no un producto oficial: el grado describe una región entera.
- Boletines: se leen los de Aragón, Val d'Aran e ICGC. El ICGC escribe la altitud como texto; si no es una frase inequívoca, el grado mayor se aplica a todas las altitudes. Lo mismo con el límite del bosque y los cambios por horas. Los de AEMET (Navarra, Picos de Europa, Guadarrama) solo se enlazan.
- Tormentas: se deducen de la lluvia intensa del radar (RainViewer, imágenes cada 10 minutos, alrededor de 1 km por píxel) y de los códigos de tormenta de la previsión (Open-Meteo). No hay detección de rayos. El radar puede no ver la lluvia entre montañas.
- La llegada supone que la lluvia sigue con el movimiento de la última media hora.
- Los avisos solo funcionan con la web abierta. Las notificaciones con el móvil bloqueado exigirían un servidor.
- Windy (API de pago), meteoblue y AEMET (clave personal) no se consultan de forma automática: la web es pública y la clave quedaría a la vista. Hay enlaces a los tres.
- Índice UV y tiempo sin conexión: se usa la última previsión guardada, de hasta 36 horas. El radar no se guarda.
- Safari puede borrar lo guardado si pasan días sin usar la web. Añadida a la pantalla de inicio no ocurre, pero guarda sus datos aparte de Safari: zonas y track deben cargarse desde ese icono.
- La zona se guarda para el alcance elegido en «Capas» al descargarla (50 km de fábrica). Con un alcance mayor faltará el relieve lejano.
- La descarga se detiene si la web pasa a segundo plano; «Completar» sigue donde se quedó.
- En reposo la pantalla queda en negro, pero no se apaga: si se bloquea el móvil, se deja de seguir el track.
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
