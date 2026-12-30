from pydantic import BaseModel, validator, root_validator
from typing import Optional, List, Dict
from datetime import date, datetime
from zoneinfo import ZoneInfo

ESTADOS_VALIDOS = [
    "pendiente",
    "programado",
    "por corregir",
    "eliminado",
    "finalizado",
    "en validacion comercial",
    "devuelta por recreacion",
    "en reprogramacion comercial",
    "reprogramacion por aprobar",
    "cancelacion por aprobar",
    "cancelado",
    "congelada",
]

# Tipos con los que se clasifica el exceso sobre el límite semanal
TIPOS_HORA_EXTRA_CLASIFICADA = ["diurnas", "dominicales", "festivas"]

TIPOS_CLIENTE = ("empresarial", "afiliado", "particular")
TIPOS_CLIENTE_PERSONA = ("afiliado", "particular")
TIPOS_PUBLICO_ENTRE_AREAS = (
    "Infantil",
    "Juvenil",
    "Adultos",
    "Adulto mayor",
    "Familiar / Mixto",
)
NOMBRE_ENTRE_AREAS_DEPORTES = "Comfenalco · Entre áreas (Deportes)"


class RecreadorInfo(BaseModel):
    id: int
    username: str
    full_name: Optional[str] = None

    class Config:
        from_attributes = True


