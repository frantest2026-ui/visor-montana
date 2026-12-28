# Visor de montaña con realidad aumentada

## Qué es
Web para el móvil que abre la cámara y dibuja sobre el paisaje real el terreno de España: curvas de nivel, altitudes, mapa del IGN, accidentes geográficos, tracks GPS y, más adelante, zonas de aludes.

Proyecto independiente de GasRoute: repositorio, web y sesión propios. No modificar GasRoute desde aquí.

## Cómo trabajar con el usuario
- Hablarle en español, con tono suave y respetuoso, sin órdenes tajantes.
- Avanzar sin pedir permiso a cada paso; preguntar solo en decisiones críticas.
- Prefiere que Claude suba los cambios a GitHub.
- Prueba en un iPhone. Dar siempre el enlace y qué conviene mirar.

## Condiciones técnicas
- Cámara, ubicación y sensores exigen HTTPS: probar en GitHub Pages, no abriendo el archivo suelto ni como artefacto de Claude (allí están bloqueados).
- iPhone: pedir el permiso de movimiento (`DeviceOrientationEvent.requestPermission`) dentro de un toque. El rumbo llega en `webkitCompassHeading`.
- Android: usar `deviceorientationabsolute`.
- No depender de WebXR: no se cuenta con ello en Safari de iPhone. Alinear con GPS + brújula + inclinación.
- La brújula puede desviarse varios grados. El ajuste manual (arrastrar hasta que el perfil dibujado coincida con las cumbres) es una función básica, no un extra.
- Calibrar también el campo de visión de la cámara.
- En la montaña puede no haber cobertura: la descarga previa de zonas es necesaria.

## Datos
| Dato | Fuente | Estado |
|---|---|---|
| Elevación oficial (5 y 25 m) | WCS `https://servicios.idee.es/wcs-inspire/mdt`, cobertura `Elevacion4258_25`, `FORMAT=application/asc` | Responde y entrega archivo; contenido sin revisar |
| Mapa topográfico | WMTS `https://www.ign.es/wmts/mapa-raster`, capa `MTN`, `GoogleMapsCompatible`, `image/jpeg` | Documentado; sin probar |
| Elevación de reserva | Terrain Tiles de AWS, formato Terrarium: `(R*256 + G + B/256) - 32768` | Documentado; sin probar |
| Zonas de aludes, solo Cataluña | WMS del ICGC `https://geoserveis.ide.cat/servei/catalunya/inspire-zones-riscos-naturals/wms` | Sin probar |
| Terreno de aludes, Guadarrama | Mapa ATES, nota técnica 44 de AEMET (PDF) | Falta ver si hay datos descargables |

**Primera comprobación:** si estos servicios permiten lecturas desde el navegador (CORS). Si el IGN no lo permite, usar la elevación de reserva o preparar zonas ya descargadas dentro del repositorio.

Mostrar siempre la atribución de cada fuente, empezando por el IGN (CC BY 4.0).

## Fases
1. **Terreno sobre la cámara.** Cámara, GPS, orientación, malla de elevación, curvas de nivel con altitud y ajuste manual. Ocultar lo que queda detrás de una montaña. Corregir curvatura terrestre. Incluir un modo de demostración sin cámara.
   Hecho cuando: en un mirador conocido, el perfil dibujado coincide con las cumbres reales tras el ajuste.
2. **Mapa y nombres.** Mapa del IGN sobre el relieve, con transparencia, y nombres de cumbres, collados y ríos con distancia y altitud.
3. **Tracks.** Importar GPX, pegarlo al terreno, mostrar posición en directo, distancia restante, desnivel y aviso de desvío. Diferenciar los tramos visibles de los ocultos.
4. **Sin cobertura.** Descargar una zona y usarla sin red. Vigilar batería.
5. **Aludes.** Capas separadas: pendiente calculada (tramos de 30° a 45°), cartografía oficial donde exista y enlace al boletín del día.
6. **Guía en gafas.** Mostrar en unas gafas con pantalla una versión mínima del track: flecha de dirección, distancia al siguiente punto, desnivel restante y aviso de desvío. El móvil calcula y las gafas solo muestran. No incluye la línea superpuesta al terreno: 5° de error la desplazan casi 90 m a 1 km.
   Hecho cuando: la guía se lee en unas gafas reales durante una ruta conocida y se apaga al instante.

### Preparar la fase 6 sin construirla todavía
- Mantener el cálculo de la guía separado de su dibujo. `js/track.js` ya no depende de la pantalla: conservarlo así.
- Los datos nuevos de guía (rumbo a seguir, distancia al siguiente punto) van en el cálculo, no en `js/app.js`, y se entregan como datos y no como textos ya redactados.
- Safari en iPhone no permite Bluetooth desde una web: para gafas como las ENGO haría falta una app nativa pequeña.
- Primera candidata: ENGO 2 (deportivas, plataforma ActiveLook). REKKIE (ventisca): no se ha encontrado forma de enviarle datos propios. Confirmar con el fabricante compatibilidad, frío intenso y uso con casco antes de que el usuario compre nada.

## Seguridad
- La app es una ayuda, no un instrumento de navegación único. Mostrar siempre la precisión del GPS y de la brújula, y avisar cuando sean malas.
- No presentar nunca una zona como «segura». Distinguir «sin riesgo cartografiado» de «sin datos».
- La pendiente no equivale al riesgo de aludes: faltan nieve, viento, temperatura y zonas de llegada desde arriba.
- En las gafas, mostrar muy poco y permitir apagarlo al instante. La flecha orienta, pero no avisa de cornisas, grietas ni aludes.

## Primer encargo
Comprobar el acceso a los datos y construir la fase 1, publicada en GitHub Pages para probarla en el iPhone.
