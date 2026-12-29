"""Estados del flujo comercial y de Recreación."""

ESTADO_VALIDACION = "en validacion comercial"
ESTADO_PENDIENTE = "pendiente"
ESTADO_PROGRAMADO = "programado"
ESTADO_POR_CORREGIR = "por corregir"
ESTADO_DEVUELTA_RECREACION = "devuelta por recreacion"
ESTADO_ELIMINADO = "eliminado"
ESTADO_FINALIZADO = "finalizado"
ESTADO_REPROG_COMERCIAL = "en reprogramacion comercial"
ESTADO_REPROG_RECREACION = "reprogramacion por aprobar"
ESTADO_CANCELACION_POR_APROBAR = "cancelacion por aprobar"
ESTADO_CANCELADO = "cancelado"
# Valor legado: ya no es un estado operativo. La migración lo pasa a "por corregir".
ESTADO_CONGELADA = "congelada"

PREFIJO_RECHAZO_REPROGRAMACION = "Reprogramación rechazada — definir nueva fecha"

ESTADOS_RECREACION = [
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_POR_CORREGIR,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_REPROG_RECREACION,
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
]

ESTADOS_COMERCIALES = [
    ESTADO_VALIDACION,
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_POR_CORREGIR,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
]

# Recreación no opera estas solicitudes: siguen en el circuito comercial.
ESTADOS_OCULTOS_RECREACION = {
    ESTADO_VALIDACION,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_REPROG_COMERCIAL,
}

# Ya pasaron la validación comercial al menos una vez.
ESTADOS_VALIDADOS_COMERCIALMENTE = {
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_FINALIZADO,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
}

# Reprogramar aplica a actividades ya asignadas. Tras un rechazo de
# reprogramación la solicitud vuelve a "programado" con fecha y recreadores
# originales. Filas históricas en "por corregir" tras un rechazo legado
# siguen siendo reprogramables (ver solicitud_es_reprogramable).
ESTADOS_REPROGRAMABLES = {
    ESTADO_PROGRAMADO,
}

# En la agenda del recreador solo cuentan asignaciones vigentes.
# Mientras Recreación decide una cancelación, la actividad sigue ocupando
# agenda y horas. Al aprobar, `cancelado` sale de este conjunto y libera el cupo.
ESTADOS_AGENDA_RECREADOR = {
    ESTADO_PROGRAMADO,
    ESTADO_FINALIZADO,
    ESTADO_CANCELACION_POR_APROBAR,
}

# El recreador puede consultar canceladas asignadas a él (filtro Canceladas),
# sin devolverlas a la agenda ni al conteo de horas.
ESTADOS_LISTA_RECREADOR = ESTADOS_AGENDA_RECREADOR | {ESTADO_CANCELADO}

# Horas semanales y conflictos de asignación: la cancelación pendiente
# todavía ocupa al recreador; `cancelado` ya no.
ESTADOS_HORAS_RECREADOR = {
    ESTADO_PROGRAMADO,
    ESTADO_CANCELACION_POR_APROBAR,
}

# Estados sobre los que Gestor o Promotor pueden pedir cancelación.
# `devuelta por recreacion` se muestra en UI como «Por corregir».
ESTADOS_CANCELABLES = {
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_POR_CORREGIR,
    ESTADO_DEVUELTA_RECREACION,
}

ESTADOS_REPROGRAMACION_PENDIENTE = {
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
}

ETIQUETAS_ESTADO = {
    ESTADO_VALIDACION: "En validación comercial",
    ESTADO_PENDIENTE: "Pendiente",
    ESTADO_PROGRAMADO: "Programado",
    ESTADO_POR_CORREGIR: "Por corregir",
    ESTADO_DEVUELTA_RECREACION: "Por corregir",
    ESTADO_ELIMINADO: "Eliminado",
    ESTADO_FINALIZADO: "Finalizado",
    ESTADO_REPROG_COMERCIAL: "En reprogramación comercial",
    ESTADO_REPROG_RECREACION: "Reprogramación por aprobar",
    ESTADO_CANCELACION_POR_APROBAR: "Cancelación por aprobar",
    ESTADO_CANCELADO: "Cancelada",
    ESTADO_CONGELADA: "Por corregir",
}


def motivo_rechazo_reprogramacion(motivo: str) -> str:
    """Texto visible cuando Gestor o Recreación rechazan una reprogramación."""
    motivo = (motivo or "").strip()
    if not motivo:
        return PREFIJO_RECHAZO_REPROGRAMACION
    if motivo.startswith(PREFIJO_RECHAZO_REPROGRAMACION):
        return motivo
    return f"{PREFIJO_RECHAZO_REPROGRAMACION}. {motivo}"


ACCION_RADICADA = "radicada"
ACCION_REENVIADA_PROMOTOR = "reenviada_promotor"
ACCION_CONFIRMADA = "confirmada_gestor"
ACCION_DEVUELTA_GESTOR = "devuelta_gestor"
ACCION_DEVUELTA_RECREACION = "devuelta_recreacion"
ACCION_SOLUCIONADA = "solucionada_gestor"
ACCION_DEVUELTA_AL_PROMOTOR = "devuelta_al_promotor"
ACCION_REPROGRAMACION_SOLICITADA = "reprogramacion_solicitada"
ACCION_REPROGRAMACION_APROBADA_GESTOR = "reprogramacion_aprobada_gestor"
ACCION_REPROGRAMACION_RECHAZADA_GESTOR = "reprogramacion_rechazada_gestor"
ACCION_REPROGRAMACION_APROBADA_RECREACION = "reprogramacion_aprobada_recreacion"
ACCION_REPROGRAMACION_RECHAZADA_RECREACION = "reprogramacion_rechazada_recreacion"
ACCION_HORARIO_RECREADOR_AJUSTADO = "horario_recreador_ajustado"
ACCION_CANCELACION_SOLICITADA = "cancelacion_solicitada"
ACCION_CANCELACION_APROBADA_RECREACION = "cancelacion_aprobada_recreacion"
ACCION_CANCELACION_RECHAZADA_RECREACION = "cancelacion_rechazada_recreacion"
ACCION_RECREADOR_DESASIGNADO = "recreador_desasignado"
