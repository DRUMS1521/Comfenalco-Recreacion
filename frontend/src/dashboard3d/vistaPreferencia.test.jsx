import { describe, expect, it } from 'vitest'
import {
  claveVistaDashboard,
  guardarVistaDashboard,
  leerVistaDashboard,
  puedeVerDashboard3d,
} from './vistaPreferencia'
import { detectarWebGL, acotarPixelRatio } from './webgl'

describe('preferencia de vista del dashboard', () => {
  it('persiste 3d/clasica por usuario y rol', () => {
    const storage = {
      data: {},
      getItem(k) { return this.data[k] ?? null },
      setItem(k, v) { this.data[k] = String(v) },
    }
    const admin = { id: 4, is_admin: true }
    const jefe = { id: 4, is_admin: true, is_super_admin: true }
    expect(claveVistaDashboard(admin)).not.toBe(claveVistaDashboard(jefe))
    expect(leerVistaDashboard(admin, storage)).toBe('3d')
    guardarVistaDashboard(admin, 'clasica', storage)
    expect(leerVistaDashboard(admin, storage)).toBe('clasica')
    expect(leerVistaDashboard(jefe, storage)).toBe('3d')
  })

  it('solo admin y super_admin pueden ver el mundo 3D', () => {
    expect(puedeVerDashboard3d({ is_admin: true })).toBe(true)
    expect(puedeVerDashboard3d({ is_super_admin: true })).toBe(true)
    expect(puedeVerDashboard3d({ is_promotor: true })).toBe(false)
    expect(puedeVerDashboard3d({ is_recreador: true })).toBe(false)
  })

  it('acota devicePixelRatio a 2', () => {
    expect(acotarPixelRatio(3)).toBe(2)
    expect(acotarPixelRatio(1.5)).toBe(1.5)
  })

  it('detectarWebGL no rompe sin canvas real', () => {
    expect(typeof detectarWebGL()).toBe('boolean')
  })
})
