import { municipioOficial, normalizarMunicipio } from '../data/municipiosTolima'

const ROLE_CANONICO = {
  'jefe de recreacion': 'Jefe de Recreación',
  'secretaria de recreacion': 'Secretaría de Recreación',
  'secretario de recreacion': 'Secretaría de Recreación',
  recreador: 'Recreador',
  'promotor comercial': 'Promotor Comercial',
  'gestor comercial': 'Gestor Comercial',
  'jefe de mercadeo': 'Jefe de Mercadeo',
  'persona de cotizaciones': 'Persona de Cotizaciones',
  'coordinador de deportes': 'Coordinador de Deportes',
  turismo: 'Turismo',
  'cotizaciones recreacion': 'Cotizaciones Recreación',
  'escuelas deportivas': 'Escuelas Deportivas',
  'super admin de sistemas': 'Super Admin de Sistemas',
  'superadmin de sistemas': 'Super Admin de Sistemas',
}

const SEDES_EXTRA = {
  bogota: 'Bogotá',
  'bogota d.c': 'Bogotá',
  'bogota dc': 'Bogotá',
  cali: 'Cali',
  medellin: 'Medellín',
  barranquilla: 'Barranquilla',
  cartagena: 'Cartagena',
}

const ROLE_STYLE = {
  'Jefe de Recreación': {
    badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    avatar: 'bg-[#DBEAFE] text-[#1D4ED8]',
  },
  'Secretaría de Recreación': {
    badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    avatar: 'bg-[#DBEAFE] text-[#1E40AF]',
  },
  Recreador: {
    badge: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]',
    avatar: 'bg-[#DCFCE7] text-[#166534]',
  },
  'Promotor Comercial': {
    badge: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    avatar: 'bg-[#FEF3C7] text-[#B45309]',
  },
  'Gestor Comercial': {
    badge: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    avatar: 'bg-[#FFEDD5] text-[#C2410C]',
  },
  'Jefe de Mercadeo': {
    badge: 'bg-[#F0FDF4] text-[#1A6B3A] border-[#BBF7D0]',
    avatar: 'bg-[#DCFCE7] text-[#1A6B3A]',
  },
  'Persona de Cotizaciones': {
    badge: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
    avatar: 'bg-[#EDE9FE] text-[#6D28D9]',
  },
  'Coordinador de Deportes': {
    badge: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]',
    avatar: 'bg-[#DCFCE7] text-[#166534]',
  },
  Turismo: {
    badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    avatar: 'bg-[#DBEAFE] text-[#1D4ED8]',
  },
  'Cotizaciones Recreación': {
    badge: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
    avatar: 'bg-[#EDE9FE] text-[#6D28D9]',
  },
  'Escuelas Deportivas': {
    badge: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    avatar: 'bg-[#FFEDD5] text-[#C2410C]',
  },
  'Super Admin de Sistemas': {
    badge: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
    avatar: 'bg-[#EDE9FE] text-[#5B21B6]',
  },
}

const ROLE_ORDER = [
  'Jefe de Recreación',
  'Secretaría de Recreación',
  'Super Admin de Sistemas',
  'Jefe de Mercadeo',
  'Gestor Comercial',
  'Promotor Comercial',
  'Recreador',
  'Persona de Cotizaciones',
  'Coordinador de Deportes',
  'Turismo',
  'Cotizaciones Recreación',
  'Escuelas Deportivas',
]

export function normalizarTexto(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function tituloEs(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .replace(/(^|[\s/-])(\S)/g, (_, sep, ch) => sep + ch.toUpperCase())
}

export function canonizarRol(valor) {
  const clave = normalizarTexto(valor)
  if (!clave) return 'Sin cargo'
  return ROLE_CANONICO[clave] || tituloEs(valor)
}

export function canonizarSede(valor) {
  if (!valor) return null
  const oficial = municipioOficial(valor)
  if (oficial) return oficial
  const extra = SEDES_EXTRA[normalizarMunicipio(valor)]
  if (extra) return extra
  const limpio = String(valor).trim()
  return limpio ? tituloEs(limpio) : null
}

function pareceSede(valor) {
  const clave = normalizarTexto(valor)
  if (!clave || clave.length < 3) return false
  if (ROLE_CANONICO[clave]) return false
  if (municipioOficial(valor) || SEDES_EXTRA[clave]) return true
  return /^[a-záéíóúüñ.\s]+$/i.test(String(valor).trim())
}

export function parseCargo(cargo) {
  const raw = String(cargo || '').trim()
  if (!raw) return { rolBase: 'Sin cargo', sede: null, raw: '' }

  const partes = raw.split(/\s+[-–—]\s+/)
  if (partes.length >= 2) {
    const posibleSede = partes[partes.length - 1]
    const posibleRol = partes.slice(0, -1).join(' - ')
    const rolCanon = canonizarRol(posibleRol)
    const rolConocido = Boolean(ROLE_CANONICO[normalizarTexto(posibleRol)])
    if ((rolConocido || pareceSede(posibleSede)) && pareceSede(posibleSede)) {
      return {
        rolBase: rolCanon,
        sede: canonizarSede(posibleSede),
        raw,
      }
    }
  }

  return { rolBase: canonizarRol(raw), sede: null, raw }
}

export function estiloRol(rolBase) {
  return ROLE_STYLE[rolBase] || {
    badge: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
    avatar: 'bg-[#E2E8F0] text-[#334155]',
  }
}

export function ordenarRoles(roles) {
  return [...roles].sort((a, b) => {
    const ia = ROLE_ORDER.indexOf(a)
    const ib = ROLE_ORDER.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b, 'es')
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
}

export function getInitials(name) {
  if (!name) return '?'
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

/** Cargo visible en el header: prioriza `user.cargo` y, si falta, el rol. */
export function etiquetaCargoUsuario(user) {
  const cargo = String(user?.cargo || '').trim()
  if (cargo) return cargo
  if (user?.is_super_admin) return 'Super Admin'
  if (user?.is_jefe_mercadeo) return 'Jefe de Mercadeo'
  if (user?.is_admin) return 'Jefe de Recreación'
  if (user?.is_cotizador) return 'Cotizador'
  if (user?.is_solicitante_area) return user?.cargo || 'Solicitante de Área'
  if (user?.is_gestor) return 'Gestor'
  if (user?.is_promotor) return 'Promotor Comercial'
  if (user?.is_recreador) return 'Recreador'
  return 'Usuario'
}

export function esPromotor(user, parsed = parseCargo(user?.cargo)) {
  if (!user) return false
  if (user.is_gestor || user.is_jefe_mercadeo) return false
  if (parsed.rolBase === 'Gestor Comercial' || parsed.rolBase === 'Jefe de Mercadeo') return false
  return parsed.rolBase === 'Promotor Comercial' || Boolean(user.is_promotor)
}

export function esRecreador(user, parsed = parseCargo(user?.cargo)) {
  if (!user) return false
  return parsed.rolBase === 'Recreador' || Boolean(user.is_recreador)
}

export function enriquecerUsuario(user) {
  const parsed = parseCargo(user?.cargo)
  return {
    ...user,
    rolBase: parsed.rolBase,
    sede: parsed.sede,
    cargoRaw: parsed.raw,
  }
}
