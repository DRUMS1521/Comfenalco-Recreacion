/** Payload mínimo para pintar la isla cuando aún no llega el endpoint. */
export function datosVacios3d() {
  return {
    updated_at: null,
    window: 'hoy',
    por_programar: 0,
    por_corregir: 0,
    validacion_comercial: 0,
    devueltas_recreacion: 0,
    reprogramaciones_pendientes: 0,
    alertas_urgentes: 0,
    faltantes_parciales: 0,
    recreadores_activos_total: 0,
    recreadores_en_campo: 0,
    recreadores_disponibles: 0,
    total_en_ventana: 0,
    total_municipios_ventana: 0,
    total_turismo_ventana: 0,
    tasa_cierre_pct: 0,
    cotizaciones_pendientes: 0,
    sedes_destacadas: [],
    sedes_restantes_count: 0,
    rutas_activas: [],
    pendientes_por_modulo: {},
    flujo_retorno: false,
  }
}
