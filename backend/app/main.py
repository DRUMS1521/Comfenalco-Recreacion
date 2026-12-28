import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from app.core.config import (
    debe_ejecutar_seeds_arranque,
    docs_deshabilitados,
    password_semilla,
    settings,
    validar_secret_key_produccion,
)
from app.core.database import Base, engine, SessionLocal
from app.core.migrations import aplicar_migraciones
from app.core.startup_lock import lock_arranque
from app.routes import (
    auth, solicitudes, stats, empresas, users, horas_extra, viaticos,
    cotizaciones, asistente, comercial, mcp, mcp_admin, cotizaciones_eventos,
    cotizaciones_turismo, cotizaciones_hub, dashboard, historial, notificaciones,
    lotes, enlaces_publicos, publico,
)
from app.models.empresa import Empresa, EmpresaSucursal  # noqa: F401
from app.models.mcp_audit import McpAuditLog  # noqa: F401
from app.models.mcp_token import McpRoleConfig, McpToken  # noqa: F401
from app.models.solicitud import (  # noqa: F401
    SolicitudEvento,
    SolicitudHistorial,
    SolicitudIdempotencia,
    SolicitudReprogramacion,
)
from app.models.lote import LoteSolicitud  # noqa: F401
from app.models.enlace_publico import EnlacePublico  # noqa: F401
from app.models.notificacion import Notificacion  # noqa: F401
from app.models.cotizacion_evento import (  # noqa: F401
    CatalogoRubroEvento,
    CotizacionEvento,
    CotizacionEventoHistorial,
    CotizacionEventoItem,
    ParametroLaboralEvento,
)
from app.models.cotizacion_turismo import CotizacionTurismo, DestinoTuristico  # noqa: F401

logger = logging.getLogger("comfenalco")


def _password_de_sembrado() -> str | None:
    """Contraseña para los usuarios sembrados.

    Solo se toma de SEED_PASSWORD_DEFAULT. Si está vacía no hay fallback:
    se omite la creación de usuarios demo y el log no revela ninguna clave.
    """
    return password_semilla()


def _usuario_existente(db, username: str, email: str):
    from app.models.user import User

    user = db.query(User).filter(User.username == username).first()
    if user:
        return user
    return db.query(User).filter(User.email == email).first()


