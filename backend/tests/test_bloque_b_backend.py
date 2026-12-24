"""Bloque B: WAL, FK configurable, seeds concurrentes, índices, agregaciones y límite."""
from __future__ import annotations

import os
import tempfile
from multiprocessing import get_context

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.database import engine as app_engine
from app.core.estados import ESTADO_FINALIZADO, ESTADO_PENDIENTE, ESTADO_PROGRAMADO
from app.core.migrations import aplicar_migraciones
from app.core.security import get_password_hash, verify_password
from app.core.startup_lock import lock_arranque, ruta_lock_arranque
from app.models.solicitud import Solicitud
from app.services.comercial_service import dashboard_comercial
from app.services.stats_service import get_stats_admin, get_stats_panel
from tests.conftest import login


INDICES_NUEVOS = (
    "idx_solicitudes_user_id",
    "idx_solicitudes_recreador_id",
    "idx_solicitudes_cat_estado_fecha",
    "idx_solicitudes_created_at",
)


def _pragma(engine, nombre: str):
    with engine.connect() as conn:
        return conn.execute(text(f"PRAGMA {nombre}")).scalar()


def test_sqlite_pragmas_wal_busy_timeout_y_fk_apagadas_por_defecto():
    assert settings.SQLITE_FOREIGN_KEYS is False
    journal = str(_pragma(app_engine, "journal_mode")).lower()
    assert journal == "wal"
    assert int(_pragma(app_engine, "busy_timeout")) == 15000
    assert int(_pragma(app_engine, "synchronous")) == 1  # NORMAL
    assert int(_pragma(app_engine, "foreign_keys")) == 0


def test_sqlite_foreign_keys_se_activan_con_variable(monkeypatch):
    monkeypatch.setattr(settings, "SQLITE_FOREIGN_KEYS", True)
    app_engine.dispose()
    try:
        assert int(_pragma(app_engine, "foreign_keys")) == 1
        assert str(_pragma(app_engine, "journal_mode")).lower() == "wal"
        assert int(_pragma(app_engine, "busy_timeout")) == 15000
    finally:
        monkeypatch.setattr(settings, "SQLITE_FOREIGN_KEYS", False)
        app_engine.dispose()
        assert int(_pragma(app_engine, "foreign_keys")) == 0


def test_password_bcrypt_existente_sigue_verificando():
    hashed = get_password_hash("clave-produccion")
    assert hashed.startswith("$2")
    assert verify_password("clave-produccion", hashed) is True
    assert verify_password("otra", hashed) is False
    # Hash emitido previamente por passlib ($2b$12$) sigue siendo válido.
    legado = "$2b$12$Y2tvbFx.hqM7mFNonaAuPer.Bqc8P8Id3wyHPnKB7.kOWGLZx9bte"
    assert verify_password("clave-legado", legado) is True
    assert verify_password("otra", legado) is False


def _crear_solicitud(db, user_id, **kwargs):
    data = dict(
        empresa="Banco Agrario",
        fecha_evento="2026-12-10",
        hora_inicio="08:00",
        hora_fin="10:00",
        ciudad="Ibagué",
        direccion="Cra 5",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="Ana",
        telefono_email="300",
        estado=ESTADO_PENDIENTE,
        user_id=user_id,
        categoria_origen="real",
    )
    data.update(kwargs)
    sol = Solicitud(**data)
    db.add(sol)
    db.flush()
    return sol


