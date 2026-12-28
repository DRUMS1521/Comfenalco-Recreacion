import { useState } from 'react'
import { ESTADOS, colorTipo, pct } from './constants'
import ModalOverlay from '../components/ui/ModalOverlay'
import { BTN_CANCEL } from '../components/ui/btnCancel'

export function EstadoBadge({ estado, visible }) {
  const key = visible || estado
  const normalizado = (key === 'devuelta por recreacion' || key === 'congelada' || key === 'en revision del gestor')
    ? 'por corregir'
    : key
  const cfg = ESTADOS[normalizado] || { label: normalizado, cls: 'border-ink-400 text-ink-600' }
  const punto = normalizado === 'pendiente' ? '#D97706' : normalizado === 'cancelado' ? '#475569' : null
  return (
    <span className={`badge-corp ${cfg.cls}`}>
      {punto && <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: punto }} aria-hidden="true" />}
      {cfg.label}
    </span>
  )
}

export function Kpi({ label, value, sub, tone = 'ink' }) {
  const tones = {
    ink: 'bg-ink-100 text-ink-600',
    green: 'bg-primary-50 text-primary-800',
    gold: 'bg-[#FFFBEB] text-[#B45309]',
    violet: 'bg-violet-50 text-violet-700',
    red: 'bg-red-50 text-red-700',
    orange: 'bg-orange-50 text-orange-700',
    blue: 'bg-blue-50 text-blue-700',
  }
  return (
    <div className="card-corp p-4 flex items-start gap-3 min-w-0 overflow-hidden">
      <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${tones[tone]}`}>
        <span className="w-2 h-2 rounded-full bg-current" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-ink-900 leading-none">{value}</p>
        <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-500 mt-1 break-words">{label}</p>
        {sub && <p className="text-xs text-ink-400 mt-0.5 break-words">{sub}</p>}
      </div>
    </div>
  )
}

export function Card({ title, extra, children }) {
  return (
    <div className="card-corp overflow-hidden">
      <div className="px-4 sm:px-5 py-3 border-b border-ink-100 flex items-center justify-between gap-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-700">{title}</h3>
        {extra && <span className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">{extra}</span>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  )
}

export function BarraVerde({ valor, max }) {
  const w = max ? Math.max(4, Math.round((valor / max) * 100)) : 0
  return (
    <div className="h-2 bg-ink-100 rounded-sm overflow-hidden flex-1">
      <div className="h-full bg-primary-600" style={{ width: `${w}%` }} />
    </div>
  )
}

export function MixDona({ items, total }) {
  const data = items || []
  const suma = total || data.reduce((a, b) => a + b.cantidad, 0) || 1
  const R = 54
  const C = 2 * Math.PI * R
  let off = 0
  return (
    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 min-w-0">
      <svg viewBox="0 0 160 160" width="150" height="150" className="shrink-0 w-[120px] h-[120px] sm:w-[150px] sm:h-[150px]">
        <circle cx="80" cy="80" r={R} fill="none" stroke="#eeeeec" strokeWidth="20" />
        {data.map((d) => {
          const len = (d.cantidad / suma) * C
          const el = (
            <circle
              key={d.tipo}
              cx="80" cy="80" r={R} fill="none"
              stroke={colorTipo(d.tipo)}
              strokeWidth="20"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C - len + 1.5}`}
              strokeDashoffset={-off}
              transform="rotate(-90 80 80)"
            />
          )
          off += len
          return el
        })}
        <text x="80" y="77" textAnchor="middle" fontSize="26" fontWeight="700" fill="#181815">{suma === 1 && !data.length ? 0 : (total ?? data.reduce((a, b) => a + b.cantidad, 0))}</text>
        <text x="80" y="95" textAnchor="middle" fontSize="10" fill="#8f8f87">solicitudes</text>
      </svg>
      <div className="w-full min-w-0 space-y-1.5">
        {data.length === 0 && <p className="text-sm text-ink-400">Sin datos</p>}
        {data.map((d) => (
          <div key={d.tipo} className="flex items-center gap-2 text-sm">
            <i className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: colorTipo(d.tipo) }} />
            <span className="flex-1 text-ink-700 truncate">{d.tipo}</span>
            <b className="text-ink-900">{d.cantidad}</b>
            <em className="text-ink-400 not-italic w-10 text-right">{pct(d.pct)}</em>
          </div>
        ))}
      </div>
    </div>
  )
}

