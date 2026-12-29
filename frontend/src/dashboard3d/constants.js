export const COLORES = {
  fondo: '#F4F6FA',
  verde: '#1A6B3A',
  verdeClaro: '#16A34A',
  blanco: '#FFFFFF',
  dorado: '#F59E0B',
  doradoOscuro: '#D97706',
  teal: '#0D9488',
  coral: '#E11D48',
  alerta: '#DC2626',
  plaza: '#E9ECF2',
  plazaClara: '#F1F5F9',
  bisel: '#CBD5E1',
  cesped: '#2E7D32',
  cespedClaro: '#4ADE80',
}

export const VENTANAS = [
  { key: 'ahora', label: 'Ahora' },
  { key: 'hoy', label: 'Hoy' },
  { key: '7dias', label: 'Próx. 7 días' },
]

export const NODOS = [
  {
    id: 'carpa',
    tecla: '1',
    titulo: 'Mercadeo Corporativo',
    subtitulo: 'Mercadeo y Promotores',
    modulo: 'Solicitudes',
    destino: { tab: 'lista', estado: 'todas' },
    panel: 'solicitudes',
  },
  {
    id: 'torre',
    tecla: '2',
    titulo: 'Torre de Control Comfenalco',
    subtitulo: 'Solicitudes',
    modulo: 'Solicitudes',
    destino: { tab: 'lista', estado: 'pendiente' },
    panel: 'solicitudes',
  },
  {
    id: 'estacion',
    tecla: '3',
    titulo: 'Estación de Salida',
    subtitulo: 'Horas Extras y Recargos',
    modulo: 'Horas Extras y Recargos',
    destino: { tab: 'horas-extra' },
    panel: 'horas_extras',
  },
  {
    id: 'sedes',
    tecla: '4',
    titulo: 'Sedes Corporativas',
    subtitulo: 'Empresas',
    modulo: 'Empresas',
    destino: { tab: 'empresas' },
    panel: 'empresas',
  },
  {
    id: 'ruta',
    tecla: '5',
    titulo: 'Ruta Paisaje Tolima',
    subtitulo: 'Calendario · Municipios y Turismo',
    modulo: 'Calendario',
    destino: { tab: 'calendario' },
    panel: 'calendario',
  },
  {
    id: 'totem-calendario',
    tecla: '6',
    titulo: 'Tótem Calendario',
    subtitulo: 'Calendario',
    modulo: 'Calendario',
    destino: { tab: 'calendario' },
    panel: 'calendario',
  },
  {
    id: 'totem-estadisticas',
    tecla: '7',
    titulo: 'Tótem Estadísticas',
    subtitulo: 'Estadísticas',
    modulo: 'Estadísticas',
    destino: { tab: 'estadisticas' },
    panel: 'estadisticas',
  },
  {
    id: 'totem-cotizaciones',
    tecla: '8',
    titulo: 'Tótem Cotizaciones',
    subtitulo: 'Cotizaciones',
    modulo: 'Cotizaciones',
    destino: { tab: 'cotizaciones' },
    panel: 'cotizaciones',
  },
]

export const NODOS_TECLADO_PRINCIPALES = NODOS.filter((n) => Number(n.tecla) <= 6)

export function nodoPorId(id) {
  return NODOS.find((n) => n.id === id) || null
}

export const POLL_MS = 40000
export const UMBRAL_CLIC_PX = 6
