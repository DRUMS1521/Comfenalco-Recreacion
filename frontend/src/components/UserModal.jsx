import { useState, useEffect, useRef } from 'react'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import { parseCargo } from '../utils/userDirectory'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import CampoPassword from './ui/CampoPassword'
import {
  errorConfirmacionPassword,
  errorPasswordMinima,
} from '../utils/passwordConfirm'

const CARGOS = [
  'Jefe de Recreación',
  'Secretaria de Recreación',
  'Secretario de Recreación',
  'Recreador',
  'Promotor Comercial',
  'Gestor Comercial',
  'Jefe de Mercadeo',
  'Persona de Cotizaciones',
  'Coordinador de Deportes',
  'Turismo',
  'Cotizaciones Recreación',
  'Escuelas Deportivas',
]

const CARGO_DESCRIPCION = {
  'Jefe de Recreación': 'Super Admin — acceso total, gestión de usuarios',
  'Secretaria de Recreación': 'Admin — gestión de solicitudes y calendario',
  'Secretario de Recreación': 'Admin — gestión de solicitudes y calendario',
  'Recreador': 'Puede ver y finalizar sus actividades asignadas',
  'Promotor Comercial': 'Radica solicitudes para validación de su Gestor Comercial',
  'Gestor Comercial': 'Valida las solicitudes de sus promotores asignados',
  'Jefe de Mercadeo': 'Visión estratégica del área comercial y creación de empresas',
  'Persona de Cotizaciones': 'Gestiona el catálogo de proveedores y las cotizaciones',
  'Coordinador de Deportes': 'Radica solicitudes de Deportes directo a Recreación',
  'Turismo': 'Radica solicitudes de Turismo directo a Recreación',
  'Cotizaciones Recreación': 'Radica solicitudes del área y opera el módulo de Cotizaciones',
  'Escuelas Deportivas': 'Radica solicitudes de Escuelas Deportivas directo a Recreación',
}

function cargoParaFormulario(cargo) {
  const { rolBase } = parseCargo(cargo)
  if (!cargo) return 'Recreador'
  if (CARGOS.includes(rolBase)) return rolBase
  if (rolBase === 'Secretaría de Recreación') return 'Secretaria de Recreación'
  if (rolBase === 'Secretário de Recreación') return 'Secretario de Recreación'
  return CARGOS.includes(cargo) ? cargo : 'Recreador'
}

function formDesdeUsuario(user) {
  return {
    username: user?.username || '',
    email: user?.email || '',
    full_name: user?.full_name || '',
    password: '',
    password_confirm: '',
    cargo: cargoParaFormulario(user?.cargo),
    gestor_id: user?.gestor_id || '',
  }
}

