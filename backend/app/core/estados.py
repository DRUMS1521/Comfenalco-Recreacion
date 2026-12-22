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
ESTADO_CONGELADA = "congelada"

ESTADOS_RECREACION = [
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_POR_CORREGIR,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_REPROG_RECREACION,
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
    ESTADO_CONGELADA,
]

# Recreación no opera estas solicitudes: siguen en el circuito comercial.
# Congelada sí es visible para Recreación: puede reprogramarla.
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
    ESTADO_CONGELADA,
}

# Reprogramar solo aplica a actividades ya asignadas, o congeladas
# cuando una reprogramación previa fue rechazada y se propone otra fecha.
ESTADOS_REPROGRAMABLES = {
    ESTADO_PROGRAMADO,
    ESTADO_CONGELADA,
}

# En la agenda del recreador solo cuentan asignaciones vigentes.
ESTADOS_AGENDA_RECREADOR = {
    ESTADO_PROGRAMADO,
    ESTADO_FINALIZADO,
}

ETIQUETAS_ESTADO = {
    ESTADO_VALIDACION: "En validación comercial",
    ESTADO_PENDIENTE: "Pendiente",
    ESTADO_PROGRAMADO: "Programado",
    ESTADO_POR_CORREGIR: "Por corregir",
    ESTADO_DEVUELTA_RECREACION: "Devuelta por Recreación",
    ESTADO_ELIMINADO: "Eliminado",
    ESTADO_FINALIZADO: "Finalizado",
    ESTADO_REPROG_COMERCIAL: "En reprogramación comercial",
    ESTADO_REPROG_RECREACION: "Reprogramación por aprobar",
    ESTADO_CONGELADA: "Congelada",
}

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