def _seed_users_if_empty():
    from app.models.user import User
    from app.core.security import get_password_hash

    USUARIOS = [
        {"username": "adriana.barbosa", "email": "adriana.barbosa@comfenalcotolima.com", "full_name": "Adriana Barbosa", "cargo": "Jefe de Recreación", "is_super_admin": True, "is_admin": True, "is_recreador": False, "is_promotor": False},
        {"username": "jennifer", "email": "jennifer@comfenalcotolima.com", "full_name": "Jennifer", "cargo": "Secretaria de Recreación", "is_super_admin": False, "is_admin": True, "is_recreador": False, "is_promotor": False},
        {"username": "promotor1", "email": "promotor1@comfenalcotolima.com", "full_name": "Laura Gómez", "cargo": "Promotor Comercial", "is_super_admin": False, "is_admin": False, "is_recreador": False, "is_promotor": True},
        {"username": "gabriel.vaquiro", "email": "gabriel.vaquiro@comfenalcotolima.com", "full_name": "Gabriel Vaquiro", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "andres.garcia", "email": "andres.garcia@comfenalcotolima.com", "full_name": "Andres Garcia", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "sebastian.leguizamon", "email": "sebastian.leguizamon@comfenalcotolima.com", "full_name": "Sebastian Leguizamon", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "dalma.suarez", "email": "dalma.suarez@comfenalcotolima.com", "full_name": "Dalma Suarez", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "johny.fandino", "email": "johny.fandino@comfenalcotolima.com", "full_name": "Johny Fandiño Guia", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "mercedes.leal", "email": "mercedes.leal@comfenalcotolima.com", "full_name": "Mercedes Leal", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "nestor.villa", "email": "nestor.villa@comfenalcotolima.com", "full_name": "Nestor Villa", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "angie.rojas", "email": "angie.rojas@comfenalcotolima.com", "full_name": "Angie Rojas", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "camilo.pena", "email": "camilo.pena@comfenalcotolima.com", "full_name": "Camilo Peña", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "issa.paez", "email": "issa.paez@comfenalcotolima.com", "full_name": "Issa Paez", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "juan.daniel", "email": "juan.daniel@comfenalcotolima.com", "full_name": "Juan Daniel", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "mauricio.arias", "email": "mauricio.arias@comfenalcotolima.com", "full_name": "Mauricio Arias", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "daniel.rincon", "email": "daniel.rincon@comfenalcotolima.com", "full_name": "Daniel Rincon", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "daniel.ruiz", "email": "daniel.ruiz@comfenalcotolima.com", "full_name": "Daniel Ruiz", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
        {"username": "brayan.botero", "email": "brayan.botero@comfenalcotolima.com", "full_name": "Brayan Botero", "cargo": "Recreador", "is_super_admin": False, "is_admin": False, "is_recreador": True, "is_promotor": False},
    ]

    db = SessionLocal()
    try:
        count = db.query(User).count()
        if count > 0:
            return
        password_comun = _password_de_sembrado()
        if not password_comun:
            logger.warning(
                "SEED_PASSWORD_DEFAULT vacía: se omite la creación de usuarios demo."
            )
            return
        logger.info(
            "Sembrando %d usuarios con la contraseña de SEED_PASSWORD_DEFAULT",
            len(USUARIOS),
        )
        for u in USUARIOS:
            if _usuario_existente(db, u["username"], u["email"]):
                continue
            db.add(User(
                username=u["username"], email=u["email"],
                hashed_password=get_password_hash(password_comun),
                full_name=u["full_name"], empresa="Comfenalco Tolima",
                cargo=u["cargo"], is_active=True,
                is_admin=u["is_admin"], is_recreador=u["is_recreador"],
                is_promotor=u["is_promotor"], is_super_admin=u["is_super_admin"],
            ))
        db.commit()
    except IntegrityError:
        db.rollback()
        logger.info("Seed de usuarios: se omitieron duplicados ya existentes")
    finally:
        db.close()


def _ejecutar_seed(nombre: str, funcion) -> None:
    try:
        funcion()
    except IntegrityError:
        logger.info("Seed %s: se omitieron duplicados ya existentes", nombre)
    except Exception as e:  # noqa: BLE001
        logger.warning("No se pudo completar el seed %s: %s", nombre, e)


def _arranque_esquema_y_seeds() -> None:
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as e:  # noqa: BLE001
        logger.warning("create_all no pudo completarse: %s", e)

    # Migraciones portables (SQLite/PostgreSQL), idempotentes y con log real de
    # lo aplicado y lo fallido. Antes era un try/except: pass silencioso.
    resumen = aplicar_migraciones(engine)
    if resumen["aplicadas"]:
        logger.info("Migraciones aplicadas: %s", ", ".join(resumen["aplicadas"]))
    if resumen["errores"]:
        logger.error("Migraciones con error: %s", "; ".join(resumen["errores"]))

    if debe_ejecutar_seeds_arranque():
        _seed_users_if_empty()
    else:
        logger.info(
            "APP_ENV=production: se omite el sembrado automático de usuarios demo "
            "(activa RUN_STARTUP_SEEDS=true para forzarlo)."
        )

    def _roles():
        from app.mcp.roles import asegurar_configs_roles
        db_roles = SessionLocal()
        try:
            asegurar_configs_roles(db_roles)
        finally:
            db_roles.close()

    def _comercial():
        from app.services.seed_comercial import asegurar_equipo_comercial
        asegurar_equipo_comercial()

    def _directorio():
        from app.services.seed_directorio import asegurar_directorio_usuarios
        asegurar_directorio_usuarios()

    def _cotizaciones():
        from app.services.seed_cotizaciones_eventos import asegurar_cotizaciones_eventos
        asegurar_cotizaciones_eventos()

    def _destinos_turismo():
        from app.services.seed_destinos_turisticos import asegurar_destinos_turisticos
        asegurar_destinos_turisticos()

    _ejecutar_seed("configs MCP por rol", _roles)
    _ejecutar_seed("destinos turísticos", _destinos_turismo)
    if debe_ejecutar_seeds_arranque():
        _ejecutar_seed("equipo comercial", _comercial)
        _ejecutar_seed("directorio de usuarios", _directorio)
        _ejecutar_seed("cotizaciones de eventos", _cotizaciones)


@asynccontextmanager
async def lifespan(app: FastAPI):
    validar_secret_key_produccion()
    # Un solo worker migra y siembra; el resto espera y encuentra el esquema listo.
    with lock_arranque(settings.DATABASE_URL):
        _arranque_esquema_y_seeds()

    yield


def crear_app() -> FastAPI:
    validar_secret_key_produccion()
    docs_kwargs = {}
    if docs_deshabilitados():
        docs_kwargs = {"docs_url": None, "redoc_url": None, "openapi_url": None}

    aplicacion = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        description="API para gestión de solicitudes de servicios de recreación",
        lifespan=lifespan,
        **docs_kwargs,
    )
    _configurar_app(aplicacion)
    if docs_deshabilitados():
        _ocultar_docs_bajo_api(aplicacion)
    return aplicacion