export function MixBarras({ items }) {
  const data = items || []
  const max = data[0]?.cantidad || 1
  if (!data.length) return <p className="text-sm text-ink-400">Sin datos</p>
  return (
    <div className="space-y-2">
      {data.map((d) => (
        <div key={d.tipo} className="grid grid-cols-[minmax(0,7.5rem)_1fr_32px] sm:grid-cols-[140px_1fr_32px] gap-2 items-center text-sm">
          <span className="truncate text-ink-700">{d.tipo}</span>
          <div className="h-2.5 bg-ink-100 rounded-sm overflow-hidden">
            <div className="h-full" style={{ width: `${(d.cantidad / max) * 100}%`, background: colorTipo(d.tipo) }} />
          </div>
          <b className="text-right text-ink-900">{d.cantidad}</b>
        </div>
      ))}
    </div>
  )
}

export function RankingEmpresas({ items, limit }) {
  const data = (items || []).slice(0, limit || 8)
  const max = data[0]?.cantidad || 1
  if (!data.length) return <p className="text-sm text-ink-400">Sin datos</p>
  return (
    <div className="space-y-2">
      {data.map((e, i) => (
        <div key={e.empresa} className="flex items-center gap-2 text-sm">
          <span className="w-5 h-5 rounded-full bg-primary-50 text-primary-800 text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
          <span className="w-36 truncate font-medium text-ink-800">{e.empresa}</span>
          <BarraVerde valor={e.cantidad} max={max} />
          <b className="w-7 text-right">{e.cantidad}</b>
        </div>
      ))}
    </div>
  )
}

export function Tendencia({ series }) {
  const data = series || []
  if (!data.length) return <p className="text-sm text-ink-400">Sin datos</p>
  const max = Math.max(1, ...data.map((d) => d.radicadas))
  return (
    <div>
      <div className="flex items-end gap-4 h-40">
        {data.map((d) => (
          <div key={d.mes} className="flex-1 flex flex-col items-center gap-1">
            <div className="flex items-end gap-1 h-32 w-full justify-center">
              {[
                ['radicadas', '#8f8f87'],
                ['validadas', '#27a060'],
                ['finalizadas', '#134527'],
              ].map(([k, c]) => (
                <div key={k} className="w-4 rounded-t-sm" title={`${k}: ${d[k]}`}
                  style={{ height: `${(d[k] / max) * 100}%`, background: c, minHeight: d[k] ? 4 : 0 }} />
              ))}
            </div>
            <span className="text-[10px] text-ink-500">{d.mes}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-3 mt-2 text-[11px] text-ink-500">
        <span className="flex items-center gap-1"><i className="w-2 h-2 bg-[#8f8f87]" />Radicadas</span>
        <span className="flex items-center gap-1"><i className="w-2 h-2 bg-primary-500" />Validadas</span>
        <span className="flex items-center gap-1"><i className="w-2 h-2 bg-primary-800" />Finalizadas</span>
      </div>
    </div>
  )
}

export function MotivoModal({ title, info, onClose, onConfirm, confirmLabel = 'Devolver' }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const isDirty = Boolean(motivo.trim())
  return (
    <ModalOverlay onClose={onClose} isDirty={isDirty}>
      {({ requestClose }) => (
      <div className="relative bg-white rounded-md border border-[#E5E7EB] w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col">
        <div className="bg-ink-900 border-b-2 border-[#16A34A] px-5 py-4 shrink-0">
          <h2 className="text-white font-bold">{title}</h2>
        </div>
        <form
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            const texto = motivo.trim()
            if (!texto) {
              setError('Escribe el motivo para continuar')
              return
            }
            onConfirm(texto)
          }}
        >
          {info && <div className="text-sm text-ink-600 bg-ink-50 border border-ink-100 rounded-md p-3">{info}</div>}
          <div>
            <label className="field-label">Motivo *</label>
            <textarea
              name="motivo"
              rows={3}
              value={motivo}
              onChange={(e) => { setMotivo(e.target.value); if (error) setError('') }}
              className={`field-input resize-none ${error ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              placeholder="Explica qué debe corregirse"
            />
            {error && <p className="text-red-700 text-xs mt-1">{error}</p>}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
            <button type="submit" className="btn-danger">{confirmLabel}</button>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
