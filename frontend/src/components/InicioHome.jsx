import { useEffect, useState } from 'react'
import useAuth from '../hooks/useAuth'
import { puedeVerMapa2d } from '../utils/roles'
import HomeDashboard from './HomeDashboard'
import MapaOperativo2D from './MapaOperativo2D'
import './mapaOperativo2d.css'

const STORAGE_KEY = 'comfenalco.inicio.vista'
const CONSULTA_ESCRITORIO = '(min-width: 768px)'

function leerPreferencia() {
  try {
    const valor = window.localStorage.getItem(STORAGE_KEY)
    if (valor === 'clasica' || valor === 'mapa2d') return valor
  } catch {
    /* ignore */
  }
  return 'clasica'
}

function leerEsEscritorio() {
  if (typeof window === 'undefined' || !window.matchMedia) return true
  return window.matchMedia(CONSULTA_ESCRITORIO).matches
}

function useEsEscritorio() {
  const [esEscritorio, setEsEscritorio] = useState(leerEsEscritorio)

  useEffect(() => {
    const mq = window.matchMedia?.(CONSULTA_ESCRITORIO)
    if (!mq) return undefined
    const sync = () => setEsEscritorio(Boolean(mq.matches))
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  return esEscritorio
}

export default function InicioHome({ onNavigate }) {
  const { user } = useAuth()
  const puedeMapa = puedeVerMapa2d(user)
  const esEscritorio = useEsEscritorio()
  const puedeUsarMapa = puedeMapa && esEscritorio
  const [vista, setVista] = useState(() => (puedeUsarMapa ? leerPreferencia() : 'clasica'))

  useEffect(() => {
    if (!puedeUsarMapa) {
      setVista('clasica')
      return
    }
    setVista(leerPreferencia())
  }, [puedeUsarMapa])

  const cambiarVista = (siguiente) => {
    setVista(siguiente)
    try {
      window.localStorage.setItem(STORAGE_KEY, siguiente)
    } catch {
      /* ignore */
    }
  }

  if (!puedeMapa || !esEscritorio) {
    return <HomeDashboard onNavigate={onNavigate} />
  }

  const switchVista = (
    <div className="mapa2d-seg" data-testid="inicio-switch-vista">
      <button
        type="button"
        className={vista === 'clasica' ? 'on' : ''}
        onClick={() => cambiarVista('clasica')}
      >
        Vista Clásica
      </button>
      <button
        type="button"
        className={vista === 'mapa2d' ? 'on' : ''}
        onClick={() => cambiarVista('mapa2d')}
      >
        Mapa 2D
      </button>
    </div>
  )

  if (vista === 'clasica') {
    return (
      <div data-testid="inicio-vista-clasica">
        <div className="flex justify-end px-3 sm:px-6 pt-3">{switchVista}</div>
        <HomeDashboard onNavigate={onNavigate} />
      </div>
    )
  }

  return <MapaOperativo2D onNavigate={onNavigate} switchVista={switchVista} />
}
