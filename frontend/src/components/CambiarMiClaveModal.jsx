import { useState, useRef, useEffect } from 'react'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import CampoPassword from './ui/CampoPassword'
import {
  errorConfirmacionPassword,
  errorPasswordMinima,
} from '../utils/passwordConfirm'

export default function CambiarMiClaveModal({ onClose, onSave, saving }) {
  const [form, setForm] = useState({ actual: '', password: '', confirm: '' })
  const [initialForm] = useState({ actual: '', password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const inputRef = useRef(null)
  const isDirty = isFormDirty(form, initialForm)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const setCampo = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }))
    setErrors((errs) => (errs[campo] ? { ...errs, [campo]: '' } : errs))
  }

  useEffect(() => {
    if (!form.password && !form.confirm) {
      setErrors((errs) => (errs.confirm === 'Las contraseñas no coinciden' ? { ...errs, confirm: '' } : errs))
      return
    }
    const mismatch = errorConfirmacionPassword(form.password, form.confirm, { obligatorio: true })
    setErrors((errs) => (errs.confirm === mismatch ? errs : { ...errs, confirm: mismatch }))
  }, [form.password, form.confirm])

  const validate = () => {
    const errs = {}
    if (!form.actual) errs.actual = 'Indica tu contraseña actual'
    const min = errorPasswordMinima(form.password, { obligatorio: true })
    if (min) errs.password = min === 'Indica la contraseña' ? 'Indica la nueva contraseña' : min
    const conf = errorConfirmacionPassword(form.password, form.confirm, { obligatorio: true })
    if (conf) errs.confirm = conf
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
        <div className="relative bg-white rounded-md border border-ink-200 w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col" data-testid="cambiar-mi-clave-modal">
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
            <CampoPassword
              id="clave-actual"
              label="Contraseña actual"
              required
              value={form.actual}
              onChange={(e) => setCampo('actual', e.target.value)}
              error={errors.actual}
              autoComplete="current-password"
              inputRef={inputRef}
              testId="clave-actual"
            />
            <CampoPassword
              id="clave-nueva"
              label="Nueva contraseña"
              required
              value={form.password}
              onChange={(e) => setCampo('password', e.target.value)}
              error={errors.password}
              placeholder="Mínimo 6 caracteres"
              testId="clave-nueva"
            />
            <CampoPassword
              id="clave-confirmar"
              label="Confirmar nueva contraseña"
              required
              value={form.confirm}
              onChange={(e) => setCampo('confirm', e.target.value)}
              error={errors.confirm}
              placeholder="Repite la contraseña"
              testId="clave-confirmar"
            />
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
