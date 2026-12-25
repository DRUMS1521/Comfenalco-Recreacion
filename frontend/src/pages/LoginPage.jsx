import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { destinoTrasLogin } from '../navigation/vistaUrl'
import { notify } from '../utils/notify'
import { getErrorMessage } from '../utils/apiError'
import useAuth from '../hooks/useAuth'
import { loginRequest } from '../services/auth'
import FieldMessage from '../components/ui/FieldMessage'
import AlertBanner from '../components/ui/AlertBanner'
import InteractiveGrid from '../components/ui/InteractiveGrid'
import ThemeToggler from '../components/ui/ThemeToggler'
import ComfenalcoLoader from '../components/ui/ComfenalcoLoader'
import logo from '../assets/logo-comfenalco.svg'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [errors, setErrors] = useState({})
  const { login } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const handleSubmit = async (e) => {
    e.preventDefault()
    const next = {}
    if (!username.trim()) next.username = 'Escribe tu usuario'
    if (!password.trim()) next.password = 'Escribe tu contraseña'
    if (Object.keys(next).length) {
      setErrors(next)
      notify.error('Completa usuario y contraseña para ingresar')
      return
    }
    setErrors({})
    setLoading(true)
    try {
      const { data } = await loginRequest(username.trim(), password.trim())
      login(data)
      notify.success(`Bienvenido, ${data.full_name || data.username}`)
      navigate(destinoTrasLogin(searchParams.get('next')))
    } catch (err) {
      notify.apiError(err, 'No se pudo iniciar sesión')
      setErrors({ form: getErrorMessage(err, 'Usuario o contraseña incorrectos') })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-shell">
      <InteractiveGrid />

      <div className="absolute top-4 right-4 z-20">
        <ThemeToggler />
      </div>

      <div className="relative z-10 min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <div className="login-card flex flex-col items-center">
          <div className="login-logo">
            <img src={logo} alt="Comfenalco Tolima" />
          </div>
          <p className="mt-4 text-[11px] sm:text-xs font-bold tracking-[0.22em] uppercase text-[#1A6B3A] dark:text-[#34D399]">
            Comfenalco Tolima
          </p>
          <h1 className="mt-1.5 text-[1.7rem] sm:text-[2rem] font-extrabold tracking-tight text-[var(--cf-text)]">
            Gestión de Recreación
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cf-muted)] text-center">
            Ingresa para gestionar Recreación y Turismo
          </p>

          {errors.form && (
            <div className="w-full mt-5">
              <AlertBanner tone="error" title="No se pudo iniciar sesión">
                {errors.form}
              </AlertBanner>
            </div>
          )}

          <form onSubmit={handleSubmit} className="w-full mt-7 space-y-4" noValidate>
            <div>
              <label htmlFor="login-usuario" className="sr-only">Usuario</label>
              <input
                id="login-usuario"
                type="text"
                value={username}
                placeholder="Usuario"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                onChange={(e) => {
                  setUsername(e.target.value)
                  if (errors.username) setErrors((p) => ({ ...p, username: '' }))
                }}
                className={`login-input ${errors.username ? 'border-red-500' : ''}`}
              />
              <FieldMessage error={errors.username} />
            </div>

            <div>
              <label htmlFor="login-password" className="sr-only">Contraseña</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  placeholder="Contraseña"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (errors.password) setErrors((p) => ({ ...p, password: '' }))
                  }}
                  className={`login-input pr-12 ${errors.password ? 'border-red-500' : ''}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label="Mostrar u ocultar contraseña"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--cf-muted)]
                    hover:text-[var(--cf-text)] transition-colors inline-flex items-center justify-center
                    min-w-[40px] min-h-[40px] rounded-md"
                >
                  {showPass ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
              <FieldMessage error={errors.password} />
            </div>

            <button type="submit" disabled={loading} className="login-submit mt-1">
              {loading ? (
                <>
                  <ComfenalcoLoader size="sm" tone="onPrimary" />
                  Ingresando...
                </>
              ) : (
                <>
                  Ingresar
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </>
              )}
            </button>
          </form>
        </div>

        <p className="mt-6 text-xs tracking-[0.18em] uppercase font-mono text-[var(--cf-muted)]">
          V2.0 — 2026
        </p>
        <p className="mt-2 text-xs text-[var(--cf-muted)]">
          Sistema Interno · Recreación y Turismo
        </p>
      </div>
    </div>
  )
}
