import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  SIDEBAR_GROUP_META,
  buildSidebarGroups,
  findGroupIdForTab,
  resolveSidebarAccess,
  submenuDeItem,
  visibleNavKeys,
} from './sidebarNav.js'

function keysFor(flags, badgeCount = 0) {
  return visibleNavKeys(buildSidebarGroups(flags, badgeCount))
}

function groupIds(flags) {
  return buildSidebarGroups(flags).map((grupo) => grupo.id)
}

describe('acentos de grupo del sidebar', () => {
  it('asigna un color propio a cada sección y reserva el verde para operación', () => {
    assert.equal(SIDEBAR_GROUP_META.operacion.accent, 'emerald')
    assert.equal(SIDEBAR_GROUP_META.comercial.accent, 'amber')
    assert.equal(SIDEBAR_GROUP_META.control.accent, 'blue')
    assert.equal(SIDEBAR_GROUP_META.sistema.accent, 'violet')
    const accents = Object.values(SIDEBAR_GROUP_META).map((grupo) => grupo.accent)
    assert.equal(new Set(accents).size, accents.length)
  })
})

describe('permisos del sidebar por rol', () => {
  it('super admin ve operación, control, sistema, viáticos y el CTA de nueva solicitud', () => {
    const flags = { isAdmin: true, isSuperAdmin: true }
    assert.deepEqual(keysFor(flags, 817), [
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
    ])
    assert.deepEqual(groupIds(flags), ['operacion', 'comercial', 'control', 'sistema'])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, true)
    const calendario = buildSidebarGroups(flags, 817)
      .flatMap((g) => g.items)
      .find((item) => item.key === 'calendario')
    assert.equal(calendario.badge, 817)
    assertHistorialComoSubmenu(flags)
  })

  it('admin de recreación no ve usuarios, MCP admin ni viáticos', () => {
    const flags = { isAdmin: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'lista',
      'historial',
      'calendario',
      'empresas',
      'cotizaciones',
      'estadisticas',
      'horas-extra',
      'mcp-guia',
    ])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, true)
    assert.ok(!keysFor(flags).includes('usuarios'))
    assert.ok(!keysFor(flags).includes('mcp-admin'))
    assert.ok(!keysFor(flags).includes('viaticos'))
    assertHistorialComoSubmenu(flags)
  })

  it('recreador ve asignaciones, horas extras propias y no crea solicitudes', () => {
    const flags = { isRecreador: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'lista',
      'calendario',
      'estadisticas',
      'horas-extra',
      'mcp-guia',
    ])
    const lista = buildSidebarGroups(flags)[0].items[1]
    assert.equal(lista.label, 'Mis Asignaciones')
    const horas = buildSidebarGroups(flags)
      .flatMap((g) => g.items)
      .find((item) => item.key === 'horas-extra')
    assert.equal(horas.label, 'Mis Horas Extras')
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, false)
    assert.ok(!keysFor(flags).includes('empresas'))
    assert.ok(!keysFor(flags).includes('cotizaciones'))
    assert.ok(!keysFor(flags).includes('historial'))
    assert.deepEqual(submenuDeItem(buildSidebarGroups(flags), 'lista'), [])
  })

  it('solicitante de área ve Solicitudes y Calendario, y Cotizaciones solo si es Cotizaciones Recreación', () => {
    const deportes = { isSolicitanteArea: true }
    assert.deepEqual(keysFor(deportes), ['home', 'lista', 'calendario', 'mcp-guia'])
    const solicitudes = buildSidebarGroups(deportes).flatMap((g) => g.items).find((e) => e.key === 'lista')
    assert.equal(solicitudes.label, 'Solicitudes')
    assert.ok(!keysFor(deportes).includes('cotizaciones'))
    const cotiza = { isSolicitanteArea: true, isCotizacionesRecreacion: true }
    assert.ok(keysFor(cotiza).includes('cotizaciones'))
    assert.ok(keysFor(cotiza).includes('lista'))
    assert.equal(resolveSidebarAccess(cotiza).puedeCotizar, true)
  })

  it('promotor ve Solicitudes, calendario, cotizaciones y estadísticas', () => {
    const flags = { isPromotor: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'inicio',
      'calendario',
      'cotizaciones',
      'estadisticas',
      'mcp-guia',
    ])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, true)
    const items = buildSidebarGroups(flags).flatMap((grupo) => grupo.items)
    const solicitudes = items.find((entrada) => entrada.key === 'inicio')
    const calendario = items.find((entrada) => entrada.key === 'calendario')
    assert.equal(solicitudes.label, 'Solicitudes')
    assert.equal(calendario.label, 'Calendario')
    assert.ok(!items.some((entrada) => /mi gesti[oó]n/i.test(entrada.label)))
  })

  it('gestor conserva solicitudes, calendario, empresas, cotizaciones y estadísticas de equipo', () => {
    const flags = { isGestor: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'validacion',
      'calendario',
      'empresas',
      'cotizaciones',
      'estadisticas',
      'mcp-guia',
    ])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, true)
    const solicitudes = buildSidebarGroups(flags)
      .flatMap((grupo) => grupo.items)
      .find((entrada) => entrada.key === 'validacion')
    assert.equal(solicitudes.label, 'Solicitudes')
    const comercial = buildSidebarGroups(flags).find((grupo) => grupo.id === 'comercial')
    assert.deepEqual(comercial.items.map((entrada) => entrada.key), ['empresas', 'cotizaciones'])
  })

  it('jefe de mercadeo ve calendario, empresas y estadísticas; sin grupo vacío extra', () => {
    const flags = { isJefeMercadeo: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'calendario',
      'empresas',
      'cotizaciones',
      'resumen',
      'mcp-guia',
    ])
    assert.deepEqual(groupIds(flags), ['operacion', 'comercial', 'control', 'sistema'])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, true)
  })

  it('cotizador exclusivo ve Inicio, cotizaciones y conectar IA; omite CONTROL Y EQUIPO', () => {
    const flags = { isCotizador: true }
    assert.deepEqual(keysFor(flags), ['home', 'cotizaciones', 'mcp-guia'])
    assert.deepEqual(groupIds(flags), ['operacion', 'sistema'])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, false)
    assert.equal(resolveSidebarAccess(flags).soloCotizaciones, true)
  })

  it('ubica cada pestaña en el grupo que le corresponde', () => {
    const groups = buildSidebarGroups({ isAdmin: true, isSuperAdmin: true })
    assert.equal(findGroupIdForTab(groups, 'home'), 'operacion')
    assert.equal(findGroupIdForTab(groups, 'lista'), 'operacion')
    assert.equal(findGroupIdForTab(groups, 'historial'), 'operacion')
    assert.equal(findGroupIdForTab(groups, 'cotizaciones'), 'comercial')
    assert.equal(findGroupIdForTab(groups, 'viaticos'), 'control')
    assert.equal(findGroupIdForTab(groups, 'mcp-admin'), 'sistema')
  })
})

