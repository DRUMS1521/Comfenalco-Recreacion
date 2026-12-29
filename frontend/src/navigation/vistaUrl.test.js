import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  busquedaDesdeEstado,
  crearHistorial,
  destinoTrasLogin,
  mezclarEstado,
  resolverEstadoUrl,
  urlPanel,
  vistasPermitidas,
} from './vistaUrl.js'

const SUPER_ADMIN = { is_admin: true, is_super_admin: true }
const ADMIN = { is_admin: true }
const RECREADOR = { is_recreador: true }
const PROMOTOR = { is_promotor: true, cargo: 'Promotor Comercial' }
const GESTOR = { is_gestor: true, cargo: 'Gestor Comercial' }
const JEFE = { is_jefe_mercadeo: true, cargo: 'Jefe de Mercadeo' }
const COTIZADOR = { is_cotizador: true }
const DEPORTES = { cargo: 'Coordinador de Deportes', is_solicitante_area: true }
const COTIZA_REC = { cargo: 'Cotizaciones Recreación', is_solicitante_area: true }

const VENTANAS_SUPER_ADMIN = [
  'home',
  'lista',
  'historial',
  'calendario',
  'empresas',
  'cotizaciones',
  'estadisticas',
  'horas-extra',
  'viaticos',
  'usuarios',
  'mcp-admin',
  'mcp-guia',
]

describe('restauración de ventanas desde la URL', () => {
  it('restaura cada ventana principal del super admin al montar', () => {
    for (const vista of VENTANAS_SUPER_ADMIN) {
      const search = vista === 'home' ? '' : `vista=${vista}`
      const estado = resolverEstadoUrl(SUPER_ADMIN, search)
      assert.equal(estado.vista, vista)
      assert.equal(estado.redirigido, false)
      assert.equal(urlPanel(estado), vista === 'home' ? '/dashboard' : `/dashboard?vista=${vista}`)
    }
  })

  it('cubre las ventanas de recreador, promotor, gestor, jefe y cotizador', () => {
    const casos = [
      [RECREADOR, ['home', 'lista', 'calendario', 'estadisticas', 'horas-extra', 'mcp-guia']],
      [PROMOTOR, ['home', 'inicio', 'calendario', 'cotizaciones', 'estadisticas', 'mcp-guia']],
      [GESTOR, ['home', 'validacion', 'calendario', 'empresas', 'cotizaciones', 'estadisticas', 'mcp-guia']],
      [JEFE, ['home', 'calendario', 'empresas', 'cotizaciones', 'resumen', 'mcp-guia']],
      [COTIZADOR, ['home', 'cotizaciones', 'mcp-guia']],
      [DEPORTES, ['home', 'lista', 'calendario', 'mcp-guia']],
      [COTIZA_REC, ['home', 'lista', 'calendario', 'cotizaciones', 'mcp-guia']],
      [ADMIN, ['home', 'lista', 'historial', 'calendario', 'empresas', 'cotizaciones', 'estadisticas', 'horas-extra', 'mcp-guia']],
    ]
    for (const [user, vistas] of casos) {
      assert.deepEqual(vistasPermitidas(user), vistas)
      for (const vista of vistas) {
        const estado = resolverEstadoUrl(user, vista === 'home' ? '' : `?vista=${vista}`)
        assert.equal(estado.vista, vista)
        assert.equal(estado.redirigido, false)
      }
    }
  })
})

describe('restauración de sub-vistas', () => {
  it('restaura Calendario en Día, Semana y Mes con la fecha elegida', () => {
    for (const modo of ['dia', 'semana', 'mes']) {
      const estado = resolverEstadoUrl(ADMIN, `vista=calendario&modo=${modo}&fecha=2026-12-21`)
      assert.equal(estado.vista, 'calendario')
      assert.equal(estado.modo, modo)
      assert.equal(estado.fecha, '2026-12-21')
      const qs = busquedaDesdeEstado(estado)
      if (modo === 'dia') assert.equal(qs, 'vista=calendario&fecha=2026-12-21')
      else assert.equal(qs, `vista=calendario&modo=${modo}&fecha=2026-12-21`)
    }
  })

  it('restaura pestañas de empresas, cotizaciones, estadísticas, solicitudes y guía MCP', () => {
    const empresas = resolverEstadoUrl(ADMIN, 'vista=empresas&empresa=12&pestana=sucursales')
    assert.equal(empresas.empresa, '12')
    assert.equal(empresas.pestana, 'sucursales')

    const cotizaciones = resolverEstadoUrl(ADMIN, 'vista=cotizaciones&estado=en_vobo&linea=turismo')
    assert.equal(cotizaciones.estado, 'en_vobo')
    assert.equal(cotizaciones.linea, 'turismo')

    const stats = resolverEstadoUrl(ADMIN, 'vista=estadisticas&area=empresarial&periodo=30d')
    assert.equal(stats.area, 'empresarial')
    assert.equal(stats.periodo, '30d')

    const lista = resolverEstadoUrl(ADMIN, 'vista=lista&estado=programado&tipo=por_programar')
    assert.equal(lista.estado, 'programado')
    assert.equal(lista.tipo, 'por_programar')

    const canceladas = resolverEstadoUrl(ADMIN, 'vista=lista&estado=cancelado')
    assert.equal(canceladas.vista, 'lista')
    assert.equal(canceladas.estado, 'cancelado')
    assert.equal(urlPanel(canceladas), '/dashboard?vista=lista&estado=cancelado')
    assert.equal(resolverEstadoUrl(RECREADOR, 'vista=lista&estado=cancelado').estado, 'cancelado')
    assert.equal(resolverEstadoUrl(DEPORTES, 'vista=lista&estado=cancelado').estado, 'cancelado')
    assert.equal(resolverEstadoUrl(DEPORTES, 'vista=lista&estado=cancelado').vista, 'lista')

    const listaDetalle = resolverEstadoUrl(ADMIN, 'vista=lista&solicitud=1042')
    assert.equal(listaDetalle.vista, 'lista')
    assert.equal(listaDetalle.solicitud, '1042')
    assert.equal(urlPanel(listaDetalle), '/dashboard?vista=lista&solicitud=1042')

    const recreadorLista = resolverEstadoUrl(RECREADOR, 'vista=lista&solicitud=77')
    assert.equal(recreadorLista.solicitud, '77')

    const promotorInicio = resolverEstadoUrl(PROMOTOR, 'vista=inicio&solicitud=88')
    assert.equal(promotorInicio.vista, 'inicio')
    assert.equal(promotorInicio.solicitud, '88')
    assert.equal(urlPanel(promotorInicio), '/dashboard?vista=inicio&solicitud=88')

    const gestorValidacion = resolverEstadoUrl(GESTOR, 'vista=validacion&solicitud=99')
    assert.equal(gestorValidacion.vista, 'validacion')
    assert.equal(gestorValidacion.solicitud, '99')

    const jefeHome = resolverEstadoUrl(JEFE, 'vista=home&solicitud=55')
    assert.equal(jefeHome.vista, 'home')
    assert.equal(jefeHome.solicitud, '55')
    assert.equal(urlPanel(jefeHome), '/dashboard?solicitud=55')

    const guia = resolverEstadoUrl(ADMIN, 'vista=mcp-guia&guia=cursor')
    assert.equal(guia.guia, 'cursor')
  })
})

