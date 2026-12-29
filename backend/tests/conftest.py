import os
import tempfile
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


def fecha_futura(dias=21):
    """Fecha de evento siempre posterior a hoy (America/Bogota)."""
    hoy = datetime.now(ZoneInfo("America/Bogota")).date()
    return (hoy + timedelta(days=dias)).isoformat()


FECHA_EVENTO = fecha_futura(21)
FECHA_REPROG = fecha_futura(22)
FECHA_REPROG_2 = fecha_futura(23)

# Base aislada por sesión de pruebas: no toca backend/comfenalco.db.
_fd, _DB_PATH = tempfile.mkstemp(suffix=".db")
os.close(_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_DB_PATH}"
os.environ["SEED_PASSWORD_DEFAULT"] = "test1234"
os.environ["SECRET_KEY"] = "test-secret"

from app.core.database import Base, get_db  # noqa: E402
from app.core.migrations import aplicar_migraciones  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402

# Un solo hash por proceso: bcrypt es deliberadamente lento y el fixture
# `mundo` recrea los mismos usuarios en cada prueba.
_TEST_PASSWORD_HASH = get_password_hash("test1234")
from app.main import app  # noqa: E402
from app.models.empresa import Empresa, EmpresaSucursal  # noqa: E402,F401
from app.models.mcp_audit import McpAuditLog  # noqa: E402,F401
from app.models.mcp_token import McpRoleConfig, McpToken  # noqa: E402,F401
from app.models.solicitud import (  # noqa: E402,F401
    Solicitud,
    SolicitudHistorial,
    SolicitudIdempotencia,
    SolicitudReprogramacion,
)
from app.models.lote import LoteSolicitud  # noqa: E402,F401
from app.models.enlace_publico import EnlacePublico  # noqa: E402,F401
from app.models.notificacion import Notificacion  # noqa: E402,F401
from app.models.cotizacion_evento import (  # noqa: E402,F401
    CatalogoRubroEvento,
    CotizacionEvento,
    CotizacionEventoHistorial,
    CotizacionEventoItem,
    ParametroLaboralEvento,
)
from app.models.cotizacion_turismo import CotizacionTurismo, DestinoTuristico  # noqa: E402,F401
from app.models.user import User  # noqa: E402


@pytest.fixture(scope="session")
def engine():
    eng = create_engine(f"sqlite:///{_DB_PATH}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=eng)
    aplicar_migraciones(eng)
    aplicar_migraciones(eng)  # idempotente
    from app.mcp.roles import asegurar_configs_roles
    Session = sessionmaker(bind=eng)
    sesion = Session()
    try:
        asegurar_configs_roles(sesion)
    finally:
        sesion.close()
    yield eng
    try:
        os.remove(_DB_PATH)
    except OSError:
        pass


@pytest.fixture()
def db(engine):
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(autouse=True)
def _reset_login_rate_limit():
    from app.services.login_rate_limit import reset_rate_limit
    from app.services.enlace_publico_rate_limit import reset_rate_limit as reset_enlace_rate_limit
    from app.services.asistente_rate_limit import reset_rate_limit as reset_asistente_rate_limit
    reset_rate_limit()
    reset_enlace_rate_limit()
    reset_asistente_rate_limit()
    yield
    reset_rate_limit()
    reset_enlace_rate_limit()
    reset_asistente_rate_limit()


@pytest.fixture()
def client(engine, db):
    Session = sessionmaker(bind=engine)

    def _get_db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _user(db, **kwargs) -> User:
    defaults = dict(
        hashed_password=_TEST_PASSWORD_HASH,
        empresa="Comfenalco Tolima",
        is_active=True,
        is_admin=False,
        is_recreador=False,
        is_promotor=False,
        is_super_admin=False,
        is_cotizador=False,
        is_gestor=False,
        is_jefe_mercadeo=False,
        is_solicitante_area=False,
    )
    defaults.update(kwargs)
    user = User(**defaults)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture()
def mundo(db):
    # Limpia datos de la prueba anterior en la misma BD de sesión.
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(table.delete())
    db.commit()

    admin = _user(
        db, username="admin", email="admin@t.com", full_name="Admin",
        cargo="Secretaria de Recreación", is_admin=True,
    )
    superadmin = _user(
        db, username="superadmin", email="super@t.com", full_name="Adriana Barbosa",
        cargo="Jefe de Recreación", is_admin=True, is_super_admin=True,
    )
    jefe = _user(
        db, username="jefe", email="jefe@t.com", full_name="Diana Herrera",
        cargo="Jefe de Mercadeo", is_jefe_mercadeo=True,
    )
    g1 = _user(
        db, username="gestor1", email="g1@t.com", full_name="Carolina Vargas",
        cargo="Gestor Comercial", is_gestor=True, is_promotor=True,
    )
    g2 = _user(
        db, username="gestor2", email="g2@t.com", full_name="Andrés Morales",
        cargo="Gestor Comercial", is_gestor=True, is_promotor=True,
    )
    p1 = _user(
        db, username="promo1", email="p1@t.com", full_name="Laura Gómez",
        cargo="Promotor Comercial", is_promotor=True, gestor_id=g1.id,
    )
    p2 = _user(
        db, username="promo2", email="p2@t.com", full_name="Sofía Ruiz",
        cargo="Promotor Comercial", is_promotor=True, gestor_id=g2.id,
    )
    rec1 = _user(
        db, username="recre1", email="r1@t.com", full_name="Gabriel Vaquiro",
        cargo="Recreador", is_recreador=True,
    )
    rec2 = _user(
        db, username="recre2", email="r2@t.com", full_name="Andres Garcia",
        cargo="Recreador", is_recreador=True,
    )
    db.add(Empresa(nombre="Banco Agrario", nit="860.003.020-1"))
    db.add(Empresa(nombre="Alpina S.A.", nit="860.025.900-2"))
    db.commit()
    from app.mcp.roles import asegurar_configs_roles
    asegurar_configs_roles(db)
    return {
        "admin": admin, "superadmin": superadmin, "jefe": jefe, "g1": g1, "g2": g2,
        "p1": p1, "p2": p2, "rec1": rec1, "rec2": rec2,
    }


def login(client, username):
    r = client.post("/auth/login", json={"username": username, "password": "test1234"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


SOLICITUD = {
    "empresa": "Banco Agrario",
    "fecha_evento": FECHA_EVENTO,
    "hora_inicio": "18:00",
    "hora_fin": "19:00",
    "ciudad": "Ibagué",
    "direccion": "Cra 5 #10-20",
    "cantidad_recreadores": 2,
    "cantidad_personas": 40,
    "tipo_publico": "Adultos",
    "tipo_servicio": "Dance Ball Fit",
    "contacto": "Ana Pérez",
    "telefono_email": "3001234567",
}
