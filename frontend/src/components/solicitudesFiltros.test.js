import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  PANEL_FILTROS_ABIERTO_INICIAL,
  contarFiltrosActivos,
  etiquetaBotonFiltros,
  filtrosSolicitudesLimpios,
  hayFiltrosActivos,
  panelFiltrosInicial,
  togglePanelFiltros,
} from './solicitudesFiltros.js'

describe('panel de filtros de Solicitudes', () => {
  it('inicia colapsado por defecto', () => {
    assert.equal(PANEL_FILTROS_ABIERTO_INICIAL, false)
    assert.equal(panelFiltrosInicial(), false)
  })

  it('se abre y se cierra al hacer clic en el botón', () => {
    let abierto = panelFiltrosInicial()
    assert.equal(abierto, false)

    abierto = togglePanelFiltros(abierto)
    assert.equal(abierto, true)

    abierto = togglePanelFiltros(abierto)
    assert.equal(abierto, false)
  })

  it('no cuenta filtros cuando todo está en el estado base', () => {
    assert.equal(contarFiltrosActivos({}), 0)
    assert.equal(contarFiltrosActivos(filtrosSolicitudesLimpios()), 0)
    assert.equal(hayFiltrosActivos(filtrosSolicitudesLimpios()), false)
    assert.equal(etiquetaBotonFiltros(0), 'Filtros y búsqueda')
  })

  it('muestra el contador de filtros activos', () => {
    const activos = contarFiltrosActivos({
      search: 'Ibagué',
      incluirAdmin: true,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-31',
      filtroEstado: 'programado',
      sortDir: 'desc',
      tipoSolicitud: 'todas',
    })
    assert.equal(activos, 6)
    assert.equal(hayFiltrosActivos({ search: 'caja' }), true)
    assert.equal(etiquetaBotonFiltros(activos), 'Filtros y búsqueda (6)')
    assert.equal(etiquetaBotonFiltros(2), 'Filtros y búsqueda (2)')
  })

  it('cuenta estado Todas y la cola distinta de Solicitudes', () => {
    assert.equal(contarFiltrosActivos({ filtroEstado: null }), 1)
    assert.equal(contarFiltrosActivos({ filtroEstado: 'todas' }), 1)
    assert.equal(contarFiltrosActivos({ tipoSolicitud: 'por_programar' }), 1)
    assert.equal(contarFiltrosActivos({ search: '   ' }), 0)
  })

  it('limpia correctamente y vuelve al estado base', () => {
    const sucios = {
      search: 'Honda',
      incluirAdmin: true,
      fechaDesde: '2026-01-01',
      fechaHasta: '2026-01-31',
      filtroEstado: 'finalizado',
      sortDir: 'desc',
      tipoSolicitud: 'por_reprogramar',
    }
    assert.ok(contarFiltrosActivos(sucios) >= 1)

    const limpios = filtrosSolicitudesLimpios()
    assert.deepEqual(limpios, {
      search: '',
      incluirAdmin: false,
      fechaDesde: '',
      fechaHasta: '',
      filtroEstado: 'pendiente',
      sortDir: 'asc',
      tipoSolicitud: 'todas',
    })
    assert.equal(contarFiltrosActivos(limpios), 0)
    assert.equal(hayFiltrosActivos(limpios), false)
    assert.equal(etiquetaBotonFiltros(contarFiltrosActivos(limpios)), 'Filtros y búsqueda')
  })
})
