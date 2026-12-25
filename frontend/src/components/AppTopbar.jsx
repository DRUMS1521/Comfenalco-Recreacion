import useAuth from '../hooks/useAuth'
import { etiquetaCargoUsuario } from '../utils/userDirectory'
import ThemeToggler from './ui/ThemeToggler'
import NotificationBell from './NotificationBell'
import logo from '../assets/logo-comfenalco.svg'

export default function AppTopbar() {
  const { user } = useAuth()
  const nombre = user?.full_name || user?.username || ''
  const cargo = etiquetaCargoUsuario(user)

  return (
    <div className="app-topbar">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <img
          src={logo}
          alt="Comfenalco Tolima"
          className="h-8 w-8 shrink-0 rounded bg-white p-0.5 object-contain"
        />
        <div className="min-w-0">
          <p
            className="truncate text-sm font-semibold leading-tight text-[var(--cf-text)]"
            data-testid="topbar-user-name"
            title={nombre}
          >
            {nombre}
          </p>
          <p
            className="truncate text-xs leading-tight text-[var(--cf-muted)]"
            data-testid="topbar-user-cargo"
            title={cargo}
          >
            {cargo}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <NotificationBell variant="desktop" />
        <ThemeToggler />
      </div>
    </div>
  )
}
