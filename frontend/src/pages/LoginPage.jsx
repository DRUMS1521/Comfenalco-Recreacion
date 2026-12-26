import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { destinoTrasLogin } from '../navigation/vistaUrl'
import { notify } from '../utils/notify'
import { getErrorMessage } from '../utils/apiError'
import useAuth from '../hooks/useAuth'
import { loginRequest } from '../services/auth'
import FieldMessage from '../components/ui/FieldMessage'
import AlertBanner from '../components/ui/AlertBanner'
import ThemeToggler from '../components/ui/ThemeToggler'
import ComfenalcoLoader from '../components/ui/ComfenalcoLoader'
import LoginAtmosphere from '../components/login/LoginAtmosphere'
import logo from '../assets/logo-comfenalco.svg'

const PILLS = ['RECREACIÓN', 'TURISMO', 'GESTIÓN']

function useEsEscritorio() {
  const [escritorio, setEscritorio] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches
  ))

  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 1024px)')
    if (!mq) return undefined
    const onChange = () => setEscritorio(mq.matches)
    onChange()
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return escritorio
}

function MarcaInstitucional({ compact = false }) {
  return (
    <div className={`login-brand-copy ${compact ? 'login-brand-copy--compact' : ''}`}>
      <div className="login-brand-logo-card">
        <img src={logo} alt="Comfenalco Tolima" />
      </div>
      <h1 className="login-brand-title">Comfenalco</h1>
      <p className="login-brand-kicker">TOLIMA</p>
      {!compact && (
        <>
          <div className="login-brand-dots" aria-hidden="true">
            <span /><span /><span />
          </div>
          <p className="login-brand-desc">
            Plataforma integral de gestión para actividades recreativas, turismo y bienestar empresarial.
          </p>
        </>
      )}
      <div className="login-brand-pills">
        {PILLS.map((pill) => (
          <span key={pill} className="login-brand-pill">{pill}</span>
        ))}
      </div>
    </div>
  )
}

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [errors, setErrors] = useState({})
  const { login } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const escritorio = useEsEscritorio()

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
      {!escritorio && (
        <header className="login-mobile-brand">
          <LoginAtmosphere compact />
          <div className="login-mobile-theme">
            <ThemeToggler />
          </div>
          <MarcaInstitucional compact />
        </header>
      )}

      <div className="login-split">
        {escritorio && (
          <aside className="login-brand-panel">
            <LoginAtmosphere />
            <div className="login-brand-content">
              <MarcaInstitucional />
            </div>
            <p className="login-brand-version">V2.0 — 2026</p>
          </aside>
        )}

        <section className="login-form-panel">
          {escritorio && (
            <div className="login-form-theme">
              <ThemeToggler />
            </div>
          )}

          <div className="login-form-block">
            <div className="login-form-kicker">
              <span className="login-form-kicker-line" aria-hidden="true" />
              <span>ACCESO SEGURO</span>
            </div>
            <h2 className="login-form-title">
              Bienvenido<span className="login-form-title-dot">.</span>
            </h2>
            <p className="login-form-subtitle">Ingresa tus credenciales para continuar</p>

            {errors.form && (
              <div className="login-form-alert">
                <AlertBanner tone="error" title="No se pudo iniciar sesión">
                  {errors.form}
                </AlertBanner>
              </div>
            )}

            <form onSubmit={handleSubmit} className="login-form" noValidate>
              <div>
                <label htmlFor="login-usuario" className="login-field-label">Usuario</label>
                <div className="login-field">
                  <span className="login-field-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </span>
                  <input
                    id="login-usuario"
                    type="text"
                    value={username}
                    placeholder="tu.usuario"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    onChange={(e) => {
                      setUsername(e.target.value)
                      if (errors.username) setErrors((p) => ({ ...p, username: '' }))
                    }}
                    className={`login-input login-input--icon ${errors.username ? 'border-red-500' : ''}`}
                  />
                </div>
                <FieldMessage error={errors.username} />
              </div>

              <div>
                <label htmlFor="login-password" className="login-field-label">Contraseña</label>
                <div className="login-field">
                  <span className="login-field-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </span>
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (errors.password) setErrors((p) => ({ ...p, password: '' }))
                    }}
                    className={`login-input login-input--icon login-input--toggle ${errors.password ? 'border-red-500' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="login-pass-toggle"
                  >
                    {showPass ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
                <FieldMessage error={errors.password} />
              </div>

              <button type="submit" disabled={loading} className="login-submit">
                {loading ? (
                  <>
                    <ComfenalcoLoader size="sm" tone="onPrimary" />
                    Ingresando...
                  </>
                ) : (
                  <>
                    Ingresar
                    <span aria-hidden="true">→</span>
                  </>
                )}
              </button>
            </form>

            <div className="login-form-footer">
              <p>© 2026 Comfenalco Tolima</p>
              <p className="login-form-status">
                <span className="login-form-status-dot" aria-hidden="true" />
                Sistema en línea
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