def _ocultar_docs_bajo_api(aplicacion: FastAPI) -> None:
    """Si un proxy reenvía /api sin recortar el prefijo, esas rutas también dan 404."""
    from fastapi import HTTPException

    @aplicacion.get("/api/docs", include_in_schema=False)
    @aplicacion.get("/api/redoc", include_in_schema=False)
    @aplicacion.get("/api/openapi.json", include_in_schema=False)
    @aplicacion.get("/api/docs/oauth2-redirect", include_in_schema=False)
    def _docs_apagados():
        raise HTTPException(status_code=404, detail="Not Found")


def _configurar_app(app: FastAPI) -> None:
    # Orígenes permitidos: FRONTEND_URL, desarrollo local y extras por entorno.
    _origenes = [
        settings.FRONTEND_URL,
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:3000",
    ]
    _origenes += [o.strip() for o in (settings.CORS_EXTRA_ORIGINS or "").split(",") if o.strip()]

    # Red local (celular/tablet en la misma wifi) — solo si se activa por entorno.
    _regex_red_local = (
        r"^http://(localhost|127\.0\.0\.1|\[::1\]|"
        r"192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|"
        r"172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$"
    ) if settings.CORS_PERMITIR_RED_LOCAL else None

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origenes,
        allow_origin_regex=_regex_red_local,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Mcp-Session-Id"],
    )

    app.include_router(auth.router)
    app.include_router(solicitudes.router)
    app.include_router(lotes.router)
    app.include_router(enlaces_publicos.router)
    app.include_router(publico.router)
    app.include_router(historial.router)
    app.include_router(notificaciones.router)
    app.include_router(stats.router)
    app.include_router(dashboard.router)
    app.include_router(empresas.router)
    app.include_router(users.router)
    app.include_router(horas_extra.router)
    app.include_router(viaticos.router)
    app.include_router(cotizaciones.router)
    app.include_router(cotizaciones.catalogo_router)
    app.include_router(cotizaciones_eventos.router)
    app.include_router(cotizaciones_turismo.router)
    app.include_router(cotizaciones_hub.router)
    app.include_router(asistente.router)
    app.include_router(comercial.router)
    app.include_router(mcp.router)
    app.include_router(mcp_admin.router)

    @app.get("/")
    def root():
        return {"message": f"API {settings.APP_NAME} funcionando correctamente", "version": "1.0.0"}

    @app.get("/health")
    def health():
        return {"status": "ok"}


app = crear_app()
