import { useState, useRef, useEffect } from 'react'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'

export default function CambiarMiClaveModal({ onClose, onSave, saving }) {
  const [form, setForm] = useState({ actual: '', password: '', confirm: '' })
  const [initialForm] = useState({ actual: '', password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const inputRef = useRef(null)
  const isDirty = isFormDirty(form, initialForm)

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 100)
  }, [])

  const validate = () => {
    const errs = {}
    if (!form.actual) errs.actual = 'Indica tu contraseña actual'
    if (!form.password) errs.password = 'Indica la nueva contraseña'
    else if (form.password.length < 6) errs.password = 'La contraseña debe tener mínimo 6 caracteres'
    if (form.confirm !== form.password) errs.confirm = 'Las contraseñas no coinciden'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!validate()) return
    onSave({ password_actual: form.actual, password_nueva: form.password })
  }

  return (
    <ModalOverlay onClose={onClose} isDirty={isDirty} isSubmitting={saving} labelledBy="cambiar-mi-clave-title">
      {({ requestClose }) => (
        <div className="relative bg-white rounded-md border border-ink-200 w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col">
          <div className="bg-[#0B1526] border-b-2 border-[#1A6B3A] px-6 py-4 shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="cambiar-mi-clave-title" className="text-white font-bold text-lg">Cambiar mi clave</h2>
                <p className="text-slate-300 text-xs mt-0.5">
                  Las demás sesiones abiertas se cerrarán al guardar.
                </p>
              </div>
              <button
                type="button"
                onClick={requestClose}
                className="text-slate-300 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10"
                aria-label="Cerrar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-6 space-y-4" noValidate>
            <div>
              <label className="field-label">Contraseña actual *</label>
              <input
                ref={inputRef}
                type="password"
                value={form.actual}
                onChange={(e) => {
                  setForm({ ...form, actual: e.target.value })
                  if (errors.actual) setErrors((p) => ({ ...p, actual: '' }))
                }}
                className={`field-input ${errors.actual ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              />
              {errors.actual && <p className="text-red-700 text-xs mt-1">{errors.actual}</p>}
            </div>
            <div>
              <label className="field-label">Nueva contraseña *</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => {
                  setForm({ ...form, password: e.target.value })
                  if (errors.password) setErrors((p) => ({ ...p, password: '' }))
                }}
                placeholder="Mínimo 6 caracteres"
                className={`field-input ${errors.password ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              />
              {errors.password && <p className="text-red-700 text-xs mt-1">{errors.password}</p>}
            </div>
            <div>
              <label className="field-label">Confirmar contraseña *</label>
              <input
                type="password"
                value={form.confirm}
                onChange={(e) => {
                  setForm({ ...form, confirm: e.target.value })
                  if (errors.confirm) setErrors((p) => ({ ...p, confirm: '' }))
                }}
                placeholder="Repite la contraseña"
                className={`field-input ${errors.confirm ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              />
              {errors.confirm && <p className="text-red-700 text-xs mt-1">{errors.confirm}</p>}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between pt-2">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Guardando...' : 'Actualizar clave'}
              </button>
            </div>
          </form>
        </div>
      )}
    </ModalOverlay>
  )
}