describe('navegación atrás y adelante', () => {
  it('recorre Inicio → Calendario Semana → Solicitudes y vuelve sin duplicar entradas', () => {
    const historial = crearHistorial('')
    const ir = (parcial, actualSearch) => {
      const actual = resolverEstadoUrl(ADMIN, actualSearch)
      const siguiente = resolverEstadoUrl(ADMIN, busquedaDesdeEstado(mezclarEstado(actual, parcial)))
      return historial.push(busquedaDesdeEstado(siguiente))
    }

    ir({ vista: 'calendario', modo: 'semana' }, historial.actual())
    ir({ vista: 'calendario', modo: 'semana' }, historial.actual())
    ir({ vista: 'lista' }, historial.actual())

    assert.equal(historial.actual(), 'vista=lista')
    assert.equal(historial.length, 3)

    assert.equal(historial.atras(), 'vista=calendario&modo=semana')
    assert.equal(resolverEstadoUrl(ADMIN, historial.actual()).modo, 'semana')

    assert.equal(historial.atras(), '')
    assert.equal(resolverEstadoUrl(ADMIN, historial.actual()).vista, 'home')

    assert.equal(historial.adelante(), 'vista=calendario&modo=semana')
    assert.equal(historial.adelante(), 'vista=lista')
  })
})

describe('fallback seguro por rol', () => {
  it('redirige a Inicio si un recreador abre una URL de super admin', () => {
    for (const vista of ['usuarios', 'mcp-admin', 'viaticos', 'empresas', 'cotizaciones', 'historial']) {
      const estado = resolverEstadoUrl(RECREADOR, `vista=${vista}`)
      assert.equal(estado.vista, 'home')
      assert.equal(estado.redirigido, true)
      assert.equal(busquedaDesdeEstado(estado), '')
    }
  })

  it('un promotor no queda en Solicitudes de recreación ni en MCP admin', () => {
    assert.equal(resolverEstadoUrl(PROMOTOR, 'vista=lista').vista, 'home')
    assert.equal(resolverEstadoUrl(PROMOTOR, 'vista=mcp-admin').redirigido, true)
    assert.equal(resolverEstadoUrl(PROMOTOR, 'vista=inicio').vista, 'inicio')
  })

  it('conserva solicitud= aunque la vista pedida no esté permitida', () => {
    const estado = resolverEstadoUrl(PROMOTOR, 'vista=lista&solicitud=77')
    assert.equal(estado.vista, 'home')
    assert.equal(estado.redirigido, true)
    assert.equal(estado.solicitud, '77')
    assert.equal(urlPanel(estado), '/dashboard?solicitud=77')
  })

  it('historial solo es visible para admin de recreación y persiste filtros y modal', () => {
    assert.equal(resolverEstadoUrl(RECREADOR, 'vista=historial').vista, 'home')
    assert.equal(resolverEstadoUrl(PROMOTOR, 'vista=historial').redirigido, true)
    const estado = resolverEstadoUrl(
      ADMIN,
      'vista=historial&q=Banco&estado=programado&fecha_desde=2026-12-21&fecha_hasta=2026-12-22&solicitud=1042',
    )
    assert.equal(estado.vista, 'historial')
    assert.equal(estado.q, 'Banco')
    assert.equal(estado.estado, 'programado')
    assert.equal(estado.fecha_desde, '2026-12-21')
    assert.equal(estado.fecha_hasta, '2026-12-22')
    assert.equal(estado.solicitud, '1042')
    assert.equal(
      urlPanel(estado),
      '/dashboard?vista=historial&q=Banco&estado=programado&fecha_desde=2026-12-21&fecha_hasta=2026-12-22&solicitud=1042',
    )
  })

  it('tras login solo acepta retornos internos a /dashboard', () => {
    assert.equal(destinoTrasLogin('/dashboard?vista=calendario&modo=semana'), '/dashboard?vista=calendario&modo=semana')
    assert.equal(destinoTrasLogin('/login'), '/dashboard')
    assert.equal(destinoTrasLogin('https://evil.example/dashboard'), '/dashboard')
    assert.equal(destinoTrasLogin('//evil.example'), '/dashboard')
  })
})
