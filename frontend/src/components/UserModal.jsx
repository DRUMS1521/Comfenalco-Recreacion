import { useState, useEffect, useRef } from 'react'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import { parseCargo } from '../utils/userDirectory'
import ComfenalcoLoader from './ui/ComfenalcoLoader'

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
    cargo: cargoParaFormulario(user?.cargo),
    gestor_id: user?.gestor_id || '',
  }
}

export default function UserModal({ user, onClose, onSave, saving, gestores = [] }) {
  const isEdit = !!user
  const [form, setForm] = useState(() => formDesdeUsuario(user))
  const [initialForm] = useState(() => formDesdeUsuario(user))
  const [errors, setErrors] = useState({})
  const nameRef = useRef(null)
  const isDirty = isFormDirty(form, initialForm)

  useEffect(() => {
    setTimeout(() => nameRef.current?.focus(), 100)
  }, [user])

  const validate = () => {
    const errs = {}
    if (!form.full_name.trim()) errs.full_name = 'Indica el nombre completo'
    if (!form.email.trim()) errs.email = 'Indica el email'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Escribe un email válido, por ejemplo nombre@comfenalcotolima.com'
    if (!isEdit) {
      if (!form.username.trim()) errs.username = 'Indica el usuario'
      if (!form.password) errs.password = 'Indica la contraseña'
      else if (form.password.length < 6) errs.password = 'La contraseña debe tener mínimo 6 caracteres'
    }
    if (isEdit && form.password && form.password.length < 6) {
      errs.password = 'La contraseña debe tener mínimo 6 caracteres'
    }
    if (!form.cargo) errs.cargo = 'Selecciona el cargo'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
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
    <ModalOverlay onClose={onClose} isDirty={isDirty} isSubmitting={saving}>
      {({ requestClose }) => (
      <div className="modal-panel relative bg-white rounded-md border border-ink-200 w-full max-w-lg max-h-[90dvh] animate-in fade-in zoom-in duration-200 overflow-hidden overflow-x-hidden flex flex-col">
        {/* Header */}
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
                <h2 className="text-white font-bold text-lg">{isEdit ? 'Editar Usuario' : 'Nuevo Usuario'}</h2>
                <p className="text-ink-300 text-xs">{isEdit ? `Editando a ${user.full_name}` : 'Crear un nuevo miembro del equipo'}</p>
              </div>
            </div>
            <button onClick={requestClose} className="text-ink-300 hover:text-white transition-colors p-1 rounded-md hover:bg-white/10">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden" noValidate>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Nombre completo */}
          <div className="sm:col-span-2">
            <label className="field-label">Nombre completo *</label>
            <input
              ref={nameRef}
              type="text"
              value={form.full_name}
              onChange={(e) => { setForm({ ...form, full_name: e.target.value }); if (errors.full_name) setErrors((p) => ({ ...p, full_name: '' })) }}
              placeholder="Ej: María García López"
              className={`field-input ${errors.full_name ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            />
            {errors.full_name && <p className="text-red-700 text-xs mt-1">{errors.full_name}</p>}
          </div>

          {/* Username (solo crear) */}
          {!isEdit && (
            <div>
              <label className="field-label">Usuario *</label>
              <input
                type="text"
                value={form.username}
                onChange={(e) => { setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '.') }); if (errors.username) setErrors((p) => ({ ...p, username: '' })) }}
                placeholder="Ej: maria.garcia"
                className={`field-input ${errors.username ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              />
              {errors.username && <p className="text-red-700 text-xs mt-1">{errors.username}</p>}
            </div>
          )}

          {/* Email */}
          <div className={isEdit ? 'sm:col-span-2' : ''}>
            <label className="field-label">Email *</label>
            <input
              type="text"
              inputMode="email"
              value={form.email}
              onChange={(e) => { setForm({ ...form, email: e.target.value }); if (errors.email) setErrors((p) => ({ ...p, email: '' })) }}
              placeholder="Ej: maria.garcia@comfenalcotolima.com"
              className={`field-input ${errors.email ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            />
            {errors.email && <p className="text-red-700 text-xs mt-1">{errors.email}</p>}
          </div>

          {/* Contraseña */}
          <div>
            <label className="field-label">
              Contraseña {isEdit ? '(dejar vacío para no cambiar)' : '*'}
            </label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => { setForm({ ...form, password: e.target.value }); if (errors.password) setErrors((p) => ({ ...p, password: '' })) }}
              placeholder={isEdit ? '••••••••' : 'Mínimo 6 caracteres'}
              className={`field-input ${errors.password ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
            />
            {errors.password && <p className="text-red-700 text-xs mt-1">{errors.password}</p>}
          </div>

          {/* Cargo */}
          <div>
            <label className="field-label">Cargo *</label>
            <select
              value={form.cargo}
              onChange={(e) => { setForm({ ...form, cargo: e.target.value }); if (errors.cargo) setErrors((p) => ({ ...p, cargo: '' })) }}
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
              <label className="field-label">Gestor Comercial asignado</label>
              <select
                value={form.gestor_id}
                onChange={(e) => setForm({ ...form, gestor_id: e.target.value })}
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
          </div>
          </div>

          <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-6 py-3">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className={BTN_CANCEL}>
              Cancelar
            </button>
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
            </div>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
