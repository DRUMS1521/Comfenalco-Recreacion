import useTheme from '../../contexts/ThemeContext'

export default function ThemeToggler({ className = '' }) {
  const { isDark, toggleTheme } = useTheme()
  const label = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-testid="theme-toggler"
      className={`theme-toggler ${className}`}
    >
      <span className={`theme-toggler-icon theme-toggler-moon ${isDark ? 'is-hidden' : 'is-visible'}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
        </svg>
      </span>
      <span className={`theme-toggler-icon theme-toggler-sun ${isDark ? 'is-visible' : 'is-hidden'}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <circle cx="12" cy="12" r="4" strokeWidth={1.8} />
          <path strokeLinecap="round" strokeWidth={1.8} d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.2 5.2l1.5 1.5M17.3 17.3l1.5 1.5M5.2 18.8l1.5-1.5M17.3 6.7l1.5-1.5" />
        </svg>
      </span>
    </button>
  )
}
