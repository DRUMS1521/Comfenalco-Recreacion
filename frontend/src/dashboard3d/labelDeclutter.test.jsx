import { describe, expect, it } from 'vitest'
import {
  hayTraslapeEtiquetas,
  resolverColisionesEtiquetas,
  textoEtiqueta,
} from './labelDeclutter'

describe('declutter de etiquetas 3D', () => {
  it('usa textos cortos en tótems y oculta el prefijo Tótem', () => {
    expect(textoEtiqueta({ id: 'carpa' })).toBe('Mercadeo Corporativo')
    expect(textoEtiqueta({ id: 'totem-calendario' })).toBe('Calendario')
    expect(textoEtiqueta({ id: 'totem-estadisticas' })).toBe('Estadísticas')
    expect(textoEtiqueta({ id: 'totem-cotizaciones' })).toBe('Cotizaciones')
  })

  it('separa etiquetas que nacen en el mismo punto', () => {
    const entrada = [
      { id: 'sede-1', sede: { empresa: 'Sede Alerta Urgente', alerta_sin_recreador: true }, x: 120, y: 180, visible: true },
      { id: 'sede-2', sede: { empresa: 'Alpina S.A.' }, x: 128, y: 184, visible: true },
      { id: 'sede-3', sede: { empresa: 'Alkosto' }, x: 136, y: 188, visible: true },
      { id: 'cluster', cluster: 7, x: 140, y: 192, visible: true },
      { id: 'totem-calendario', x: 260, y: 90, visible: true },
      { id: 'totem-estadisticas', x: 268, y: 94, visible: true },
      { id: 'totem-cotizaciones', x: 276, y: 98, visible: true },
      { id: 'pin-van', texto: 'Honda', x: 270, y: 110, visible: true },
      { id: 'ruta', x: 274, y: 120, visible: true },
    ]
    const salida = resolverColisionesEtiquetas(entrada, { ancho: 390, alto: 420, esMovil: true })
    expect(salida.length).toBeGreaterThan(5)
    expect(hayTraslapeEtiquetas(salida)).toBe(false)
  })
})