function assertHistorialComoSubmenu(flags) {
  const groups = buildSidebarGroups(flags)
  const operacion = groups.find((grupo) => grupo.id === 'operacion')
  assert.equal(operacion.items.length, 4)
  assert.deepEqual(operacion.items.map((entrada) => entrada.key), [
    'home',
    'lista',
    'calendario',
    'empresas',
  ])
  assert.ok(!operacion.items.some((entrada) => entrada.key === 'historial'))
  const solicitudes = operacion.items.find((entrada) => entrada.key === 'lista')
  assert.equal(solicitudes.label, 'Solicitudes')
  assert.deepEqual(submenuDeItem(groups, 'lista').map((hijo) => hijo.key), ['historial'])
  assert.equal(submenuDeItem(groups, 'lista')[0].label, 'Historial')
}

describe('Historial como submenú de Solicitudes', () => {
  it('super admin, jefe y secretaria de recreación ven Historial bajo Solicitudes', () => {
    assertHistorialComoSubmenu({ isAdmin: true, isSuperAdmin: true })
    assertHistorialComoSubmenu({ isAdmin: true })
  })

  it('los demás roles ven Solicitudes sin submenú ni Historial', () => {
    for (const flags of [
      { isRecreador: true },
      { isPromotor: true },
      { isGestor: true },
      { isJefeMercadeo: true },
      { isCotizador: true },
      { isSolicitanteArea: true },
    ]) {
      const groups = buildSidebarGroups(flags)
      assert.ok(!visibleNavKeys(groups).includes('historial'))
      assert.deepEqual(submenuDeItem(groups, 'lista'), [])
      const lista = groups.flatMap((grupo) => grupo.items).find((entrada) => entrada.key === 'lista')
      if (lista) assert.equal(lista.children, undefined)
    }
  })
})
