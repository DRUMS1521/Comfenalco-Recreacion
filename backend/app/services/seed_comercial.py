"""Asegura usuarios y datos mínimos del área comercial.

Idempotente: se puede ejecutar sobre una BD vacía o ya poblada. No pisa
contraseñas de usuarios existentes. El dataset de demostración solo se crea
cuando aún no hay solicitudes comerciales, para que las vistas no queden
vacías en un entorno local recién levantado.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timedelta, timezone

from app.core.config import password_semilla
from app.core.database import SessionLocal
from app.core.estados import (
    ACCION_CONFIRMADA,
    ACCION_DEVUELTA_GESTOR,
    ACCION_DEVUELTA_RECREACION,
    ACCION_RADICADA,
    ACCION_REPROGRAMACION_APROBADA_GESTOR,
    ACCION_REPROGRAMACION_SOLICITADA,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
)
from sqlalchemy.exc import IntegrityError

from app.core.security import get_password_hash
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud, SolicitudEvento, SolicitudReprogramacion
from app.models.user import User

logger = logging.getLogger("comfenalco.comercial")

EQUIPO = [
    {
        "username": "diana.herrera",
        "email": "diana.herrera@comfenalcotolima.com",
        "full_name": "Diana Herrera",
        "cargo": "Jefe de Mercadeo",
        "is_jefe_mercadeo": True,
        "is_gestor": False,
        "is_promotor": False,
    },
    {
        "username": "carolina.vargas",
        "email": "carolina.vargas@comfenalcotolima.com",
        "full_name": "Carolina Vargas",
        "cargo": "Gestor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": True,
        "is_promotor": True,
    },
    {
        "username": "andres.morales",
        "email": "andres.morales@comfenalcotolima.com",
        "full_name": "Andrés Morales",
        "cargo": "Gestor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": True,
        "is_promotor": True,
    },
    {
        "username": "promotor1",
        "email": "promotor1@comfenalcotolima.com",
        "full_name": "Laura Gómez",
        "cargo": "Promotor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": False,
        "is_promotor": True,
        "gestor_username": "carolina.vargas",
    },
    {
        "username": "carlos.mendez",
        "email": "carlos.mendez@comfenalcotolima.com",
        "full_name": "Carlos Méndez",
        "cargo": "Promotor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": False,
        "is_promotor": True,
        "gestor_username": "carolina.vargas",
    },
    {
        "username": "sofia.ruiz",
        "email": "sofia.ruiz@comfenalcotolima.com",
        "full_name": "Sofía Ruiz",
        "cargo": "Promotor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": False,
        "is_promotor": True,
        "gestor_username": "andres.morales",
    },
    {
        "username": "mateo.pardo",
        "email": "mateo.pardo@comfenalcotolima.com",
        "full_name": "Mateo Pardo",
        "cargo": "Promotor Comercial",
        "is_jefe_mercadeo": False,
        "is_gestor": False,
        "is_promotor": True,
        "gestor_username": "andres.morales",
    },
]

EMPRESAS = [
    ("Banco Agrario", "860.003.020-1"),
    ("Alpina S.A.", "860.025.900-2"),
    ("Clínica Tolima", "890.700.123-4"),
    ("Postobón", "890.903.939-5"),
    ("Alkosto Ibagué", "890.900.943-1"),
    ("Universidad del Tolima", "890.700.640-7"),
    ("Coomeva", "805.009.741-0"),
    ("SENA Regional Tolima", "899.999.034-1"),
    ("Caja Honor Tolima", "800.111.222-3"),
    ("Hotel Estelar Altamira", "830.045.678-9"),
    ("Terminal de Transportes", "890.700.555-6"),
    ("Cementos Diamante", "860.002.111-0"),
]


def _password() -> str | None:
    return password_semilla()


def _buscar_usuario(db, username: str, email: str):
    user = db.query(User).filter(User.username == username).first()
    if user:
        return user
    return db.query(User).filter(User.email == email).first()


def _upsert_user(db, data, password_hash) -> User:
    user = _buscar_usuario(db, data["username"], data["email"])
    if not user:
        user = User(
            username=data["username"],
            email=data["email"],
            hashed_password=password_hash,
            full_name=data["full_name"],
            empresa="Comfenalco Tolima",
            cargo=data["cargo"],
            is_active=True,
            is_admin=False,
            is_recreador=False,
            is_promotor=data["is_promotor"],
            is_gestor=data["is_gestor"],
            is_jefe_mercadeo=data["is_jefe_mercadeo"],
            is_super_admin=False,
        )
        try:
            with db.begin_nested():
                db.add(user)
                db.flush()
            logger.info("Usuario comercial creado: %s", data["username"])
        except IntegrityError:
            user = _buscar_usuario(db, data["username"], data["email"])
            if not user:
                raise
            logger.info("Usuario comercial ya existía: %s", data["username"])
    if user:
        user.cargo = data["cargo"]
        user.full_name = user.full_name or data["full_name"]
        user.is_promotor = data["is_promotor"]
        user.is_gestor = data["is_gestor"]
        user.is_jefe_mercadeo = data["is_jefe_mercadeo"]
        user.is_admin = False
        user.is_recreador = False
        user.is_super_admin = False
    return user


def _solicitud_base(empresa, fecha, hora, tipo, user_id, gestor_id, estado):
    return Solicitud(
        empresa=empresa,
        fecha_evento=fecha,
        hora_inicio=hora,
        hora_fin="12:00" if hora < "12:00" else "19:00",
        ciudad="Ibagué",
        direccion="Sede principal",
        cantidad_recreadores=2,
        cantidad_personas=40,
        tipo_publico="Adultos",
        tipo_servicio=tipo,
        contacto="Contacto empresa",
        telefono_email="3000000000",
        estado=estado,
        user_id=user_id,
        gestor_id=gestor_id,
        categoria_origen="real",
        veces_devuelta=0,
    )


def _evento(db, sol, actor_id, accion, anterior, nuevo, motivo=None, cuando=None):
    ev = SolicitudEvento(
        solicitud_id=sol.id,
        actor_id=actor_id,
        accion=accion,
        estado_anterior=anterior,
        estado_nuevo=nuevo,
        motivo=motivo,
        created_at=cuando or datetime.now(timezone.utc),
    )
    db.add(ev)


def _sembrar_demo(db, users_by_name):
    comerciales = (
        db.query(Solicitud)
        .join(User, User.id == Solicitud.user_id)
        .filter(User.is_promotor.is_(True), User.is_gestor.is_(False))
        .count()
    )
    if comerciales:
        return

    hoy = date.today()
    # Periodo de referencia: mes actual, para que los filtros por defecto muestren datos.
    y, m = hoy.year, hoy.month

    def f(dia):
        dia = min(dia, 28)
        return f"{y:04d}-{m:02d}-{dia:02d}"

    laura = users_by_name["promotor1"]
    carlos = users_by_name["carlos.mendez"]
    sofia = users_by_name["sofia.ruiz"]
    mateo = users_by_name["mateo.pardo"]
    carolina = users_by_name["carolina.vargas"]
    andres = users_by_name["andres.morales"]

    muestras = [
        (laura, carolina, "Banco Agrario", f(3), "09:00", "Pausa Activa", ESTADO_FINALIZADO, 0, True, 2.1),
        (carlos, carolina, "Alpina S.A.", f(4), "17:00", "Cardio Rumba", ESTADO_FINALIZADO, 1, False, 3.4),
        (sofia, andres, "Clínica Tolima", f(5), "08:00", "Recreación Corporativa", ESTADO_FINALIZADO, 0, True, 1.8),
        (mateo, andres, "Postobón", f(9), "08:30", "Carrera de Observación", ESTADO_FINALIZADO, 0, True, 2.6),
        (laura, carolina, "Alkosto Ibagué", f(10), "18:00", "Dance Ball Fit", ESTADO_FINALIZADO, 0, True, 1.2),
        (carlos, carolina, "Banco Agrario", f(11), "10:00", "Rumba Kids", ESTADO_PROGRAMADO, 0, True, 2.0),
        (sofia, andres, "Universidad del Tolima", f(12), "07:00", "Cardio Rumba", ESTADO_PROGRAMADO, 1, False, 4.1),
        (laura, carolina, "Coomeva", f(16), "09:00", "Rumba Dorada", ESTADO_PROGRAMADO, 0, True, 2.3),
        (carlos, carolina, "Alpina S.A.", f(22), "09:00", "Recreación Corporativa", ESTADO_PENDIENTE, 0, True, 2.5),
        (laura, carolina, "Postobón", f(23), "07:30", "Pausa Activa", ESTADO_PENDIENTE, 0, True, 1.7),
        (laura, carolina, "Banco Agrario", f(22), "18:00", "Dance Ball Fit", ESTADO_VALIDACION, 0, None, None),
        (carlos, carolina, "Alpina S.A.", f(23), "17:00", "Cardio Rumba", ESTADO_VALIDACION, 0, None, None),
        (sofia, andres, "Clínica Tolima", f(24), "10:00", "Pausa Activa", ESTADO_VALIDACION, 0, None, None),
        (laura, carolina, "Alkosto Ibagué", f(18), "18:30", "Dance Ball Fit", ESTADO_POR_CORREGIR, 1, False, None),
        (carlos, carolina, "Coomeva", f(19), "15:00", "Rumba Dorada", ESTADO_POR_CORREGIR, 1, False, None),
        (laura, carolina, "Banco Agrario", f(28), "14:00", "Recreación Corporativa", ESTADO_DEVUELTA_RECREACION, 1, True, 2.4),
        (mateo, andres, "Alpina S.A.", f(26), "11:00", "Pausa Activa", ESTADO_DEVUELTA_RECREACION, 1, True, 2.7),
        (sofia, andres, "Postobón", f(21), "18:00", "Dance Ball Fit", ESTADO_PROGRAMADO, 1, False, 3.8),
        (mateo, andres, "Clínica Tolima", f(15), "15:00", "Pausa Activa", ESTADO_FINALIZADO, 0, True, 1.5),
    ]

    ahora = datetime.now(timezone.utc)
    for promo, gestor, empresa, fecha, hora, tipo, estado, devs, primer, horas in muestras:
        sol = _solicitud_base(empresa, fecha, hora, tipo, promo.id, gestor.id, estado)
        sol.veces_devuelta = devs
        sol.aprobada_primer_intento = primer
        entrada = ahora - timedelta(hours=(horas or 1) + 1)
        sol.fecha_entrada_validacion = entrada
        if horas is not None:
            sol.fecha_validacion_comercial = entrada + timedelta(hours=horas)
        if estado == ESTADO_POR_CORREGIR:
            sol.motivo_devolucion = "Falta la dirección exacta del evento y el número de asistentes."
        if estado == ESTADO_DEVUELTA_RECREACION:
            sol.motivo_devolucion = "Recreación no tiene disponibilidad de recreadores ese día; proponer otra hora."
        db.add(sol)
        db.flush()
        _evento(db, sol, promo.id, ACCION_RADICADA, None, ESTADO_VALIDACION, cuando=entrada)
        if horas is not None:
            decision = entrada + timedelta(hours=horas)
            if primer is False and estado != ESTADO_DEVUELTA_RECREACION:
                _evento(db, sol, gestor.id, ACCION_DEVUELTA_GESTOR, ESTADO_VALIDACION, ESTADO_POR_CORREGIR,
                        "Ajustar datos de la solicitud", cuando=decision)
            else:
                _evento(db, sol, gestor.id, ACCION_CONFIRMADA, ESTADO_VALIDACION, ESTADO_PENDIENTE, cuando=decision)
        if estado == ESTADO_DEVUELTA_RECREACION:
            _evento(
                db, sol, None, ACCION_DEVUELTA_RECREACION, ESTADO_PENDIENTE, ESTADO_DEVUELTA_RECREACION,
                sol.motivo_devolucion, cuando=ahora - timedelta(hours=3),
            )
        if estado == ESTADO_POR_CORREGIR:
            _evento(
                db, sol, gestor.id, ACCION_DEVUELTA_GESTOR, ESTADO_VALIDACION, ESTADO_POR_CORREGIR,
                sol.motivo_devolucion, cuando=ahora - timedelta(hours=5),
            )

    # Actividad antigua para cartera dormida (>= 60 días).
    viejas = [
        ("Hotel Estelar Altamira", (hoy - timedelta(days=78)).isoformat(), laura, carolina),
        ("Terminal de Transportes", (hoy - timedelta(days=92)).isoformat(), carlos, carolina),
        ("Cementos Diamante", (hoy - timedelta(days=116)).isoformat(), sofia, andres),
    ]
    for empresa, fecha, promo, gestor in viejas:
        sol = _solicitud_base(empresa, fecha, "09:00", "Pausa Activa", promo.id, gestor.id, ESTADO_FINALIZADO)
        sol.aprobada_primer_intento = True
        sol.fecha_validacion_comercial = datetime.now(timezone.utc) - timedelta(days=80)
        db.add(sol)

    # Internas de Recreación para el calendario completo.
    internas = [
        ("CRU · Clases regulares", f(2), "08:00"),
        ("Años Dorados · Rumba", f(3), "09:00"),
        ("Gimnasio · Funcional", f(4), "06:00"),
        ("Comedor · Pausa activa", f(8), "12:00"),
        ("CRU · Novena navideña", f(24), "16:00"),
    ]
    admin = db.query(User).filter(User.is_admin == True).first()  # noqa: E712
    admin_id = admin.id if admin else laura.id
    for nombre, fecha, hora in internas:
        sol = _solicitud_base(nombre, fecha, hora, "Programa interno", admin_id, None, ESTADO_PROGRAMADO)
        sol.categoria_origen = "administrativo"
        sol.categoria_origen_motivo = "Actividad interna de Recreación"
        db.add(sol)

    logger.info("Dataset comercial de demostración creado")


def _proximo_habil(dias=3) -> str:
    d = date.today() + timedelta(days=dias)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.isoformat()


def _snapshot_demo(db, sol, promo, gestor, estado_final, version=1):
    recreadores = []
    if sol.recreador_id:
        rec = db.query(User).filter(User.id == sol.recreador_id).first()
        if rec:
            recreadores.append({"id": rec.id, "username": rec.username, "nombre": rec.full_name or rec.username})
    snap = SolicitudReprogramacion(
        solicitud_id=sol.id,
        version=version,
        fecha_evento_anterior=sol.fecha_evento,
        hora_inicio_anterior=sol.hora_inicio,
        hora_fin_anterior=sol.hora_fin,
        tipo_servicio_anterior=sol.tipo_servicio,
        fecha_evento_nueva=_proximo_habil(8),
        hora_inicio_nueva="09:00",
        hora_fin_nueva="11:00",
        tipo_servicio_nueva="Pausa Activa",
        recreadores_anteriores=json.dumps(recreadores, ensure_ascii=False),
        horas_anteriores=json.dumps({
            "hora_inicio": sol.hora_inicio, "hora_fin": sol.hora_fin, "horas_extra": [],
        }),
        estado_anterior=sol.estado,
        solicitado_por_id=promo.id,
        motivo="La empresa pidió mover la actividad a otro día.",
        estado_circuito=estado_final,
    )
    db.add(snap)
    anterior = sol.estado
    sol.fecha_evento = snap.fecha_evento_nueva
    sol.hora_inicio = "09:00"
    sol.hora_fin = "11:00"
    sol.tipo_servicio = "Pausa Activa"
    sol.motivo_reprogramacion = snap.motivo
    sol.estado = estado_final
    sol.recreador_id = None
    sol.recreadores = []
    _evento(db, sol, promo.id, ACCION_REPROGRAMACION_SOLICITADA, anterior, ESTADO_REPROG_COMERCIAL, snap.motivo)
    if estado_final == ESTADO_REPROG_RECREACION:
        _evento(db, sol, gestor.id, ACCION_REPROGRAMACION_APROBADA_GESTOR, ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION)


def _solicitud_demo_reprog(laura, carolina, empresa, fecha, tipo, estado):
    sol = _solicitud_base(empresa, fecha, "10:00", tipo, laura.id, carolina.id, estado)
    sol.hora_fin = "12:00"
    sol.aprobada_primer_intento = True
    sol.fecha_validacion_comercial = datetime.now(timezone.utc)
    return sol


def _asegurar_demo_reprogramacion(db, users_by_name) -> None:
    """Deja ejemplos visibles de reprogramación sin duplicar en cada arranque."""
    if db.query(SolicitudReprogramacion).count() > 0:
        return
    laura = users_by_name.get("promotor1")
    carolina = users_by_name.get("carolina.vargas")
    if not laura or not carolina:
        return
    recreador = db.query(User).filter(User.is_recreador == True, User.is_active == True).first()  # noqa: E712

    vigente = _solicitud_demo_reprog(
        laura, carolina, "Caja Honor Tolima", _proximo_habil(5), "Cardio Rumba", ESTADO_PROGRAMADO,
    )
    if recreador:
        vigente.recreador_id = recreador.id
        vigente.recreadores = [recreador]
    db.add(vigente)

    gestor_q = _solicitud_demo_reprog(
        laura, carolina, "SENA Regional Tolima", _proximo_habil(6), "Rumba Kids", ESTADO_PROGRAMADO,
    )
    recreacion_q = _solicitud_demo_reprog(
        laura, carolina, "Universidad del Tolima", _proximo_habil(7), "Dance Ball Fit", ESTADO_PROGRAMADO,
    )
    if recreador:
        gestor_q.recreador_id = recreador.id
        gestor_q.recreadores = [recreador]
        recreacion_q.recreador_id = recreador.id
        recreacion_q.recreadores = [recreador]
    db.add(gestor_q)
    db.add(recreacion_q)
    db.flush()
    _snapshot_demo(db, gestor_q, laura, carolina, ESTADO_REPROG_COMERCIAL)
    _snapshot_demo(db, recreacion_q, laura, carolina, ESTADO_REPROG_RECREACION)
    logger.info("Ejemplos de reprogramación de demostración creados")


def asegurar_equipo_comercial() -> None:
    db = SessionLocal()
    try:
        password = _password()
        if not password:
            logger.warning(
                "SEED_PASSWORD_DEFAULT vacía: se omite la creación de usuarios demo comerciales."
            )
        password_hash = get_password_hash(password) if password else None
        users_by_name = {}
        for data in EQUIPO:
            if password_hash:
                users_by_name[data["username"]] = _upsert_user(db, data, password_hash)
            else:
                existente = _buscar_usuario(db, data["username"], data["email"])
                if existente:
                    users_by_name[data["username"]] = _upsert_user(db, data, existente.hashed_password)
        db.flush()
        for data in EQUIPO:
            gestor_username = data.get("gestor_username")
            if (
                gestor_username
                and data["username"] in users_by_name
                and gestor_username in users_by_name
            ):
                users_by_name[data["username"]].gestor_id = users_by_name[gestor_username].id

        for nombre, nit in EMPRESAS:
            if not db.query(Empresa).filter(Empresa.nit == nit).first():
                emp = Empresa(nombre=nombre, nit=nit)
                # Empresas "nuevas del mes" y dormidas: se ajusta created_at.
                if nombre in {"SENA Regional Tolima", "Caja Honor Tolima"}:
                    emp.created_at = datetime.now(timezone.utc)
                elif nombre in {"Hotel Estelar Altamira", "Terminal de Transportes", "Cementos Diamante"}:
                    emp.created_at = datetime.now(timezone.utc) - timedelta(days=200)
                db.add(emp)

        db.flush()
        requeridos = ("promotor1", "carlos.mendez", "sofia.ruiz", "mateo.pardo", "carolina.vargas", "andres.morales")
        if all(users_by_name.get(nombre) for nombre in requeridos):
            _sembrar_demo(db, users_by_name)
            _asegurar_demo_reprogramacion(db, users_by_name)
        db.commit()
    except IntegrityError:
        db.rollback()
        logger.info("Seed comercial: se omitieron duplicados ya existentes")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