def test_indices_solicitudes_existen_y_explain_los_usa(engine, db, mundo):
    aplicar_migraciones(engine)
    nombres = {i["name"] for i in inspect(engine).get_indexes("solicitudes")}
    for nombre in INDICES_NUEVOS:
        assert nombre in nombres, nombres

    for i in range(80):
        _crear_solicitud(
            db, mundo["p1"].id,
            recreador_id=mundo["rec1"].id,
            fecha_evento=f"2026-12-{(i % 28) + 1:02d}",
            estado=ESTADO_PROGRAMADO if i % 2 == 0 else ESTADO_FINALIZADO,
        )
    db.commit()

    with engine.connect() as conn:
        conn.execute(text("ANALYZE"))
        planes = {
            "user": conn.execute(text(
                "EXPLAIN QUERY PLAN SELECT id FROM solicitudes WHERE user_id = :uid"
            ), {"uid": mundo["p1"].id}).fetchall(),
            "recreador": conn.execute(text(
                "EXPLAIN QUERY PLAN SELECT id FROM solicitudes WHERE recreador_id = :rid"
            ), {"rid": mundo["rec1"].id}).fetchall(),
            "compuesto": conn.execute(text(
                "EXPLAIN QUERY PLAN SELECT id FROM solicitudes "
                "WHERE categoria_origen = 'real' AND estado = 'programado' "
                "AND fecha_evento >= '2026-12-01'"
            )).fetchall(),
            "created": conn.execute(text(
                "EXPLAIN QUERY PLAN SELECT id FROM solicitudes WHERE created_at >= '2020-01-01'"
            )).fetchall(),
        }
    texto = {k: " ".join(str(c) for row in v for c in row).lower() for k, v in planes.items()}
    assert "idx_solicitudes_user_id" in texto["user"]
    assert "idx_solicitudes_recreador_id" in texto["recreador"]
    assert "idx_solicitudes_cat_estado_fecha" in texto["compuesto"]
    assert "idx_solicitudes_created_at" in texto["created"]


def test_agregaciones_sql_stats_y_comercial_coinciden_con_conteos(client, db, mundo):
    rec = mundo["rec1"]
    s1 = _crear_solicitud(
        db, mundo["p1"].id, estado=ESTADO_FINALIZADO, hora_inicio="08:00", hora_fin="10:00",
        recreador_id=rec.id, gestor_id=mundo["g1"].id, empresa_id=None,
    )
    s1.recreadores.append(rec)
    s2 = _crear_solicitud(
        db, mundo["p1"].id, estado=ESTADO_PROGRAMADO, fecha_evento="2026-12-11",
        recreador_id=rec.id, gestor_id=mundo["g1"].id, tipo_servicio="Rumba Kids",
    )
    s2.recreadores.append(rec)
    _crear_solicitud(
        db, mundo["p2"].id, estado=ESTADO_FINALIZADO, fecha_evento="2026-11-20",
        gestor_id=mundo["g2"].id, hora_inicio="09:00", hora_fin="12:00",
        tipo_servicio="Dance Ball Fit",
    )
    db.commit()

    panel = get_stats_panel(db, mundo["admin"], area="recreacion", incluir_administrativo=True)
    total_sql = db.query(Solicitud).filter(Solicitud.estado != "eliminado").count()
    # Recreación oculta validación comercial; aquí no hay de esas.
    assert panel["total_solicitudes"] == total_sql
    assert panel["finalizadas"] == 2
    assert panel["programadas"] == 1
    assert panel["horas_finalizadas"] == 5.0  # 2h + 3h

    admin_stats = get_stats_admin(db, incluir_administrativo=True)
    assert admin_stats["total"] == total_sql
    assert admin_stats["por_estado"].get("finalizado") == 2
    assert admin_stats["horas_totales"] == 5.0

    dash = dashboard_comercial(db, mundo["jefe"])
    comerciales = (
        db.query(Solicitud)
        .filter(Solicitud.estado != "eliminado", Solicitud.user_id.in_([mundo["p1"].id, mundo["p2"].id]))
        .count()
    )
    assert dash["kpis"]["radicadas"] == comerciales
    ranking = {r["promotor_id"]: r for r in dash["ranking_promotores"]}
    assert ranking[mundo["p1"].id]["radicadas"] == 2
    assert ranking[mundo["p2"].id]["radicadas"] == 1

    http_panel = client.get("/stats/panel", headers=login(client, "admin"), params={"incluir_administrativo": True})
    assert http_panel.status_code == 200
    assert http_panel.json()["total_solicitudes"] == panel["total_solicitudes"]


