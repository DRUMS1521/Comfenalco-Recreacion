import { useLocation } from 'react-router-dom'

export default function Footer() {
  const { pathname } = useLocation()
  if (pathname === '/login') return null

  const publico = pathname === '/'

  return (
    <footer
      className={`bg-ink-900 text-ink-300 border-t border-ink-700 mt-12 ${
        publico ? '' : 'lg:pl-[72px]'
      }`}
      data-testid="app-footer"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {publico ? (
          <div className="text-center space-y-2">
            <h3 className="text-white font-semibold uppercase tracking-wide text-sm">
              Plataforma Comfenalco Tolima
            </h3>
            <p className="text-sm text-ink-400">
              Comfenalco Tolima · Unidad de Recreación y Turismo
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div>
              <h3 className="text-white font-semibold mb-4 uppercase tracking-wide text-sm">Plataforma Comfenalco Tolima</h3>
              <p className="text-sm text-ink-400">
                Gestión de servicios de recreación y bienestar para nuestros afiliados.
              </p>
            </div>
            <div>
              <h3 className="text-white font-semibold mb-4 uppercase tracking-wide text-sm">Unidad de Recreación y Turismo</h3>
              <p className="text-sm text-ink-400">
                Comfenalco Tolima · Unidad de Recreación y Turismo
              </p>
            </div>
          </div>
        )}

        <div className="border-t border-ink-700 my-6"></div>

        <div className="text-center text-sm text-ink-500">
          <p>© {new Date().getFullYear()} Comfenalco Tolima - Servicios de Recreación. Todos los derechos reservados.</p>
        </div>
      </div>
    </footer>
  )
}