export default function UserModal({ user, onClose, onSave, saving, gestores = [], soloLectura = false }) {
  const isEdit = !!user
  const [form, setForm] = useState(() => formDesdeUsuario(user))
  const [initialForm] = useState(() => formDesdeUsuario(user))
  const [errors, setErrors] = useState({})
  const nameRef = useRef(null)
  const isDirty = isFormDirty(form, initialForm)

  useEffect(() => {
    nameRef.current?.focus()
  }, [user])

  const setCampo = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }))
    setErrors((errs) => (errs[campo] ? { ...errs, [campo]: '' } : errs))
  }

  useEffect(() => {
    if (!form.password && !form.password_confirm) {
      setErrors((errs) => (errs.password_confirm === 'Las contraseñas no coinciden' ? { ...errs, password_confirm: '' } : errs))
      return
    }
    const mismatch = errorConfirmacionPassword(form.password, form.password_confirm, { obligatorio: !isEdit })
    setErrors((errs) => (errs.password_confirm === mismatch ? errs : { ...errs, password_confirm: mismatch }))
  }, [form.password, form.password_confirm, isEdit])

  const validate = () => {
    const errs = {}
    if (!form.full_name.trim()) errs.full_name = 'Indica el nombre completo'
    if (!form.email.trim()) errs.email = 'Indica el email'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Escribe un email válido, por ejemplo nombre@comfenalcotolima.com'
    if (!isEdit) {
      if (!form.username.trim()) errs.username = 'Indica el usuario'
      const min = errorPasswordMinima(form.password, { obligatorio: true })
      if (min) errs.password = min === 'Indica la contraseña' ? 'Indica la contraseña' : min
      const conf = errorConfirmacionPassword(form.password, form.password_confirm, { obligatorio: true })
      if (conf) errs.password_confirm = conf
    } else {
      const quiereCambiar = Boolean(form.password || form.password_confirm)
      if (quiereCambiar) {
        const min = errorPasswordMinima(form.password, { obligatorio: true })
        if (min) errs.password = min === 'Indica la contraseña' ? 'Indica la nueva contraseña' : min
        const conf = errorConfirmacionPassword(form.password, form.password_confirm, { obligatorio: true })
        if (conf) errs.password_confirm = conf
      }
    }
    if (!form.cargo) errs.cargo = 'Selecciona el cargo'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (soloLectura) return
    if (!validate()) return

    if (isEdit) {
      const payload = {}
      if (form.full_name !== user.full_name) payload.full_name = form.full_name
      if (form.email !== user.email) payload.email = form.email
      const cargoOriginal = cargoParaFormulario(user.cargo)
      if (form.cargo !== cargoOriginal) payload.cargo = form.cargo
      if (form.password) payload.password = form.password
      if (form.cargo === 'Promotor Comercial') payload.gestor_id = form.gestor_id ? Number(form.gestor_id) : null
      onSave(payload)
    } else {
      onSave({
        username: form.username.trim(),
        email: form.email.trim(),
        full_name: form.full_name.trim(),
        password: form.password,
        cargo: form.cargo,
        gestor_id: form.cargo === 'Promotor Comercial' && form.gestor_id ? Number(form.gestor_id) : null,
      })
    }
  }

  const cargoDesc = CARGO_DESCRIPCION[form.cargo] || ''

  return (
    <ModalOverlay onClose={onClose} isDirty={isDirty} isSubmitting={saving} labelledBy="user-modal-title">
      {({ requestClose }) => (
      <div className="modal-panel relative bg-white rounded-md border border-ink-200 w-full max-w-lg max-h-[90dvh] animate-in fade-in zoom-in duration-200 overflow-hidden overflow-x-hidden flex flex-col" data-testid="user-modal">
        <div className="bg-ink-900 border-b-2 border-[#16A34A] px-6 py-4 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/10 rounded-md flex items-center justify-center">
                <svg className="w-5 h-5 text-[#16A34A]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {isEdit ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  )}
                </svg>
              </div>
              <div>
                <h2 id="user-modal-title" className="text-white font-bold text-lg">{isEdit ? 'Editar Usuario' : 'Nuevo Usuario'}</h2>
                <p className="text-ink-300 text-xs">{isEdit ? `Editando a ${user.full_name}` : 'Crear un nuevo miembro del equipo'}</p>
              </div>
            </div>
            <button type="button" onClick={requestClose} className="text-ink-300 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10" aria-label="Cerrar">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden" noValidate>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-6">
          {soloLectura && (
            <p className="mb-4 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
              Esta es tu cuenta. Para cambiar tu contraseña usa «Cambiar mi clave» en el menú.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="user-full-name">Nombre completo *</label>
            <input
              id="user-full-name"
              ref={nameRef}
              type="text"
              value={form.full_name}
              disabled={soloLectura}
              onChange={(e) => setCampo('full_name', e.target.value)}
              placeholder="Ej: María García López"
              className={`field-input ${errors.full_name ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            />
            {errors.full_name && <p className="text-red-700 text-xs mt-1">{errors.full_name}</p>}
          </div>

          {!isEdit && (
            <div>
              <label className="field-label" htmlFor="user-username">Usuario *</label>
              <input
                id="user-username"
                type="text"
                value={form.username}
                onChange={(e) => setCampo('username', e.target.value.toLowerCase().replace(/\s/g, '.'))}
                placeholder="Ej: maria.garcia"
                className={`field-input ${errors.username ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              />
              {errors.username && <p className="text-red-700 text-xs mt-1">{errors.username}</p>}
            </div>
          )}

          <div className={isEdit ? 'sm:col-span-2' : ''}>
            <label className="field-label" htmlFor="user-email">Email *</label>
            <input
              id="user-email"
              type="text"
              inputMode="email"
              value={form.email}
              disabled={soloLectura}
              onChange={(e) => setCampo('email', e.target.value)}
              placeholder="Ej: maria.garcia@comfenalcotolima.com"
              className={`field-input ${errors.email ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            />
            {errors.email && <p className="text-red-700 text-xs mt-1">{errors.email}</p>}
          </div>

          <div>
            <label className="field-label" htmlFor="user-cargo">Cargo *</label>
            <select
              id="user-cargo"
              value={form.cargo}
              disabled={soloLectura}
              onChange={(e) => setCampo('cargo', e.target.value)}
              className={`field-select ${errors.cargo ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            >
              {CARGOS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            {errors.cargo && <p className="text-red-700 text-xs mt-1">{errors.cargo}</p>}
          </div>
          {form.cargo === 'Promotor Comercial' && (
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor="user-gestor">Gestor Comercial asignado</label>
              <select
                id="user-gestor"
                value={form.gestor_id}
                disabled={soloLectura}
                onChange={(e) => setCampo('gestor_id', e.target.value)}
                className="field-select"
              >
                <option value="">Sin asignar</option>
                {gestores.map((g) => (
                  <option key={g.id} value={g.id}>{g.full_name || g.username}</option>
                ))}
              </select>
            </div>
          )}
          {cargoDesc && (
            <div className="sm:col-span-2 flex items-start gap-2 border-l-2 border-primary-700 bg-primary-50 px-3 py-2">
              <svg className="w-3.5 h-3.5 text-primary-800 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-xs text-primary-800">{cargoDesc}</p>
            </div>
          )}

          {!soloLectura && (
            <div className="sm:col-span-2 space-y-3 rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3" data-testid="user-password-section">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#334155]">
                {isEdit ? 'Cambiar contraseña (opcional)' : 'Contraseña de acceso'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <CampoPassword
                  id="user-password"
                  label={isEdit ? 'Nueva contraseña' : 'Contraseña'}
                  required={!isEdit}
                  value={form.password}
                  onChange={(e) => setCampo('password', e.target.value)}
                  error={errors.password}
                  placeholder={isEdit ? 'Dejar vacío para no cambiar' : 'Mínimo 6 caracteres'}
                  testId="user-password"
                />
                <CampoPassword
                  id="user-password-confirm"
                  label={isEdit ? 'Confirmar nueva contraseña' : 'Confirmar contraseña'}
                  required={!isEdit}
                  value={form.password_confirm}
                  onChange={(e) => setCampo('password_confirm', e.target.value)}
                  error={errors.password_confirm}
                  placeholder="Repite la contraseña"
                  testId="user-password-confirm"
                />
              </div>
            </div>
          )}
          </div>
          </div>

          <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-6 py-3">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className={BTN_CANCEL}>
              Cancelar
            </button>
            {!soloLectura && (
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? (
                <>
                  <ComfenalcoLoader size="sm" tone="onPrimary" />
                  Guardando...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {isEdit ? 'Guardar cambios' : 'Crear usuario'}
                </>
              )}
            </button>
            )}
            </div>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