class SolicitudCampos(BaseModel):
    empresa: Optional[str] = None
    tipo_cliente: str = "empresarial"
    cedula_cliente: Optional[str] = None
    nombre_cliente: Optional[str] = None
    fecha_evento: str
    hora_inicio: str
    hora_fin: str
    ciudad: str = ""
    direccion: str = ""
    es_entre_areas: bool = False
    area_solicitante: Optional[str] = None
    asistentes_aprox: Optional[int] = None
    cantidad_recreadores: int
    cantidad_personas: int = 0
    tipo_publico: str
    tipo_servicio: str
    contacto: str = ""
    telefono_email: str = ""
    telefono_email_2: Optional[str] = None
    observaciones: Optional[str] = None
    empresa_id: Optional[int] = None
    sucursal_id: Optional[int] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None

    @validator("latitud")
    def latitud_rango(cls, v):
        if v is None or v == "":
            return None
        try:
            numero = float(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("La latitud debe ser un número") from exc
        if numero < -90 or numero > 90:
            raise ValueError("La latitud debe estar entre -90 y 90")
        return numero

    @validator("longitud")
    def longitud_rango(cls, v):
        if v is None or v == "":
            return None
        try:
            numero = float(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("La longitud debe ser un número") from exc
        if numero < -180 or numero > 180:
            raise ValueError("La longitud debe estar entre -180 y 180")
        return numero

    @validator("tipo_cliente", pre=True, always=True)
    def tipo_cliente_valido(cls, v):
        if v is None or str(v).strip() == "":
            return "empresarial"
        valor = str(v).strip().lower()
        if valor not in TIPOS_CLIENTE:
            raise ValueError("Tipo de cliente inválido")
        return valor

    @validator("cedula_cliente", "nombre_cliente", "empresa", pre=True)
    def texto_opcional(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @validator(
        "fecha_evento", "hora_inicio", "hora_fin",
        "tipo_publico", "tipo_servicio",
    )
    def campo_obligatorio(cls, v):
        if v is None or not str(v).strip():
            raise ValueError("Campo obligatorio")
        return str(v).strip()

    @validator("ciudad", "direccion", "contacto", "telefono_email", pre=True, always=True)
    def contacto_texto(cls, v):
        if v is None:
            return ""
        return str(v).strip()

    @validator("fecha_evento")
    def fecha_valida(cls, v):
        try:
            date.fromisoformat(v)
        except ValueError as exc:
            raise ValueError("La fecha del evento no es válida") from exc
        return v

    @validator("hora_inicio", "hora_fin")
    def hora_valida(cls, v):
        try:
            datetime.strptime(v, "%H:%M")
        except ValueError as exc:
            raise ValueError("La hora debe tener formato HH:MM") from exc
        return v

    @validator("es_entre_areas", pre=True, always=True)
    def entre_areas_bool(cls, v):
        if v in (True, 1, "1", "true", "True", "si", "sí"):
            return True
        return False

    @validator("area_solicitante", pre=True)
    def area_limpia(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @validator("asistentes_aprox", pre=True)
    def asistentes_opcionales(cls, v):
        if v is None or v == "":
            return None
        try:
            numero = int(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("Los asistentes aproximados deben ser un número") from exc
        if numero < 0:
            raise ValueError("Los asistentes aproximados no pueden ser negativos")
        return numero or None

    @validator("cantidad_recreadores")
    def recreadores_positivos(cls, v):
        if v is None or v <= 0:
            raise ValueError("Debe ser mayor a 0")
        return v

    @validator("cantidad_personas", pre=True, always=True)
    def personas_segun_modalidad(cls, v, values):
        entre_areas = bool(values.get("es_entre_areas"))
        if v is None or v == "":
            if entre_areas:
                return 0
            raise ValueError("Debe ser mayor a 0")
        try:
            numero = int(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("Debe ser mayor a 0") from exc
        if entre_areas:
            if numero < 0:
                raise ValueError("Los asistentes aproximados no pueden ser negativos")
            return numero
        if numero <= 0:
            raise ValueError("Debe ser mayor a 0")
        return numero

    @root_validator(skip_on_failure=True)
    def personas_obligatorias_si_no_entre_areas(cls, values):
        if values.get("es_entre_areas"):
            return values
        if not values.get("cantidad_personas") or int(values.get("cantidad_personas") or 0) <= 0:
            raise ValueError("Debe ser mayor a 0")
        return values

    @root_validator(skip_on_failure=True)
    def hora_fin_mayor(cls, values):
        inicio = values.get("hora_inicio")
        fin = values.get("hora_fin")
        if inicio and fin and fin <= inicio:
            raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values

    @root_validator(skip_on_failure=True)
    def solicitud_entre_areas(cls, values):
        if not values.get("es_entre_areas"):
            return values
        values["tipo_cliente"] = "empresarial"
        values["empresa_id"] = None
        values["sucursal_id"] = None
        values["cedula_cliente"] = None
        values["nombre_cliente"] = None
        lugar = (values.get("direccion") or "").strip()
        values["empresa"] = (
            f"{NOMBRE_ENTRE_AREAS_DEPORTES} · {lugar}" if lugar else NOMBRE_ENTRE_AREAS_DEPORTES
        )
        publico = (values.get("tipo_publico") or "").strip()
        if publico not in TIPOS_PUBLICO_ENTRE_AREAS:
            raise ValueError(
                "Tipo de público inválido. Opciones: Infantil, Juvenil, Adultos, "
                "Adulto mayor, Familiar / Mixto"
            )
        asistentes = values.get("asistentes_aprox")
        if asistentes:
            values["cantidad_personas"] = asistentes
        elif not values.get("cantidad_personas"):
            values["cantidad_personas"] = 0
        if not (values.get("ciudad") or "").strip():
            values["ciudad"] = "Ibagué"
        return values

    @root_validator(skip_on_failure=True)
    def solicitante_segun_tipo(cls, values):
        if values.get("es_entre_areas"):
            return values
        tipo = values.get("tipo_cliente") or "empresarial"
        if tipo in TIPOS_CLIENTE_PERSONA:
            if not values.get("cedula_cliente"):
                raise ValueError("La cédula es obligatoria")
            if not values.get("nombre_cliente"):
                raise ValueError("El nombre completo es obligatorio")
            values["empresa"] = values["nombre_cliente"]
            values["empresa_id"] = None
            values["sucursal_id"] = None
            return values
        if not values.get("empresa"):
            raise ValueError("Campo obligatorio")
        values["cedula_cliente"] = None
        values["nombre_cliente"] = None
        return values

    @root_validator(skip_on_failure=True)
    def contacto_obligatorio_si_no_catalogo(cls, values):
        tipo = values.get("tipo_cliente") or "empresarial"
        puede_autocompletar = tipo == "empresarial" and values.get("empresa_id")
        if puede_autocompletar:
            return values
        if not values.get("ciudad"):
            raise ValueError("Falta el municipio")
        if not values.get("direccion"):
            raise ValueError("Falta la dirección")
        if not values.get("contacto"):
            raise ValueError("Falta la persona de contacto")
        if not values.get("telefono_email"):
            raise ValueError("Falta el teléfono o email")
        return values


class SolicitudCreate(SolicitudCampos):
    # Si es True, al crear la solicitud se actualizan ubicación y contacto
    # de la empresa o sucursal seleccionada. No se persiste en la solicitud.
    actualizar_datos_empresa: bool = False

    @validator("fecha_evento")
    def fecha_no_pasada(cls, v):
        hoy = datetime.now(ZoneInfo("America/Bogota")).date()
        if date.fromisoformat(v) < hoy:
            raise ValueError("La fecha del evento no puede ser anterior a hoy")
        return v


class SolicitudCorreccion(SolicitudCampos):
    """Campos editables al corregir o solucionar una solicitud comercial."""
    nota: Optional[str] = None


MOTIVOS_DESASIGNACION = (
    "Incapacidad",
    "Permiso",
    "Reasignación a otro evento",
    "Otro",
)


class DesasignarRecreadorRequest(BaseModel):
    recreador_id: int
    motivo: str
    detalle_motivo: Optional[str] = None

    @validator("motivo")
    def motivo_obligatorio(cls, v):
        texto = "" if v is None else str(v).strip()
        if not texto:
            raise ValueError("El motivo es obligatorio")
        if texto not in MOTIVOS_DESASIGNACION:
            raise ValueError(
                "Motivo inválido. Opciones: Incapacidad, Permiso, "
                "Reasignación a otro evento, Otro"
            )
        return texto

    @validator("detalle_motivo", pre=True)
    def detalle_limpio(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @root_validator(skip_on_failure=True)
    def detalle_si_otro(cls, values):
        if values.get("motivo") == "Otro" and not values.get("detalle_motivo"):
            raise ValueError("El detalle es obligatorio cuando el motivo es Otro")
        return values


class MotivoRequest(BaseModel):
    motivo: str

    @validator("motivo")
    def motivo_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("El motivo es obligatorio")
        return str(v).strip()


def _texto_reprogramacion(valor, mensaje: str) -> str:
    texto = "" if valor is None else str(valor).strip()
    if not texto or texto == "0":
        raise ValueError(mensaje)
    return texto


class ReprogramacionRequest(BaseModel):
    fecha_evento: str
    hora_inicio: str
    hora_fin: str
    tipo_servicio: str
    motivo: str

    @validator("motivo")
    def motivo_obligatorio(cls, v):
        return _texto_reprogramacion(v, "El motivo de la reprogramación es obligatorio")

    @validator("fecha_evento")
    def fecha_valida(cls, v):
        texto = _texto_reprogramacion(v, "La nueva fecha es obligatoria")
        try:
            return date.fromisoformat(texto[:10] if len(texto) >= 10 else texto).isoformat()
        except ValueError as exc:
            raise ValueError("La fecha del evento no es válida") from exc

    @validator("hora_inicio", "hora_fin")
    def hora_valida(cls, v):
        texto = _texto_reprogramacion(v, "La hora de inicio y la hora de fin son obligatorias")
        parsed = None
        for fmt in ("%H:%M", "%H:%M:%S"):
            try:
                parsed = datetime.strptime(texto, fmt)
                break
            except ValueError:
                continue
        if parsed is None:
            raise ValueError("La hora debe tener formato HH:MM")
        return parsed.strftime("%H:%M")

    @validator("tipo_servicio")
    def actividad_obligatoria(cls, v):
        texto = " ".join(_texto_reprogramacion(v, "La nueva actividad es obligatoria").split())
        if not texto or texto == "0":
            raise ValueError("La nueva actividad es obligatoria")
        return texto

    @root_validator(skip_on_failure=True)
    def horario_con_duracion(cls, values):
        inicio = values.get("hora_inicio")
        fin = values.get("hora_fin")
        if inicio and fin and fin <= inicio:
            raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values


class ReprogramacionOut(BaseModel):
    id: int
    solicitud_id: int
    version: int
    fecha_evento_anterior: Optional[str] = None
    hora_inicio_anterior: Optional[str] = None
    hora_fin_anterior: Optional[str] = None
    tipo_servicio_anterior: Optional[str] = None
    fecha_evento_nueva: Optional[str] = None
    hora_inicio_nueva: Optional[str] = None
    hora_fin_nueva: Optional[str] = None
    tipo_servicio_nueva: Optional[str] = None
    recreadores_anteriores: Optional[str] = None
    horas_anteriores: Optional[str] = None
    estado_anterior: Optional[str] = None
    solicitado_por_id: Optional[int] = None
    solicitado_por_nombre: Optional[str] = None
    motivo: Optional[str] = None
    estado_circuito: Optional[str] = None
    motivo_rechazo: Optional[str] = None
    rechazado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None
    decidido_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class HoraExtraClasificadaIn(BaseModel):
    """Exceso de horas que el admin clasifica al programar, por recreador."""
    recreador_id: int
    tipo: str
    horas: float

    @validator("tipo")
    def tipo_valido(cls, v):
        if v not in TIPOS_HORA_EXTRA_CLASIFICADA:
            raise ValueError(f"Tipo inválido. Opciones: {TIPOS_HORA_EXTRA_CLASIFICADA}")
        return v

    @validator("horas")
    def horas_positivas(cls, v):
        if v is None or v <= 0:
            raise ValueError("Las horas clasificadas deben ser mayores a 0")
        return v


def _hora_opcional(valor):
    if valor is None or str(valor).strip() == "":
        return None
    texto = str(valor).strip()
    parsed = None
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            parsed = datetime.strptime(texto, fmt)
            break
        except ValueError:
            continue
    if parsed is None:
        raise ValueError("La hora debe tener formato HH:MM")
    return parsed.strftime("%H:%M")


class ReprogramacionAprobarRecreacion(BaseModel):
    recreador_ids: List[int]
    tipo_hora_extra: Optional[str] = None
    horas_extra: Optional[List[HoraExtraClasificadaIn]] = None
    hora_inicio_recreador: Optional[str] = None
    hora_fin_recreador: Optional[str] = None
    motivo_cambio_horario: Optional[str] = None

    @validator("recreador_ids")
    def al_menos_uno(cls, v):
        if not v:
            raise ValueError("Debes asignar al menos un recreador")
        return v

    @validator("hora_inicio_recreador", "hora_fin_recreador")
    def hora_opcional_valida(cls, v):
        return _hora_opcional(v)

    @validator("motivo_cambio_horario")
    def motivo_horario_limpio(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @root_validator(skip_on_failure=True)
    def horario_asignacion_coherente(cls, values):
        inicio = values.get("hora_inicio_recreador")
        fin = values.get("hora_fin_recreador")
        if (inicio and not fin) or (fin and not inicio):
            raise ValueError("Indica hora de inicio y hora de fin para ajustar el horario")
        if inicio and fin and fin <= inicio:
            raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values


class HoraExtraClasificadaOut(BaseModel):
    recreador_id: int
    tipo: str
    horas: float

    class Config:
        from_attributes = True


class SolicitudResponse(BaseModel):
    id: int
    empresa: str
    fecha_evento: str
    hora_inicio: str
    hora_fin: str
    hora_inicio_recreador: Optional[str] = None
    hora_fin_recreador: Optional[str] = None
    ciudad: str
    direccion: str
    cantidad_recreadores: int
    cantidad_personas: int
    tipo_publico: str
    tipo_servicio: str
    contacto: str
    telefono_email: str
    telefono_email_2: Optional[str] = None
    observaciones: Optional[str] = None
    observacion_final: Optional[str] = None
    fecha_finalizacion: Optional[datetime] = None
    estado: str
    tipo_hora_extra: Optional[str] = None
    # Clasificación del origen (ver models/solicitud.py)
    categoria_origen: Optional[str] = None
    categoria_origen_motivo: Optional[str] = None
    categoria_revisada: bool = False
    gestor_id: Optional[int] = None
    motivo_devolucion: Optional[str] = None
    fecha_entrada_validacion: Optional[datetime] = None
    fecha_validacion_comercial: Optional[datetime] = None
    veces_devuelta: int = 0
    aprobada_primer_intento: Optional[bool] = None
    motivo_reprogramacion: Optional[str] = None
    motivo_congelacion: Optional[str] = None
    estado_previo_cancelacion: Optional[str] = None
    motivo_cancelacion: Optional[str] = None
    cancelacion_solicitada_por_id: Optional[int] = None
    cancelacion_solicitada_por_nombre: Optional[str] = None
    fecha_solicitud_cancelacion: Optional[datetime] = None
    motivo_rechazo_cancelacion: Optional[str] = None
    empresa_id: Optional[int] = None
    sucursal_id: Optional[int] = None
    tipo_cliente: Optional[str] = "empresarial"
    cedula_cliente: Optional[str] = None
    nombre_cliente: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    lote_id: Optional[int] = None
    lote_codigo: Optional[str] = None
    origen_publico: Optional[bool] = False
    enlace_publico_id: Optional[int] = None
    solicitante_externo_nombre: Optional[str] = None
    solicitante_externo_area: Optional[str] = None
    es_entre_areas: bool = False
    area_solicitante: Optional[str] = None
    asistentes_aprox: Optional[int] = None
    reprogramaciones: List[ReprogramacionOut] = []
    user_id: int
    user_username: Optional[str] = None
    user_full_name: Optional[str] = None
    user_empresa: Optional[str] = None
    user_email: Optional[str] = None
    user_cargo: Optional[str] = None
    # permiso | turismo | municipio | None. Lo usa el calendario; no altera el flujo.
    origen_calendario: Optional[str] = None
    recreador_id: Optional[int] = None
    recreador_username: Optional[str] = None
    recreador_full_name: Optional[str] = None
    # Lista completa de recreadores asignados
    recreadores_asignados: List[RecreadorInfo] = []
    recreadores_asignados_count: int = 0
    recreadores_faltantes: int = 0
    alerta_sin_recreador: bool = False
    alerta_sin_recreador_motivo: Optional[str] = None
    alerta_sin_recreador_en: Optional[datetime] = None
    # Exceso de horas clasificado por recreador (tipo y cantidad)
    horas_extra_clasificadas: List[HoraExtraClasificadaOut] = []
    created_at: datetime

    class Config:
        from_attributes = True


class KpisSolicitudes(BaseModel):
    """Conteos de las tarjetas del dashboard, calculados en SQL."""
    pendientes: int = 0
    programadas: int = 0
    por_corregir: int = 0
    finalizadas_semana: int = 0
    finalizadas_total: int = 0
    administrativas: int = 0
    reprogramaciones_por_aprobar: int = 0
    cancelaciones_por_aprobar: int = 0
    canceladas: int = 0
    alertas_sin_recreador: int = 0
    semana_desde: Optional[str] = None
    semana_hasta: Optional[str] = None


class PaginaSolicitudes(BaseModel):
    """Envelope del listado paginado en servidor."""
    items: List[SolicitudResponse]
    total: int
    page: int
    page_size: int
    pages: int
    total_pages: int = 0
    kpis: Optional[KpisSolicitudes] = None


class ResumenSolicitudes(BaseModel):
    """Conteos agregados para los contadores del dashboard."""
    total: int
    por_estado: Dict[str, int]
    finalizadas_semana: int
    semana_desde: str
    semana_hasta: str
    # Cuántas quedan fuera por estar clasificadas como administrativas (para que
    # el filtro nunca oculte datos en silencio).
    administrativas: int = 0
    pendientes: int = 0
    programadas: int = 0
    por_corregir: int = 0
    finalizadas_total: int = 0
    reprogramaciones_por_aprobar: int = 0
    cancelaciones_por_aprobar: int = 0
    canceladas: int = 0
    alertas_sin_recreador: int = 0


class ConflictoHorario(BaseModel):
    solicitud_id: int
    empresa: str
    hora_inicio: str
    hora_fin: str


class ValidacionRecreador(BaseModel):
    id: int
    nombre: str
    horas_semana: float      # horas ya programadas esa semana (sin contar esta solicitud)
    horas_nuevas: float      # horas que aporta esta solicitud
    total: float
    excede_limite: bool
    exceso_horas: float = 0.0   # cuántas horas sobran sobre el límite (para clasificarlas)
    conflictos: List[ConflictoHorario] = []


class ValidacionAsignacion(BaseModel):
    """Resultado de validar una asignación de recreadores en el servidor."""
    solicitud_id: int
    semana_desde: str
    semana_hasta: str
    limite_horas: int
    recreadores: List[ValidacionRecreador]
    hay_exceso: bool
    hay_conflicto: bool


class FinalizarRequest(BaseModel):
    observacion: Optional[str] = ""


class SolicitudUpdate(BaseModel):
    estado: str
    recreador_ids: Optional[List[int]] = None   # lista de recreadores (reemplaza recreador_id)
    tipo_hora_extra: Optional[str] = None       # legado: un solo tipo para toda la solicitud
    # Clasificación del exceso por recreador: [{recreador_id, tipo, horas}]
    horas_extra: Optional[List[HoraExtraClasificadaIn]] = None
    motivo: Optional[str] = None
    hora_inicio_recreador: Optional[str] = None
    hora_fin_recreador: Optional[str] = None
    motivo_cambio_horario: Optional[str] = None

    @validator("estado")
    def estado_valido(cls, v):
        if v not in ESTADOS_VALIDOS:
            raise ValueError(f"Estado inválido. Opciones: {ESTADOS_VALIDOS}")
        return v

    @validator("hora_inicio_recreador", "hora_fin_recreador")
    def hora_recreador_opcional_valida(cls, v):
        return _hora_opcional(v)

    @validator("motivo_cambio_horario")
    def motivo_horario_limpio(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @root_validator(skip_on_failure=True)
    def horario_asignacion_coherente(cls, values):
        inicio = values.get("hora_inicio_recreador")
        fin = values.get("hora_fin_recreador")
        if (inicio and not fin) or (fin and not inicio):
            raise ValueError("Indica hora de inicio y hora de fin para ajustar el horario")
        if inicio and fin and fin <= inicio:
            raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values
