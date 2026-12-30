"""Migraciones ligeras y portables (SQLite / PostgreSQL).

El arranque anterior ejecutaba una lista de `ALTER TABLE ... BOOLEAN DEFAULT 0`
dentro de un `try/except: pass`: en PostgreSQL esa sintaxis es inválida, el error
se descartaba en silencio y la columna nunca se creaba (`create_all` tampoco
altera tablas existentes). Aquí las columnas se comprueban antes con el
inspector de SQLAlchemy, el DDL se genera según el dialecto y todo lo que se
salta o falla queda registrado en el log.

No sustituye a Alembic (que ya está en requirements pero sin usar): es la red de
seguridad para que un despliegue existente no se quede sin columnas nuevas.
"""
import logging

from sqlalchemy import inspect, text

logger = logging.getLogger("comfenalco.migraciones")


# (tabla, columna, tipo SQLite, tipo PostgreSQL)
_COLUMNAS = [
    ("users", "is_promotor", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "is_super_admin", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "cargo", "TEXT", "TEXT"),
    ("users", "is_cotizador", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "is_gestor", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "is_jefe_mercadeo", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "is_solicitante_area", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("users", "gestor_id", "INTEGER", "INTEGER"),
    ("users", "token_version", "INTEGER NOT NULL DEFAULT 1", "INTEGER NOT NULL DEFAULT 1"),
    ("mcp_audit_logs", "token_id", "INTEGER", "INTEGER"),
    ("mcp_audit_logs", "role", "VARCHAR", "VARCHAR"),
    ("mcp_audit_logs", "user_id", "INTEGER", "INTEGER"),
    ("solicitudes", "categoria_origen", "VARCHAR", "VARCHAR"),
    ("solicitudes", "categoria_origen_motivo", "VARCHAR", "VARCHAR"),
    ("solicitudes", "categoria_revisada", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("solicitudes", "gestor_id", "INTEGER", "INTEGER"),
    ("solicitudes", "motivo_devolucion", "TEXT", "TEXT"),
    ("solicitudes", "fecha_entrada_validacion", "DATETIME", "TIMESTAMPTZ"),
    ("solicitudes", "fecha_validacion_comercial", "DATETIME", "TIMESTAMPTZ"),
    ("solicitudes", "veces_devuelta", "INTEGER DEFAULT 0", "INTEGER DEFAULT 0"),
    ("solicitudes", "aprobada_primer_intento", "BOOLEAN", "BOOLEAN"),
    ("solicitudes", "motivo_reprogramacion", "TEXT", "TEXT"),
    ("solicitudes", "motivo_congelacion", "TEXT", "TEXT"),
    ("empresas", "direccion", "TEXT", "TEXT"),
    ("empresas", "municipio", "TEXT", "TEXT"),
    ("empresas", "persona_contacto", "TEXT", "TEXT"),
    ("empresas", "celular", "TEXT", "TEXT"),
    ("empresas", "observacion", "TEXT", "TEXT"),
    ("solicitudes", "empresa_id", "INTEGER", "INTEGER"),
    ("solicitudes", "sucursal_id", "INTEGER", "INTEGER"),
    ("empresas", "latitud", "FLOAT", "DOUBLE PRECISION"),
    ("empresas", "longitud", "FLOAT", "DOUBLE PRECISION"),
    ("empresa_sucursales", "latitud", "FLOAT", "DOUBLE PRECISION"),
    ("empresa_sucursales", "longitud", "FLOAT", "DOUBLE PRECISION"),
    ("solicitudes", "latitud", "FLOAT", "DOUBLE PRECISION"),
    ("solicitudes", "longitud", "FLOAT", "DOUBLE PRECISION"),
    ("solicitudes", "hora_inicio_recreador", "VARCHAR(10)", "VARCHAR(10)"),
    ("solicitudes", "hora_fin_recreador", "VARCHAR(10)", "VARCHAR(10)"),
    ("solicitudes", "estado_previo_cancelacion", "VARCHAR", "VARCHAR"),
    ("solicitudes", "motivo_cancelacion", "TEXT", "TEXT"),
    ("solicitudes", "cancelacion_solicitada_por_id", "INTEGER", "INTEGER"),
    ("solicitudes", "fecha_solicitud_cancelacion", "DATETIME", "TIMESTAMPTZ"),
    ("solicitudes", "motivo_rechazo_cancelacion", "TEXT", "TEXT"),
    ("solicitudes", "tipo_cliente", "VARCHAR DEFAULT 'empresarial'", "VARCHAR DEFAULT 'empresarial'"),
    ("solicitudes", "cedula_cliente", "VARCHAR", "VARCHAR"),
    ("solicitudes", "nombre_cliente", "VARCHAR", "VARCHAR"),
    ("solicitudes", "lote_id", "INTEGER", "INTEGER"),
    ("solicitudes", "origen_publico", "BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE"),
    ("solicitudes", "enlace_publico_id", "INTEGER", "INTEGER"),
    ("solicitudes", "solicitante_externo_nombre", "VARCHAR", "VARCHAR"),
    ("solicitudes", "solicitante_externo_area", "VARCHAR", "VARCHAR"),
    ("solicitudes", "alerta_sin_recreador", "BOOLEAN NOT NULL DEFAULT 0", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("solicitudes", "alerta_sin_recreador_motivo", "TEXT", "TEXT"),
    ("solicitudes", "alerta_sin_recreador_en", "DATETIME", "TIMESTAMPTZ"),
    ("solicitudes", "es_entre_areas", "BOOLEAN NOT NULL DEFAULT 0", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("solicitudes", "area_solicitante", "VARCHAR", "VARCHAR"),
    ("solicitudes", "asistentes_aprox", "INTEGER", "INTEGER"),
]

_INDICES = [
    ("ix_solicitudes_categoria_origen", "solicitudes", "categoria_origen"),
    ("ix_users_gestor_id", "users", "gestor_id"),
    ("ix_solicitudes_gestor_id", "solicitudes", "gestor_id"),
    ("ix_solicitudes_empresa_id", "solicitudes", "empresa_id"),
    ("ix_solicitudes_sucursal_id", "solicitudes", "sucursal_id"),
    ("ix_solicitudes_cancelacion_solicitada_por_id", "solicitudes", "cancelacion_solicitada_por_id"),
    ("ix_empresa_sucursales_empresa_id", "empresa_sucursales", "empresa_id"),
    ("idx_solicitudes_user_id", "solicitudes", "user_id"),
    ("idx_solicitudes_recreador_id", "solicitudes", "recreador_id"),
    ("idx_solicitudes_created_at", "solicitudes", "created_at"),
    ("ix_solicitudes_lote_id", "solicitudes", "lote_id"),
    ("ix_solicitudes_area_solicitante", "solicitudes", "area_solicitante"),
    ("ix_solicitudes_enlace_publico_id", "solicitudes", "enlace_publico_id"),
    ("ix_solicitudes_origen_publico", "solicitudes", "origen_publico"),
    ("ix_solicitudes_alerta_sin_recreador", "solicitudes", "alerta_sin_recreador"),
]

# Índices compuestos: (nombre, tabla, columnas SQL)
_INDICES_COMPUESTOS = [
    ("idx_solicitudes_cat_estado_fecha", "solicitudes", "categoria_origen, estado, fecha_evento"),
]


def _tipo_para(dialecto: str, sqlite_tipo: str, postgres_tipo: str) -> str:
    return postgres_tipo if dialecto.startswith("postgres") else sqlite_tipo


def _ddl_reprogramaciones(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS solicitud_reprogramaciones (
            id SERIAL PRIMARY KEY,
            solicitud_id INTEGER NOT NULL REFERENCES solicitudes(id),
            version INTEGER NOT NULL DEFAULT 1,
            fecha_evento_anterior VARCHAR,
            hora_inicio_anterior VARCHAR,
            hora_fin_anterior VARCHAR,
            tipo_servicio_anterior VARCHAR,
            fecha_evento_nueva VARCHAR,
            hora_inicio_nueva VARCHAR,
            hora_fin_nueva VARCHAR,
            tipo_servicio_nueva VARCHAR,
            recreadores_anteriores TEXT,
            horas_anteriores TEXT,
            estado_anterior VARCHAR,
            solicitado_por_id INTEGER REFERENCES users(id),
            motivo TEXT,
            estado_circuito VARCHAR,
            motivo_rechazo TEXT,
            rechazado_por_id INTEGER REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            decidido_at TIMESTAMPTZ
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS solicitud_reprogramaciones (
        id INTEGER PRIMARY KEY,
        solicitud_id INTEGER NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        fecha_evento_anterior VARCHAR,
        hora_inicio_anterior VARCHAR,
        hora_fin_anterior VARCHAR,
        tipo_servicio_anterior VARCHAR,
        fecha_evento_nueva VARCHAR,
        hora_inicio_nueva VARCHAR,
        hora_fin_nueva VARCHAR,
        tipo_servicio_nueva VARCHAR,
        recreadores_anteriores TEXT,
        horas_anteriores TEXT,
        estado_anterior VARCHAR,
        solicitado_por_id INTEGER,
        motivo TEXT,
        estado_circuito VARCHAR,
        motivo_rechazo TEXT,
        rechazado_por_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        decidido_at DATETIME
    )
    """


def _ddl_eventos(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS solicitud_eventos (
            id SERIAL PRIMARY KEY,
            solicitud_id INTEGER NOT NULL REFERENCES solicitudes(id),
            actor_id INTEGER REFERENCES users(id),
            accion VARCHAR NOT NULL,
            estado_anterior VARCHAR,
            estado_nuevo VARCHAR,
            motivo TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS solicitud_eventos (
        id INTEGER PRIMARY KEY,
        solicitud_id INTEGER NOT NULL,
        actor_id INTEGER,
        accion VARCHAR NOT NULL,
        estado_anterior VARCHAR,
        estado_nuevo VARCHAR,
        motivo TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_empresa_sucursales(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS empresa_sucursales (
            id SERIAL PRIMARY KEY,
            empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
            direccion VARCHAR NOT NULL,
            municipio VARCHAR NOT NULL,
            persona_contacto VARCHAR NOT NULL,
            celular VARCHAR NOT NULL,
            activa BOOLEAN NOT NULL DEFAULT TRUE,
            latitud DOUBLE PRECISION,
            longitud DOUBLE PRECISION,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS empresa_sucursales (
        id INTEGER PRIMARY KEY,
        empresa_id INTEGER NOT NULL,
        direccion VARCHAR NOT NULL,
        municipio VARCHAR NOT NULL,
        persona_contacto VARCHAR NOT NULL,
        celular VARCHAR NOT NULL,
        activa BOOLEAN NOT NULL DEFAULT 1,
        latitud FLOAT,
        longitud FLOAT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_mcp_audit_logs(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS mcp_audit_logs (
            id SERIAL PRIMARY KEY,
            tool_name VARCHAR NOT NULL,
            arguments_json TEXT,
            status VARCHAR NOT NULL,
            result_summary TEXT,
            actor_email VARCHAR,
            client_ip VARCHAR,
            token_id INTEGER,
            role VARCHAR,
            user_id INTEGER,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS mcp_audit_logs (
        id INTEGER PRIMARY KEY,
        tool_name VARCHAR NOT NULL,
        arguments_json TEXT,
        status VARCHAR NOT NULL,
        result_summary TEXT,
        actor_email VARCHAR,
        client_ip VARCHAR,
        token_id INTEGER,
        role VARCHAR,
        user_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_mcp_role_configs(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS mcp_role_configs (
            role VARCHAR PRIMARY KEY,
            enabled BOOLEAN NOT NULL DEFAULT FALSE,
            description TEXT,
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            updated_by INTEGER
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS mcp_role_configs (
        role VARCHAR PRIMARY KEY,
        enabled BOOLEAN NOT NULL DEFAULT 0,
        description TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_by INTEGER
    )
    """


def _ddl_mcp_tokens(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS mcp_tokens (
            id SERIAL PRIMARY KEY,
            name VARCHAR NOT NULL,
            role VARCHAR NOT NULL,
            user_id INTEGER,
            token_prefix VARCHAR NOT NULL,
            token_hash VARCHAR NOT NULL UNIQUE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_by_id INTEGER,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            last_used_at TIMESTAMPTZ,
            usage_count INTEGER NOT NULL DEFAULT 0,
            revoked_at TIMESTAMPTZ,
            expires_at TIMESTAMPTZ
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS mcp_tokens (
        id INTEGER PRIMARY KEY,
        name VARCHAR NOT NULL,
        role VARCHAR NOT NULL,
        user_id INTEGER,
        token_prefix VARCHAR NOT NULL,
        token_hash VARCHAR NOT NULL UNIQUE,
        is_active BOOLEAN NOT NULL DEFAULT 1,
        created_by_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME,
        usage_count INTEGER NOT NULL DEFAULT 0,
        revoked_at DATETIME,
        expires_at DATETIME
    )
    """


def _ddl_solicitud_historial(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS solicitud_historial (
            id SERIAL PRIMARY KEY,
            solicitud_id INTEGER NOT NULL REFERENCES solicitudes(id),
            accion VARCHAR NOT NULL,
            usuario_id INTEGER REFERENCES users(id),
            usuario_nombre VARCHAR,
            usuario_rol VARCHAR,
            estado_anterior VARCHAR,
            estado_nuevo VARCHAR,
            motivo TEXT,
            cambios_json TEXT,
            resumen TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS solicitud_historial (
        id INTEGER PRIMARY KEY,
        solicitud_id INTEGER NOT NULL,
        accion VARCHAR NOT NULL,
        usuario_id INTEGER,
        usuario_nombre VARCHAR,
        usuario_rol VARCHAR,
        estado_anterior VARCHAR,
        estado_nuevo VARCHAR,
        motivo TEXT,
        cambios_json TEXT,
        resumen TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_notificaciones(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS notificaciones (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            tipo VARCHAR(40) NOT NULL,
            titulo VARCHAR(200) NOT NULL,
            mensaje TEXT NOT NULL,
            solicitud_id INTEGER REFERENCES solicitudes(id),
            url_destino VARCHAR(400),
            leida BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS notificaciones (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        tipo VARCHAR(40) NOT NULL,
        titulo VARCHAR(200) NOT NULL,
        mensaje TEXT NOT NULL,
        solicitud_id INTEGER,
        url_destino VARCHAR(400),
        leida BOOLEAN NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_lotes_solicitud(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS lotes_solicitud (
            id SERIAL PRIMARY KEY,
            codigo VARCHAR NOT NULL UNIQUE,
            empresa_id INTEGER REFERENCES empresas(id),
            sucursal_id INTEGER REFERENCES empresa_sucursales(id),
            empresa_manual VARCHAR,
            tipo_cliente VARCHAR NOT NULL DEFAULT 'empresarial',
            tipo_servicio VARCHAR NOT NULL,
            actividad VARCHAR,
            municipio VARCHAR,
            direccion VARCHAR,
            hora_inicio_base VARCHAR,
            hora_fin_base VARCHAR,
            patron_recurrencia TEXT,
            total_fechas INTEGER NOT NULL DEFAULT 0,
            estado VARCHAR NOT NULL DEFAULT 'pendiente',
            observaciones TEXT,
            created_by INTEGER NOT NULL REFERENCES users(id),
            gestor_id INTEGER REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS lotes_solicitud (
        id INTEGER PRIMARY KEY,
        codigo VARCHAR NOT NULL UNIQUE,
        empresa_id INTEGER,
        sucursal_id INTEGER,
        empresa_manual VARCHAR,
        tipo_cliente VARCHAR NOT NULL DEFAULT 'empresarial',
        tipo_servicio VARCHAR NOT NULL,
        actividad VARCHAR,
        municipio VARCHAR,
        direccion VARCHAR,
        hora_inicio_base VARCHAR,
        hora_fin_base VARCHAR,
        patron_recurrencia TEXT,
        total_fechas INTEGER NOT NULL DEFAULT 0,
        estado VARCHAR NOT NULL DEFAULT 'pendiente',
        observaciones TEXT,
        created_by INTEGER NOT NULL,
        gestor_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_idempotencia(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS solicitud_idempotencia (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            clave VARCHAR NOT NULL,
            solicitud_id INTEGER REFERENCES solicitudes(id),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (user_id, clave)
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS solicitud_idempotencia (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        clave VARCHAR NOT NULL,
        solicitud_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (user_id, clave)
    )
    """


def _ddl_destinos_turisticos(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS destinos_turisticos (
            id SERIAL PRIMARY KEY,
            slug VARCHAR NOT NULL UNIQUE,
            nombre VARCHAR NOT NULL,
            alias TEXT,
            tipo VARCHAR NOT NULL DEFAULT 'Pasadía',
            duracion VARCHAR,
            ciudad_salida VARCHAR,
            descripcion TEXT,
            itinerario TEXT,
            incluye TEXT,
            tarifa_a DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_b DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_c DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_e DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_seguro_nino DOUBLE PRECISION NOT NULL DEFAULT 3700,
            tarifas_provisionales BOOLEAN NOT NULL DEFAULT TRUE,
            fuente_tarifas VARCHAR NOT NULL DEFAULT 'web_referencia',
            publicado BOOLEAN NOT NULL DEFAULT TRUE,
            activo BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS destinos_turisticos (
        id INTEGER PRIMARY KEY,
        slug VARCHAR NOT NULL UNIQUE,
        nombre VARCHAR NOT NULL,
        alias TEXT,
        tipo VARCHAR NOT NULL DEFAULT 'Pasadía',
        duracion VARCHAR,
        ciudad_salida VARCHAR,
        descripcion TEXT,
        itinerario TEXT,
        incluye TEXT,
        tarifa_a FLOAT NOT NULL DEFAULT 0,
        tarifa_b FLOAT NOT NULL DEFAULT 0,
        tarifa_c FLOAT NOT NULL DEFAULT 0,
        tarifa_e FLOAT NOT NULL DEFAULT 0,
        tarifa_seguro_nino FLOAT NOT NULL DEFAULT 3700,
        tarifas_provisionales BOOLEAN NOT NULL DEFAULT 1,
        fuente_tarifas VARCHAR NOT NULL DEFAULT 'web_referencia',
        publicado BOOLEAN NOT NULL DEFAULT 1,
        activo BOOLEAN NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_cotizaciones_turismo(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS cotizaciones_turismo (
            id SERIAL PRIMARY KEY,
            numero VARCHAR UNIQUE,
            destino_id INTEGER NOT NULL REFERENCES destinos_turisticos(id),
            destino_nombre VARCHAR NOT NULL,
            destino_tipo VARCHAR,
            destino_descripcion TEXT,
            destino_itinerario TEXT,
            destino_incluye TEXT,
            destino_duracion VARCHAR,
            tipo_compra VARCHAR NOT NULL,
            capacidad_bus INTEGER NOT NULL DEFAULT 40,
            total_personas INTEGER NOT NULL,
            pax_a INTEGER NOT NULL DEFAULT 0,
            pax_b INTEGER NOT NULL DEFAULT 0,
            pax_c INTEGER NOT NULL DEFAULT 0,
            pax_e INTEGER NOT NULL DEFAULT 0,
            ninos_menores_4 INTEGER NOT NULL DEFAULT 0,
            tarifa_a DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_b DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_c DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_e DOUBLE PRECISION NOT NULL DEFAULT 0,
            tarifa_seguro_nino DOUBLE PRECISION NOT NULL DEFAULT 3700,
            tarifas_provisionales BOOLEAN NOT NULL DEFAULT TRUE,
            subtotal_a DOUBLE PRECISION DEFAULT 0,
            subtotal_b DOUBLE PRECISION DEFAULT 0,
            subtotal_c DOUBLE PRECISION DEFAULT 0,
            subtotal_e DOUBLE PRECISION DEFAULT 0,
            subtotal_seguro DOUBLE PRECISION DEFAULT 0,
            total DOUBLE PRECISION DEFAULT 0,
            cliente VARCHAR NOT NULL,
            nombre_destinatario VARCHAR,
            correo_destino VARCHAR,
            envios TEXT,
            estado VARCHAR DEFAULT 'generada',
            observaciones TEXT,
            creado_por_id INTEGER NOT NULL REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS cotizaciones_turismo (
        id INTEGER PRIMARY KEY,
        numero VARCHAR UNIQUE,
        destino_id INTEGER NOT NULL,
        destino_nombre VARCHAR NOT NULL,
        destino_tipo VARCHAR,
        destino_descripcion TEXT,
        destino_itinerario TEXT,
        destino_incluye TEXT,
        destino_duracion VARCHAR,
        tipo_compra VARCHAR NOT NULL,
        capacidad_bus INTEGER NOT NULL DEFAULT 40,
        total_personas INTEGER NOT NULL,
        pax_a INTEGER NOT NULL DEFAULT 0,
        pax_b INTEGER NOT NULL DEFAULT 0,
        pax_c INTEGER NOT NULL DEFAULT 0,
        pax_e INTEGER NOT NULL DEFAULT 0,
        ninos_menores_4 INTEGER NOT NULL DEFAULT 0,
        tarifa_a FLOAT NOT NULL DEFAULT 0,
        tarifa_b FLOAT NOT NULL DEFAULT 0,
        tarifa_c FLOAT NOT NULL DEFAULT 0,
        tarifa_e FLOAT NOT NULL DEFAULT 0,
        tarifa_seguro_nino FLOAT NOT NULL DEFAULT 3700,
        tarifas_provisionales BOOLEAN NOT NULL DEFAULT 1,
        subtotal_a FLOAT DEFAULT 0,
        subtotal_b FLOAT DEFAULT 0,
        subtotal_c FLOAT DEFAULT 0,
        subtotal_e FLOAT DEFAULT 0,
        subtotal_seguro FLOAT DEFAULT 0,
        total FLOAT DEFAULT 0,
        cliente VARCHAR NOT NULL,
        nombre_destinatario VARCHAR,
        correo_destino VARCHAR,
        envios TEXT,
        estado VARCHAR DEFAULT 'generada',
        observaciones TEXT,
        creado_por_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """


def _ddl_enlaces_publicos(dialecto: str) -> str:
    if dialecto.startswith("postgres"):
        return """
        CREATE TABLE IF NOT EXISTS enlaces_publicos (
            id SERIAL PRIMARY KEY,
            token VARCHAR NOT NULL UNIQUE,
            token_hash VARCHAR NOT NULL UNIQUE,
            etiqueta VARCHAR,
            creado_por_id INTEGER NOT NULL REFERENCES users(id),
            expires_at TIMESTAMPTZ NOT NULL,
            revoked_at TIMESTAMPTZ,
            solicitudes_count INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            activo BOOLEAN NOT NULL DEFAULT TRUE
        )
        """
    return """
    CREATE TABLE IF NOT EXISTS enlaces_publicos (
        id INTEGER PRIMARY KEY,
        token VARCHAR NOT NULL UNIQUE,
        token_hash VARCHAR NOT NULL UNIQUE,
        etiqueta VARCHAR,
        creado_por_id INTEGER NOT NULL,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME,
        solicitudes_count INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        activo BOOLEAN NOT NULL DEFAULT 1
    )
    """


def aplicar_migraciones(engine) -> dict:
    """Crea las columnas/índices/tablas que falten. Devuelve un resumen de lo aplicado."""
    resumen = {"aplicadas": [], "omitidas": [], "errores": []}
    dialecto = engine.dialect.name

    inspector = inspect(engine)
    tablas = set(inspector.get_table_names())

    def columnas_de(tabla):
        try:
            return {c["name"] for c in inspector.get_columns(tabla)}
        except Exception:
            return set()

    def indices_de(tabla):
        try:
            return {i["name"] for i in inspector.get_indexes(tabla)}
        except Exception:
            return set()

    with engine.connect() as conn:
        if "enlaces_publicos" not in tablas and "users" in tablas:
            try:
                conn.execute(text(_ddl_enlaces_publicos(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("enlaces_publicos")
                logger.info("Tabla creada: enlaces_publicos")
                tablas.add("enlaces_publicos")
            except Exception as e:
                resumen["errores"].append(f"enlaces_publicos: {e}")
                logger.error("No se pudo crear enlaces_publicos: %s", e)
        elif "enlaces_publicos" in tablas:
            resumen["omitidas"].append("enlaces_publicos (ya existe)")

        if "enlaces_publicos" in tablas:
            try:
                existentes_idx = indices_de("enlaces_publicos")
            except Exception:
                existentes_idx = set()
            for nombre, columna in (
                ("ix_enlaces_publicos_token", "token"),
                ("ix_enlaces_publicos_token_hash", "token_hash"),
                ("ix_enlaces_publicos_creado_por_id", "creado_por_id"),
                ("ix_enlaces_publicos_expires_at", "expires_at"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON enlaces_publicos ({columna})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "solicitud_reprogramaciones" not in tablas and "solicitudes" in tablas:
            try:
                conn.execute(text(_ddl_reprogramaciones(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("solicitud_reprogramaciones")
                logger.info("Tabla creada: solicitud_reprogramaciones")
                tablas.add("solicitud_reprogramaciones")
            except Exception as e:
                resumen["errores"].append(f"solicitud_reprogramaciones: {e}")
                logger.error("No se pudo crear solicitud_reprogramaciones: %s", e)
        elif "solicitud_reprogramaciones" in tablas:
            resumen["omitidas"].append("solicitud_reprogramaciones (ya existe)")

        if "solicitud_reprogramaciones" in tablas:
            try:
                existentes_idx = indices_de("solicitud_reprogramaciones")
            except Exception:
                existentes_idx = set()
            if "ix_solicitud_reprogramaciones_solicitud_id" not in existentes_idx:
                try:
                    conn.execute(text(
                        "CREATE INDEX IF NOT EXISTS ix_solicitud_reprogramaciones_solicitud_id "
                        "ON solicitud_reprogramaciones (solicitud_id)"
                    ))
                    conn.commit()
                    resumen["aplicadas"].append("ix_solicitud_reprogramaciones_solicitud_id")
                except Exception as e:
                    resumen["errores"].append(f"ix_solicitud_reprogramaciones_solicitud_id: {e}")

        if "lotes_solicitud" not in tablas and "solicitudes" in tablas:
            try:
                conn.execute(text(_ddl_lotes_solicitud(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("lotes_solicitud")
                logger.info("Tabla creada: lotes_solicitud")
                tablas.add("lotes_solicitud")
            except Exception as e:
                resumen["errores"].append(f"lotes_solicitud: {e}")
                logger.error("No se pudo crear lotes_solicitud: %s", e)
        elif "lotes_solicitud" in tablas:
            resumen["omitidas"].append("lotes_solicitud (ya existe)")

        if "lotes_solicitud" in tablas:
            try:
                existentes_idx = indices_de("lotes_solicitud")
            except Exception:
                existentes_idx = set()
            for nombre, columna in (
                ("ix_lotes_solicitud_codigo", "codigo"),
                ("ix_lotes_solicitud_created_by", "created_by"),
                ("ix_lotes_solicitud_gestor_id", "gestor_id"),
                ("ix_lotes_solicitud_empresa_id", "empresa_id"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON lotes_solicitud ({columna})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "solicitud_idempotencia" not in tablas and "solicitudes" in tablas:
            try:
                conn.execute(text(_ddl_idempotencia(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("solicitud_idempotencia")
                logger.info("Tabla creada: solicitud_idempotencia")
                tablas.add("solicitud_idempotencia")
            except Exception as e:
                resumen["errores"].append(f"solicitud_idempotencia: {e}")
                logger.error("No se pudo crear solicitud_idempotencia: %s", e)
        elif "solicitud_idempotencia" in tablas:
            resumen["omitidas"].append("solicitud_idempotencia (ya existe)")

        if "notificaciones" not in tablas and "users" in tablas:
            try:
                conn.execute(text(_ddl_notificaciones(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("notificaciones")
                logger.info("Tabla creada: notificaciones")
                tablas.add("notificaciones")
            except Exception as e:
                resumen["errores"].append(f"notificaciones: {e}")
                logger.error("No se pudo crear notificaciones: %s", e)
        elif "notificaciones" in tablas:
            resumen["omitidas"].append("notificaciones (ya existe)")

        if "notificaciones" in tablas:
            try:
                existentes_idx = indices_de("notificaciones")
            except Exception:
                existentes_idx = set()
            for nombre, columnas in (
                ("ix_notificaciones_user_id", "user_id"),
                ("ix_notificaciones_solicitud_id", "solicitud_id"),
                ("ix_notificaciones_leida", "leida"),
                ("ix_notificaciones_user_id_id", "user_id, id"),
                ("ix_notificaciones_user_leida", "user_id, leida"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON notificaciones ({columnas})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "solicitud_historial" not in tablas and "solicitudes" in tablas:
            try:
                conn.execute(text(_ddl_solicitud_historial(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("solicitud_historial")
                logger.info("Tabla creada: solicitud_historial")
                tablas.add("solicitud_historial")
            except Exception as e:
                resumen["errores"].append(f"solicitud_historial: {e}")
                logger.error("No se pudo crear solicitud_historial: %s", e)
        elif "solicitud_historial" in tablas:
            resumen["omitidas"].append("solicitud_historial (ya existe)")

        if "solicitud_historial" in tablas:
            try:
                existentes_idx = indices_de("solicitud_historial")
            except Exception:
                existentes_idx = set()
            for nombre, columna in (
                ("ix_solicitud_historial_solicitud_id", "solicitud_id"),
                ("ix_solicitud_historial_created_at", "created_at"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON solicitud_historial ({columna})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "solicitud_eventos" not in tablas and "solicitudes" in tablas:
            try:
                conn.execute(text(_ddl_eventos(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("solicitud_eventos")
                logger.info("Tabla creada: solicitud_eventos")
                tablas.add("solicitud_eventos")
            except Exception as e:
                resumen["errores"].append(f"solicitud_eventos: {e}")
                logger.error("No se pudo crear solicitud_eventos: %s", e)
        elif "solicitud_eventos" in tablas:
            resumen["omitidas"].append("solicitud_eventos (ya existe)")

        if "mcp_audit_logs" not in tablas:
            try:
                conn.execute(text(_ddl_mcp_audit_logs(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("mcp_audit_logs")
                logger.info("Tabla creada: mcp_audit_logs")
                tablas.add("mcp_audit_logs")
            except Exception as e:
                resumen["errores"].append(f"mcp_audit_logs: {e}")
                logger.error("No se pudo crear mcp_audit_logs: %s", e)
        elif "mcp_audit_logs" in tablas:
            resumen["omitidas"].append("mcp_audit_logs (ya existe)")

        if "mcp_role_configs" not in tablas:
            try:
                conn.execute(text(_ddl_mcp_role_configs(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("mcp_role_configs")
                logger.info("Tabla creada: mcp_role_configs")
                tablas.add("mcp_role_configs")
            except Exception as e:
                resumen["errores"].append(f"mcp_role_configs: {e}")
                logger.error("No se pudo crear mcp_role_configs: %s", e)
        elif "mcp_role_configs" in tablas:
            resumen["omitidas"].append("mcp_role_configs (ya existe)")

        if "mcp_tokens" not in tablas:
            try:
                conn.execute(text(_ddl_mcp_tokens(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("mcp_tokens")
                logger.info("Tabla creada: mcp_tokens")
                tablas.add("mcp_tokens")
            except Exception as e:
                resumen["errores"].append(f"mcp_tokens: {e}")
                logger.error("No se pudo crear mcp_tokens: %s", e)
        elif "mcp_tokens" in tablas:
            resumen["omitidas"].append("mcp_tokens (ya existe)")

        if "destinos_turisticos" not in tablas:
            try:
                conn.execute(text(_ddl_destinos_turisticos(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("destinos_turisticos")
                logger.info("Tabla creada: destinos_turisticos")
                tablas.add("destinos_turisticos")
            except Exception as e:
                resumen["errores"].append(f"destinos_turisticos: {e}")
                logger.error("No se pudo crear destinos_turisticos: %s", e)
        elif "destinos_turisticos" in tablas:
            resumen["omitidas"].append("destinos_turisticos (ya existe)")

        if "cotizaciones_turismo" not in tablas:
            try:
                conn.execute(text(_ddl_cotizaciones_turismo(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("cotizaciones_turismo")
                logger.info("Tabla creada: cotizaciones_turismo")
                tablas.add("cotizaciones_turismo")
            except Exception as e:
                resumen["errores"].append(f"cotizaciones_turismo: {e}")
                logger.error("No se pudo crear cotizaciones_turismo: %s", e)
        elif "cotizaciones_turismo" in tablas:
            resumen["omitidas"].append("cotizaciones_turismo (ya existe)")

        if "mcp_tokens" in tablas:
            try:
                existentes_idx = indices_de("mcp_tokens")
            except Exception:
                existentes_idx = set()
            for nombre, columna in (
                ("ix_mcp_tokens_role", "role"),
                ("ix_mcp_tokens_user_id", "user_id"),
                ("ix_mcp_tokens_token_prefix", "token_prefix"),
                ("ix_mcp_tokens_token_hash", "token_hash"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON mcp_tokens ({columna})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "mcp_audit_logs" in tablas:
            try:
                existentes_idx = indices_de("mcp_audit_logs")
            except Exception:
                existentes_idx = set()
            for nombre, columna in (
                ("ix_mcp_audit_logs_tool_name", "tool_name"),
                ("ix_mcp_audit_logs_status", "status"),
                ("ix_mcp_audit_logs_created_at", "created_at"),
                ("ix_mcp_audit_logs_token_id", "token_id"),
                ("ix_mcp_audit_logs_role", "role"),
                ("ix_mcp_audit_logs_user_id", "user_id"),
            ):
                if nombre not in existentes_idx:
                    try:
                        conn.execute(text(
                            f"CREATE INDEX IF NOT EXISTS {nombre} "
                            f"ON mcp_audit_logs ({columna})"
                        ))
                        conn.commit()
                        resumen["aplicadas"].append(nombre)
                    except Exception as e:
                        resumen["errores"].append(f"{nombre}: {e}")

        if "empresa_sucursales" not in tablas and "empresas" in tablas:
            try:
                conn.execute(text(_ddl_empresa_sucursales(dialecto)))
                conn.commit()
                resumen["aplicadas"].append("empresa_sucursales")
                logger.info("Tabla creada: empresa_sucursales")
                tablas.add("empresa_sucursales")
            except Exception as e:
                resumen["errores"].append(f"empresa_sucursales: {e}")
                logger.error("No se pudo crear empresa_sucursales: %s", e)
        elif "empresa_sucursales" in tablas:
            resumen["omitidas"].append("empresa_sucursales (ya existe)")

        if "empresa_sucursales" in tablas:
            try:
                existentes_idx = indices_de("empresa_sucursales")
            except Exception:
                existentes_idx = set()
            if "ix_empresa_sucursales_empresa_id" not in existentes_idx:
                try:
                    conn.execute(text(
                        "CREATE INDEX IF NOT EXISTS ix_empresa_sucursales_empresa_id "
                        "ON empresa_sucursales (empresa_id)"
                    ))
                    conn.commit()
                    resumen["aplicadas"].append("ix_empresa_sucursales_empresa_id")
                except Exception as e:
                    resumen["errores"].append(f"ix_empresa_sucursales_empresa_id: {e}")

        if "solicitud_eventos" in tablas:
            try:
                existentes_idx = indices_de("solicitud_eventos")
            except Exception:
                existentes_idx = set()
            if "ix_solicitud_eventos_solicitud_id" not in existentes_idx:
                try:
                    conn.execute(text(
                        "CREATE INDEX IF NOT EXISTS ix_solicitud_eventos_solicitud_id "
                        "ON solicitud_eventos (solicitud_id)"
                    ))
                    conn.commit()
                    resumen["aplicadas"].append("ix_solicitud_eventos_solicitud_id")
                except Exception as e:
                    resumen["errores"].append(f"ix_solicitud_eventos_solicitud_id: {e}")

        for tabla, columna, sqlite_tipo, postgres_tipo in _COLUMNAS:
            if tabla not in tablas:
                resumen["omitidas"].append(f"{tabla}.{columna} (la tabla no existe)")
                continue
            if columna in columnas_de(tabla):
                resumen["omitidas"].append(f"{tabla}.{columna} (ya existe)")
                continue
            ddl = (
                f"ALTER TABLE {tabla} ADD COLUMN {columna} "
                f"{_tipo_para(dialecto, sqlite_tipo, postgres_tipo)}"
            )
            try:
                conn.execute(text(ddl))
                conn.commit()
                resumen["aplicadas"].append(f"{tabla}.{columna}")
                logger.info("Columna creada: %s", ddl)
            except Exception as e:  # ya no se silencia
                resumen["errores"].append(f"{tabla}.{columna}: {e}")
                logger.error("No se pudo crear %s.%s: %s", tabla, columna, e)

        inspector = inspect(engine)
        tablas = set(inspector.get_table_names())

        # token_version: comprobación explícita (PRAGMA en SQLite / inspector).
        if "users" in tablas:
            existe_tv = False
            try:
                if dialecto.startswith("sqlite"):
                    filas = conn.execute(text("PRAGMA table_info(users)")).fetchall()
                    existe_tv = any(fila[1] == "token_version" for fila in filas)
                else:
                    existe_tv = "token_version" in columnas_de("users")
            except Exception:
                existe_tv = "token_version" in columnas_de("users")
            if not existe_tv:
                ddl_tv = (
                    "ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1"
                )
                try:
                    conn.execute(text(ddl_tv))
                    conn.commit()
                    resumen["aplicadas"].append("users.token_version")
                    logger.info("Columna creada: %s", ddl_tv)
                except Exception as e:
                    resumen["errores"].append(f"users.token_version: {e}")
                    logger.error("No se pudo crear users.token_version: %s", e)
            else:
                resumen["omitidas"].append("users.token_version (ya existe)")

        inspector = inspect(engine)
        tablas = set(inspector.get_table_names())

        if "solicitudes" in tablas and "tipo_cliente" in columnas_de("solicitudes"):
            try:
                conn.execute(text(
                    "UPDATE solicitudes SET tipo_cliente = 'empresarial' "
                    "WHERE tipo_cliente IS NULL OR TRIM(tipo_cliente) = ''"
                ))
                conn.commit()
                resumen["omitidas"].append("solicitudes.tipo_cliente backfill")
            except Exception as e:
                resumen["errores"].append(f"solicitudes.tipo_cliente backfill: {e}")
                logger.error("No se pudo completar el backfill de tipo_cliente: %s", e)

        inspector = inspect(engine)
        tablas = set(inspector.get_table_names())

        for nombre, tabla, columna in _INDICES:
            if tabla not in tablas:
                continue
            if columna not in columnas_de(tabla):
                continue
            if nombre in indices_de(tabla):
                resumen["omitidas"].append(f"{nombre} (ya existe)")
                continue
            try:
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS {nombre} ON {tabla} ({columna})"))
                conn.commit()
                resumen["aplicadas"].append(nombre)
                logger.info("Índice creado: %s", nombre)
            except Exception as e:
                resumen["errores"].append(f"{nombre}: {e}")
                logger.error("No se pudo crear el índice %s: %s", nombre, e)

        for nombre, tabla, columnas in _INDICES_COMPUESTOS:
            if tabla not in tablas:
                continue
            cols_tabla = columnas_de(tabla)
            if any(c.strip() not in cols_tabla for c in columnas.split(",")):
                continue
            if nombre in indices_de(tabla):
                resumen["omitidas"].append(f"{nombre} (ya existe)")
                continue
            try:
                conn.execute(text(
                    f"CREATE INDEX IF NOT EXISTS {nombre} ON {tabla} ({columnas})"
                ))
                conn.commit()
                resumen["aplicadas"].append(nombre)
                logger.info("Índice creado: %s", nombre)
            except Exception as e:
                resumen["errores"].append(f"{nombre}: {e}")
                logger.error("No se pudo crear el índice %s: %s", nombre, e)

        # Backfill idempotente de flags comerciales a partir del cargo existente.
        if "users" in tablas:
            cols_users = columnas_de("users")
            verdadero = "TRUE" if dialecto.startswith("postgres") else "1"
            falso = "FALSE" if dialecto.startswith("postgres") else "0"
            try:
                if "is_gestor" in cols_users:
                    conn.execute(text(
                        f"UPDATE users SET is_gestor = {verdadero} "
                        f"WHERE cargo = 'Gestor Comercial' "
                        f"AND (is_gestor IS NULL OR is_gestor = {falso})"
                    ))
                if "is_jefe_mercadeo" in cols_users:
                    conn.execute(text(
                        f"UPDATE users SET is_jefe_mercadeo = {verdadero} "
                        f"WHERE cargo = 'Jefe de Mercadeo' "
                        f"AND (is_jefe_mercadeo IS NULL OR is_jefe_mercadeo = {falso})"
                    ))
                if "is_solicitante_area" in cols_users:
                    conn.execute(text(
                        f"UPDATE users SET is_solicitante_area = {verdadero} "
                        f"WHERE cargo IN ("
                        f"'Coordinador de Deportes', 'Turismo', "
                        f"'Cotizaciones Recreación', 'Escuelas Deportivas'"
                        f") AND (is_solicitante_area IS NULL OR is_solicitante_area = {falso})"
                    ))
                conn.commit()
            except Exception as e:
                resumen["errores"].append(f"backfill roles comerciales: {e}")
                logger.error("No se pudo completar el backfill de roles comerciales: %s", e)

        # El estado operativo "congelada" desaparece: pasa a "por corregir".
        inspector = inspect(engine)
        tablas = set(inspector.get_table_names())
        if "solicitudes" in tablas:
            cols_sol = columnas_de("solicitudes")
            try:
                pendientes = conn.execute(text(
                    "SELECT COUNT(*) FROM solicitudes WHERE estado = 'congelada'"
                )).scalar() or 0
                if pendientes:
                    if "motivo_devolucion" in cols_sol and "motivo_congelacion" in cols_sol:
                        conn.execute(text(
                            "UPDATE solicitudes SET "
                            "estado = 'por corregir', "
                            "motivo_devolucion = CASE "
                            "WHEN motivo_devolucion IS NOT NULL AND TRIM(motivo_devolucion) != '' "
                            "THEN motivo_devolucion "
                            "WHEN motivo_congelacion IS NOT NULL AND TRIM(motivo_congelacion) != '' "
                            "THEN 'Reprogramación rechazada — definir nueva fecha. ' || motivo_congelacion "
                            "ELSE 'Reprogramación rechazada — definir nueva fecha' "
                            "END "
                            "WHERE estado = 'congelada'"
                        ))
                    else:
                        conn.execute(text(
                            "UPDATE solicitudes SET estado = 'por corregir' "
                            "WHERE estado = 'congelada'"
                        ))
                    conn.commit()
                    resumen["aplicadas"].append("solicitudes.congelada_a_por_corregir")
                    logger.info(
                        "Migradas %s solicitudes de congelada a por corregir",
                        pendientes,
                    )
                else:
                    resumen["omitidas"].append("solicitudes.congelada_a_por_corregir (nada que migrar)")
            except Exception as e:
                resumen["errores"].append(f"solicitudes.congelada_a_por_corregir: {e}")
                logger.error("No se pudo migrar congelada a por corregir: %s", e)

        if "solicitud_reprogramaciones" in tablas:
            try:
                pendientes_circuito = conn.execute(text(
                    "SELECT COUNT(*) FROM solicitud_reprogramaciones "
                    "WHERE estado_circuito = 'congelada'"
                )).scalar() or 0
                if pendientes_circuito:
                    conn.execute(text(
                        "UPDATE solicitud_reprogramaciones "
                        "SET estado_circuito = 'por corregir' "
                        "WHERE estado_circuito = 'congelada'"
                    ))
                    conn.commit()
                    resumen["aplicadas"].append("solicitud_reprogramaciones.congelada_a_por_corregir")
                else:
                    resumen["omitidas"].append(
                        "solicitud_reprogramaciones.congelada_a_por_corregir (nada que migrar)"
                    )
            except Exception as e:
                resumen["errores"].append(
                    f"solicitud_reprogramaciones.congelada_a_por_corregir: {e}"
                )
                logger.error(
                    "No se pudo migrar estado_circuito congelada a por corregir: %s", e
                )

    return resumen
