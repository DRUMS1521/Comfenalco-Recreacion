import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export const THEME_KEY = 'comfenalco-theme'

const ThemeContext = createContext({
  theme: 'light',
  isDark: false,
  toggleTheme: () => {},
  setTheme: () => {},
})

function leerTemaGuardado() {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    if (stored === 'dark' || stored === 'light') return stored
  } catch {
    /* almacenamiento bloqueado */
  }
  return null
}

function leerTemaInicial() {
  if (typeof document === 'undefined') return 'light'
  const stored = leerTemaGuardado()
  const theme = stored
    || (document.documentElement.classList.contains('dark') ? 'dark' : 'light')
  aplicarTemaEnDom(theme)
  return theme
}

function aplicarTemaEnDom(theme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const dark = theme === 'dark'
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.style.backgroundColor = dark ? '#0B1120' : '#F8FAFC'
}

function aplicarTema(theme) {
  aplicarTemaEnDom(theme)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* almacenamiento bloqueado */
  }
}

function prefiereMenosMovimiento() {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function radioMaximo(x, y) {
  return Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(leerTemaInicial)

  useEffect(() => {
    aplicarTema(theme)
  }, [theme])

  const setTheme = useCallback((next) => {
    setThemeState(next === 'dark' ? 'dark' : 'light')
  }, [])

  const toggleTheme = useCallback((event) => {
    const next = theme === 'dark' ? 'light' : 'dark'
    const aplicar = () => {
      aplicarTema(next)
      setThemeState(next)
    }

    const reducido = prefiereMenosMovimiento()
    const puedeTransicionar = typeof document.startViewTransition === 'function' && !reducido

    if (!puedeTransicionar) {
      aplicar()
      return
    }

    const origen = event?.currentTarget?.getBoundingClientRect?.()
    const x = origen ? origen.left + origen.width / 2 : (event?.clientX ?? window.innerWidth - 40)
    const y = origen ? origen.top + origen.height / 2 : (event?.clientY ?? 40)
    const radio = radioMaximo(x, y)

    const transicion = document.startViewTransition(aplicar)
    transicion.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${radio}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 720,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    }).catch(() => {})
  }, [theme])

  const value = useMemo(() => ({
    theme,
    isDark: theme === 'dark',
    toggleTheme,
    setTheme,
  }), [theme, toggleTheme, setTheme])

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  )
}

export default function useTheme() {
  return useContext(ThemeContext)
}
