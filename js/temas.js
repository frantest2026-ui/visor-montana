// Esquemas de color del dibujo y de los instrumentos. Los de la interfaz están en css/estilo.css.
export const TEMAS = {
  dia: {
    nombre: 'Día', modo: 0, relieve: 0, trazo: 1, curva1: [1, 0.82, 0.25], curva2: [1, 0.95, 0.75],
    cielo: '#ff5a7a', cresta: 'rgba(255,255,255,.85)', curva: '#ffd84d', texto: '#ffffff', detalle: '#dfe7ee',
    paso: '#9ff0c0', agua: '#8fd3ff', track: '#c04dff', tapado: '#e2b3ff', hecho: '#b9b3c4',
    acento: '#ffd23f', norte: '#ff7d8f', cota: '#5fe3a1', nucleo: '#ff7a4d', eje: 'rgba(255,255,255,.9)',
  },
  // La cámara apenas muestra nada: el relieve se rellena y los trazos son más gruesos.
  niebla: {
    nombre: 'Niebla', modo: 1, relieve: 0.72, trazo: 1.4, curva1: [1, 0.72, 0.1], curva2: [1, 0.86, 0.5],
    cielo: '#ff9d1a', cresta: '#ffffff', curva: '#ffc933', texto: '#ffffff', detalle: '#ffffff',
    paso: '#8dffc4', agua: '#7fe0ff', track: '#ff5cf4', tapado: '#ffb3fa', hecho: '#d5d0da',
    acento: '#ffb300', norte: '#ff8a70', cota: '#5dffae', nucleo: '#ff6a3d', eje: '#ffffff',
  },
  // Solo rojos y poco brillo, para no perder la adaptación de los ojos a la oscuridad.
  noche: {
    nombre: 'Noche', modo: 2, relieve: 0.6, trazo: 1, curva1: [0.55, 0.13, 0.08], curva2: [0.42, 0.09, 0.06],
    cielo: '#ff4632', cresta: 'rgba(200,52,38,.85)', curva: '#b8402c', texto: '#ff6a55', detalle: '#cf4a38',
    paso: '#e8593c', agua: '#b83c4c', track: '#ff9078', tapado: '#d0604e', hecho: '#7a2a20',
    acento: '#ff5a40', norte: '#ff9c86', cota: '#ff8450', nucleo: '#ff9078', eje: 'rgba(214,64,48,.9)',
  },
};
/** Colores en uso; los módulos de dibujo leen siempre de aquí. */
export const pal = { ...TEMAS.dia };
export const ponPaleta = t => Object.assign(pal, TEMAS[t] || TEMAS.dia);
