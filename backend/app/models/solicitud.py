from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Table, Boolean, false, UniqueConstraint, Float, Index,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


# Tabla asociativa muchos-a-muchos solicitud ↔ recreador
solicitud_recreadores = Table(
    "solicitud_recreadores",
    Base.metadata,
    Column("solicitud_id", Integer, ForeignKey("solicitudes.id"), primary_key=True),
    Column("recreador_id", Integer, ForeignKey("users.id"),       primary_key=True),
)


class Solicitud(Base):
    __tablename__ = "solicitudes"
    __table_args__ = (
        Index("idx_solicitudes_user_id", "user_id"),
        Index("idx_solicitudes_recreador_id", "recreador_id"),
        Index("idx_solicitudes_cat_estado_fecha", "categoria_origen", "estado", "fecha_evento"),
        Index("idx_solicitudes_created_at", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    empresa = Column(String, nullable=False)
    fecha_evento = Column(String, nullable=False)
    hora_inicio = Column(String, nullable=False)
    hora_fin = Column(String, nullable=False)
    # Jornada operativa del recreador. NULL = hereda hora_inicio/hora_fin del
    # evento pactado con el cliente. Recreación puede ampliarla o reducirla
    # al asignar sin alterar el horario comercial.
    hora_inicio_recreador = Column(String(10), nullable=True)
    hora_fin_recreador = Column(String(10), nullable=True)
    tipo_hora_extra = Column(String, nullable=True)
    ciudad = Column(String, nullable=False)
    direccion = Column(String, nullable=False)
    cantidad_recreadores = Column(Integer, nullable=False)
    cantidad_personas = Column(Integer, nullable=False)
    tipo_publico = Column(String, nullable=False)
    tipo_servicio = Column(String, nullable=False)
    contacto = Column(String, nullable=False)
    telefono_email = Column(String, nullable=False)
    telefono_email_2 = Column(String, nullable=True)
    observaciones = Column(Text, nullable=True)
    observacion_final = Column(Text, nullable=True)
    fecha_finalizacion = Column(DateTime(timezone=True), nullable=True)
    estado = Column(String, default="pendiente")
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    recreador_id = Column(Integer, ForeignKey("users.id"), nullable=True)  # primario
    # Clasificación del origen de la solicitud (ortogonal al flujo de `estado`).
    # La migración del cronograma desde Excel insertó tareas administrativas
    # mezcladas con eventos reales; esto permite excluirlas de las vistas sin
    # borrar ni reescribir ninguna fila.
    #   categoria_origen: 'real' | 'administrativo' | 'dudoso' | NULL (sin clasificar)
    #   categoria_origen_motivo: regla que la clasificó, para trazabilidad
    #   categoria_revisada: un humano confirmó/corrigió la clasificación
    categoria_origen = Column(String, nullable=True, index=True)
    categoria_origen_motivo = Column(String, nullable=True)
    categoria_revisada = Column(Boolean, default=False, server_default=false())
    # Trazabilidad del flujo comercial (validación del Gestor y devoluciones).
    gestor_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    motivo_devolucion = Column(Text, nullable=True)
    fecha_entrada_validacion = Column(DateTime(timezone=True), nullable=True)
    fecha_validacion_comercial = Column(DateTime(timezone=True), nullable=True)
    veces_devuelta = Column(Integer, default=0, server_default="0")
    aprobada_primer_intento = Column(Boolean, nullable=True)
    motivo_reprogramacion = Column(Text, nullable=True)
    motivo_congelacion = Column(Text, nullable=True)
    # Circuito de cancelación: se guarda el estado exacto para restaurarlo
    # si Recreación rechaza. Las columnas son nullable para no romper
    # instalaciones existentes (migración idempotente al arrancar).
    estado_previo_cancelacion = Column(String, nullable=True)
    motivo_cancelacion = Column(Text, nullable=True)
    cancelacion_solicitada_por_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    fecha_solicitud_cancelacion = Column(DateTime(timezone=True), nullable=True)
    motivo_rechazo_cancelacion = Column(Text, nullable=True)
    # Sede usada al radicar: empresa registrada y, si aplica, una sucursal.
    # Nullable para no romper solicitudes históricas ni el resto de flujos.
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=True, index=True)
    sucursal_id = Column(Integer, ForeignKey("empresa_sucursales.id"), nullable=True, index=True)
    # Tipo de solicitante: empresarial (flujo actual) | afiliado | particular.
    # Afiliado y particular los radica el equipo administrador de Recreación, sin empresa.
    tipo_cliente = Column(String, nullable=False, default="empresarial", server_default="empresarial")
    cedula_cliente = Column(String, nullable=True)
    nombre_cliente = Column(String, nullable=True)
    latitud = Column(Float, nullable=True)
    longitud = Column(Float, nullable=True)
    # Lote de solicitud masiva. Nullable para no romper las solicitudes históricas.
    lote_id = Column(Integer, ForeignKey("lotes_solicitud.id"), nullable=True, index=True)
    # Origen por enlace temporal público. Nullable / default False para no
    # romper solicitudes históricas ni el resto de flujos.
    origen_publico = Column(Boolean, default=False, server_default=false())
    enlace_publico_id = Column(Integer, ForeignKey("enlaces_publicos.id"), nullable=True, index=True)
    solicitante_externo_nombre = Column(String, nullable=True)
    solicitante_externo_area = Column(String, nullable=True)
    # Alerta urgente: el último recreador fue desasignado y el evento volvió
    # a "Por programar". Se limpia sola al reasignar al menos un recreador.
    alerta_sin_recreador = Column(Boolean, nullable=False, default=False, server_default=false())
    alerta_sin_recreador_motivo = Column(Text, nullable=True)
    alerta_sin_recreador_en = Column(DateTime(timezone=True), nullable=True)
    # Modalidad interna entre áreas de Comfenalco. Nullable / default False
    # para no romper solicitudes históricas ni el resto de flujos.
    es_entre_areas = Column(Boolean, nullable=False, default=False, server_default=false())
    area_solicitante = Column(String, nullable=True, index=True)
    asistentes_aprox = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Relación many-to-many con todos los recreadores asignados
    recreadores = relationship(
        "User",
        secondary=solicitud_recreadores,
        primaryjoin="Solicitud.id == solicitud_recreadores.c.solicitud_id",
        secondaryjoin="solicitud_recreadores.c.recreador_id == User.id",
        # "selectin" carga la relación con una consulta IN extra en vez de un JOIN
        # que multiplica filas: con miles de solicitudes el JOIN era el principal
        # costo del listado.
        lazy="selectin",
    )

    # Clasificación manual del exceso de horas por recreador (ver HorasExtraClasificada)
    horas_extra_clasificadas = relationship(
        "HorasExtraClasificada",
        primaryjoin="Solicitud.id == HorasExtraClasificada.solicitud_id",
        foreign_keys="HorasExtraClasificada.solicitud_id",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="HorasExtraClasificada.id",
    )

    eventos = relationship(
        "SolicitudEvento",
        primaryjoin="Solicitud.id == SolicitudEvento.solicitud_id",
        foreign_keys="SolicitudEvento.solicitud_id",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="SolicitudEvento.id",
    )

    reprogramaciones = relationship(
        "SolicitudReprogramacion",
        primaryjoin="Solicitud.id == SolicitudReprogramacion.solicitud_id",
        foreign_keys="SolicitudReprogramacion.solicitud_id",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="SolicitudReprogramacion.id",
    )


class SolicitudEvento(Base):
    """Historial de radicación, validación y devoluciones de una solicitud."""

    __tablename__ = "solicitud_eventos"

    id = Column(Integer, primary_key=True, index=True)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    accion = Column(String, nullable=False)
    estado_anterior = Column(String, nullable=True)
    estado_nuevo = Column(String, nullable=True)
    motivo = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SolicitudReprogramacion(Base):
    """Snapshot versionado de una reprogramación: antes vs. después."""

    __tablename__ = "solicitud_reprogramaciones"

    id = Column(Integer, primary_key=True, index=True)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=False, index=True)
    version = Column(Integer, nullable=False, default=1)
    fecha_evento_anterior = Column(String, nullable=True)
    hora_inicio_anterior = Column(String, nullable=True)
    hora_fin_anterior = Column(String, nullable=True)
    tipo_servicio_anterior = Column(String, nullable=True)
    fecha_evento_nueva = Column(String, nullable=True)
    hora_inicio_nueva = Column(String, nullable=True)
    hora_fin_nueva = Column(String, nullable=True)
    tipo_servicio_nueva = Column(String, nullable=True)
    recreadores_anteriores = Column(Text, nullable=True)
    horas_anteriores = Column(Text, nullable=True)
    estado_anterior = Column(String, nullable=True)
    solicitado_por_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    motivo = Column(Text, nullable=True)
    estado_circuito = Column(String, nullable=True)
    motivo_rechazo = Column(Text, nullable=True)
    rechazado_por_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    decidido_at = Column(DateTime(timezone=True), nullable=True)


class SolicitudHistorial(Base):
    """Bitácora inmutable del ciclo de vida de una solicitud.

    Cada fila es un hecho ya ocurrido: no se actualiza ni se borra desde la API.
    `usuario_nombre` y `usuario_rol` se copian al escribir para que el historial
    siga siendo legible aunque el usuario cambie de cargo o se desactive.
    """

    __tablename__ = "solicitud_historial"

    id = Column(Integer, primary_key=True, index=True)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=False, index=True)
    accion = Column(String, nullable=False)
    usuario_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    usuario_nombre = Column(String, nullable=True)
    usuario_rol = Column(String, nullable=True)
    estado_anterior = Column(String, nullable=True)
    estado_nuevo = Column(String, nullable=True)
    motivo = Column(Text, nullable=True)
    cambios_json = Column(Text, nullable=True)
    resumen = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, index=True)


class SolicitudIdempotencia(Base):
    """Clave de envío para no duplicar radicaciones por doble clic o reintento."""

    __tablename__ = "solicitud_idempotencia"
    __table_args__ = (UniqueConstraint("user_id", "clave", name="uq_solicitud_idempotencia_user_clave"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    clave = Column(String, nullable=False)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