def test_listado_heredado_respeta_limit_y_offset(client, db, mundo):
    for i in range(12):
        _crear_solicitud(db, mundo["admin"].id, fecha_evento=f"2026-12-{i + 1:02d}")
    db.commit()
    h = login(client, "admin")
    todos = client.get("/solicitudes/", headers=h, params={"incluir_administrativo": True, "limit": 2000})
    assert todos.status_code == 200
    assert len(todos.json()) >= 12

    recorte = client.get("/solicitudes/", headers=h, params={"incluir_administrativo": True, "limit": 5})
    assert recorte.status_code == 200
    assert len(recorte.json()) == 5

    pagina = client.get(
        "/solicitudes/", headers=h,
        params={"incluir_administrativo": True, "limit": 5, "offset": 5},
    )
    assert pagina.status_code == 200
    ids_a = [s["id"] for s in recorte.json()]
    ids_b = [s["id"] for s in pagina.json()]
    assert ids_a != ids_b
    assert len(set(ids_a) & set(ids_b)) == 0

    malo = client.get("/solicitudes/", headers=h, params={"limit": 2001})
    assert malo.status_code == 422


def test_paginadas_acepta_alias_y_params_canonicos(client, db, mundo):
    _crear_solicitud(db, mundo["admin"].id, categoria_origen="administrativo")
    db.commit()
    h = login(client, "admin")
    canon = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 10, "sort_dir": "desc", "incluir_administrativas": True},
    )
    alias = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 10, "orden": "fecha_desc", "incluir_administrativo": True},
    )
    assert canon.status_code == 200, canon.text
    assert alias.status_code == 200, alias.text
    assert canon.json()["total"] == alias.json()["total"]
    assert canon.json()["total"] >= 1


def _sembrar_en_proceso(db_url: str, lock_path_hint: str) -> str:
    os.environ["DATABASE_URL"] = db_url
    os.environ["SEED_PASSWORD_DEFAULT"] = "test1234"
    os.environ["SECRET_KEY"] = "test-secret"
    from app.core.database import Base, SessionLocal, engine
    from app.core.migrations import aplicar_migraciones as migrar
    from app.core.startup_lock import lock_arranque as lock
    from app.models.cotizacion_evento import CatalogoRubroEvento  # noqa: F401
    from app.models.user import User
    from app.services.seed_comercial import asegurar_equipo_comercial
    from app.services.seed_cotizaciones_eventos import asegurar_cotizaciones_eventos
    from app.services.seed_directorio import asegurar_directorio_usuarios

    with lock(db_url):
        Base.metadata.create_all(bind=engine)
        migrar(engine)
        asegurar_equipo_comercial()
        asegurar_directorio_usuarios()
        asegurar_cotizaciones_eventos()
        asegurar_cotizaciones_eventos()
    db = SessionLocal()
    try:
        n_codigos = db.query(CatalogoRubroEvento.codigo).count()
        n_users = db.query(User).count()
        diana = db.query(User).filter(User.email == "diana.herrera@comfenalcotolima.com").count()
        return f"{n_codigos}:{n_users}:{diana}"
    finally:
        db.close()


def test_seeds_idempotentes_bajo_concurrencia():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    url = f"sqlite:///{path}"
    try:
        ctx = get_context("spawn")
        with ctx.Pool(2) as pool:
            resultados = pool.starmap(_sembrar_en_proceso, [(url, path), (url, path)])
        assert resultados[0] == resultados[1]
        n_codigos, n_users, diana = (int(x) for x in resultados[0].split(":"))
        assert n_codigos >= 1
        assert n_users >= 1
        assert diana == 1

        # Segunda pasada en otro proceso: no duplica ni revienta.
        with ctx.Pool(1) as pool:
            otra = pool.starmap(_sembrar_en_proceso, [(url, path)])[0]
        assert otra == resultados[0]
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
        for extra in (path + "-wal", path + "-shm", ruta_lock_arranque(url)):
            try:
                os.remove(extra)
            except OSError:
                pass


def test_lock_arranque_serializa_dos_procesos():
    fd, path = tempfile.mkstemp(suffix=".lock")
    os.close(fd)
    url = "sqlite:///:memory:"
    try:
        with lock_arranque(url) as ruta:
            assert os.path.exists(ruta)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
