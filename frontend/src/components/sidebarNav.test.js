import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSidebarGroups,
  findGroupIdForTab,
  resolveSidebarAccess,
  visibleNavKeys,
} from './sidebarNav.js'

function keysFor(flags, badgeCount = 0) {
  return visibleNavKeys(buildSidebarGroups(flags, badgeCount))
}

function groupIds(flags) {
  return buildSidebarGroups(flags).map((grupo) => grupo.id)
}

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
  })

  it('promotor conserva mi gestión, calendario, cotizaciones y estadísticas', () => {
    const flags = { isPromotor: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'inicio',
      'calendario',
      'cotizaciones',
      'estadisticas',
      'mcp-guia',
    ])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, false)
  })

  it('gestor conserva validación, calendario, cotizaciones y estadísticas de equipo', () => {
    const flags = { isGestor: true }
    assert.deepEqual(keysFor(flags), [
      'home',
      'validacion',
      'calendario',
      'cotizaciones',
      'estadisticas',
      'mcp-guia',
    ])
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, false)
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
    assert.equal(resolveSidebarAccess(flags).puedeNuevaSolicitud, false)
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
