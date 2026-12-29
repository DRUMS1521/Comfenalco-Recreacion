import { useCallback, useEffect, useState } from 'react'
import useAuth from '../hooks/useAuth'
import HomeDashboard from './HomeDashboard'
import Dashboard3DView from './Dashboard3DView'
import { detectarWebGL } from '../dashboard3d/webgl'
import {
  guardarVistaDashboard,
  leerVistaDashboard,
  puedeVerDashboard3d,
} from '../dashboard3d/vistaPreferencia'

export default function InicioAdmin({ onNavigate }) {
  const { user } = useAuth()
  const permitido = puedeVerDashboard3d(user)
  const [vista, setVista] = useState('clasica')
  const [avisoFallback, setAvisoFallback] = useState(null)
  const [webglDisponible, setWebglDisponible] = useState(() => detectarWebGL())

  useEffect(() => {
    if (!permitido) {
      setVista('clasica')
      return
    }
    setVista(leerVistaDashboard(user))
    setWebglDisponible(detectarWebGL())
  }, [permitido, user])

  const cambiarVista = useCallback((siguiente) => {
    const valor = guardarVistaDashboard(user, siguiente)
    setVista(valor)
    if (valor === '3d') {
      setAvisoFallback(null)
      setWebglDisponible(detectarWebGL())
    }
  }, [user])

  const fallbackClasica = useCallback((motivo) => {
    setAvisoFallback(motivo || 'webgl')
    setWebglDisponible(false)
    setVista('clasica')
  }, [])

  if (!permitido) {
    return <HomeDashboard onNavigate={onNavigate} />
  }

  const mostrar3d = vista === '3d' && webglDisponible

  return (
    <div data-testid="inicio-admin">
      <div className="flex items-center justify-end gap-2 bg-[#F4F6FA] px-3 pt-2 sm:px-5 sm:pt-3">
        <div className="inline-flex rounded-full border border-[#D1D5DB] bg-white p-0.5" data-testid="switch-vista-dashboard">
          <button
            type="button"
            onClick={() => cambiarVista('3d')}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              mostrar3d ? 'bg-[#1A6B3A] text-white' : 'text-[#334155]'
            }`}
          >
            Vista 3D
          </button>
          <button
            type="button"
            onClick={() => cambiarVista('clasica')}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              !mostrar3d ? 'bg-[#1A6B3A] text-white' : 'text-[#334155]'
            }`}
          >
            Vista Clásica
          </button>
        </div>
      </div>
      {avisoFallback && (
        <p className="px-4 pt-2 text-xs font-semibold text-[#B45309]" data-testid="aviso-fallback-webgl">
          WebGL no está disponible en este equipo. Se abrió la Vista Clásica.
        </p>
      )}
      {mostrar3d ? (
        <Dashboard3DView
          user={user}
          onNavigate={onNavigate}
          onFallbackClasica={fallbackClasica}
        />
      ) : (
        <HomeDashboard onNavigate={onNavigate} />
      )}
    </div>
  )
}
