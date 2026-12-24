import HexagonPattern from './HexagonPattern'

export default function PageBanner({ children, className = '', style }) {
  return (
    <header
      className={`page-banner relative overflow-hidden ${className}`}
      style={style}
    >
      <HexagonPattern />
      <div className="relative z-10">{children}</div>
    </header>
  )
}
