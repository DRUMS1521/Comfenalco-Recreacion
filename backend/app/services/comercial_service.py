"""Flujo de validación comercial, alcance por rol y estadísticas reales."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.estados import (
    ACCION_CONFIRMADA,
    ACCION_DEVUELTA_AL_PROMOTOR,
    ACCION_DEVUELTA_GESTOR,
    ACCION_DEVUELTA_RECREACION,
    ACCION_RADICADA,
    ACCION_REENVIADA_PROMOTOR,
    ACCION_SOLUCIONADA,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
    ESTADOS_OCULTOS_RECREACION,
    ESTADOS_VALIDADOS_COMERCIALMENTE,
)
from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
)
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud, SolicitudEvento
from app.models.user import User
from app.schemas.solicitud import SolicitudCampos, SolicitudResponse
from app.services.solicitud_service import (
    _enrich,
    _enrich_many,
    excluir_administrativas,
    get_solicitud_orm,
    reservar_estado,
)


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _naive(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def registrar_evento(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    accion: str,
    estado_anterior: Optional[str],
    estado_nuevo: Optional[str],
    motivo: Optional[str] = None,
) -> SolicitudEvento:
    evento = SolicitudEvento(
        solicitud_id=sol.id,
        actor_id=actor.id if actor else None,
        accion=accion,
        estado_anterior=estado_anterior,
        estado_nuevo=estado_nuevo,
        motivo=motivo,
    )
    db.add(evento)
    return evento


def ids_promotores_de_gestor(db: Session, gestor_id: int) -> List[int]:
    filas = (
        db.query(User.id)
        .filter(
            User.gestor_id == gestor_id,
            User.is_active == True,  # noqa: E712
        )
        .all()
    )
    return [f[0] for f in filas]


def solicitud_es_comercial(db: Session, sol: Solicitud) -> bool:
    creador = db.query(User).filter(User.id == sol.user_id).first()
    return es_promotor_comercial(creador) or bool(sol.gestor_id) or sol.estado in {
        ESTADO_VALIDACION,
        ESTADO_DEVUELTA_RECREACION,
        ESTADO_REPROG_COMERCIAL,
        ESTADO_REPROG_RECREACION,
    }


def usuario_puede_ver_comercial(db: Session, sol: Solicitud, user: User) -> bool:
    if user.is_admin or es_jefe_mercadeo(user):
        return True
    if es_promotor_comercial(user):
        return sol.user_id == user.id
    if es_gestor_comercial(user):
        if sol.user_id == user.id:
            return True
        ids = set(ids_promotores_de_gestor(db, user.id))
        return sol.user_id in ids or sol.gestor_id == user.id
    return False


def aplicar_alcance_comercial(query, db: Session, user: User):
    if user.is_admin or es_jefe_mercadeo(user):
        return query
    if es_gestor_comercial(user):
        ids = ids_promotores_de_gestor(db, user.id)
        if not ids:
            return query.filter(Solicitud.id == -1)
        return query.filter(
            or_(Solicitud.user_id.in_(ids), Solicitud.gestor_id == user.id)
        )
    if es_promotor_comercial(user):
        return query.filter(Solicitud.user_id == user.id)
    return query.filter(Solicitud.user_id == user.id)


def iniciar_flujo_comercial(db: Session, sol: Solicitud, creador: User) -> None:
    """El promotor radica: entra a validación comercial de SU gestor."""
    if not es_promotor_comercial(creador):
        return
    if not creador.gestor_id:
        raise ValueError(
            "No tienes un Gestor Comercial asignado. Pide a administración que te asigne uno."
        )
    gestor = db.query(User).filter(User.id == creador.gestor_id).first()
    if not gestor or not es_gestor_comercial(gestor) or not gestor.is_active:
        raise ValueError("El Gestor Comercial asignado no está disponible")
    ahora = _ahora()
    sol.estado = ESTADO_VALIDACION
    sol.gestor_id = creador.gestor_id
    sol.fecha_entrada_validacion = ahora
    sol.motivo_devolucion = None
    sol.veces_devuelta = sol.veces_devuelta or 0
    db.flush()
    registrar_evento(db, sol, creador, ACCION_RADICADA, None, ESTADO_VALIDACION)


def _exigir_gestor_de(db: Session, sol: Solicitud, gestor: User) -> None:
    if not es_gestor_comercial(gestor):
        raise PermissionError("Solo el Gestor Comercial puede validar solicitudes")
    ids = set(ids_promotores_de_gestor(db, gestor.id))
    if sol.user_id not in ids and sol.gestor_id != gestor.id:
        raise PermissionError("Esta solicitud no pertenece a tus promotores")


def _aplicar_campos(sol: Solicitud, data: SolicitudCampos) -> None:
    payload = data.model_dump()
    payload.pop("nota", None)
    from sqlalchemy.orm import object_session
    from app.services.empresa_service import validar_sede_solicitud

    db = object_session(sol)
    if db is not None:
        validar_sede_solicitud(
            db,
            payload.get("empresa_id"),
            payload.get("sucursal_id"),
            exigir_activa=False,
        )
    for campo, valor in payload.items():
        setattr(sol, campo, valor)


def confirmar_validacion(db: Session, solicitud_id: int, gestor: User) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _exigir_gestor_de(db, sol, gestor)
    if sol.estado != ESTADO_VALIDACION:
        raise ValueError("Solo se confirman solicitudes en validación comercial")
    if not reservar_estado(db, sol.id, ESTADO_VALIDACION, ESTADO_PENDIENTE):
        db.rollback()
        raise ValueError("Solo se confirman solicitudes en validación comercial")
    db.refresh(sol)
    anterior = ESTADO_VALIDACION
    ahora = _ahora()
    if sol.aprobada_primer_intento is None:
        sol.aprobada_primer_intento = (sol.veces_devuelta or 0) == 0
    sol.fecha_validacion_comercial = ahora
    sol.motivo_devolucion = None
    registrar_evento(db, sol, gestor, ACCION_CONFIRMADA, anterior, ESTADO_PENDIENTE)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db)


def devolver_al_promotor(
    db: Session,
    solicitud_id: int,
    gestor: User,
    motivo: str,
    desde_recreacion: bool = False,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _exigir_gestor_de(db, sol, gestor)
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo es obligatorio")
    if desde_recreacion:
        if sol.estado != ESTADO_DEVUELTA_RECREACION:
            raise ValueError("Solo se devuelven al promotor las solicitudes devueltas por Recreación")
        esperado = ESTADO_DEVUELTA_RECREACION
        accion = ACCION_DEVUELTA_AL_PROMOTOR
    else:
        if sol.estado != ESTADO_VALIDACION:
            raise ValueError("Solo se devuelven solicitudes en validación comercial")
        esperado = ESTADO_VALIDACION
        accion = ACCION_DEVUELTA_GESTOR
    if not reservar_estado(db, sol.id, esperado, ESTADO_POR_CORREGIR):
        db.rollback()
        raise ValueError("La solicitud ya cambió de estado")
    db.refresh(sol)
    if not desde_recreacion:
        if sol.aprobada_primer_intento is None:
            sol.aprobada_primer_intento = False
        sol.fecha_validacion_comercial = _ahora()
    anterior = esperado
    sol.motivo_devolucion = motivo
    sol.veces_devuelta = (sol.veces_devuelta or 0) + 1
    registrar_evento(db, sol, gestor, accion, anterior, ESTADO_POR_CORREGIR, motivo)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db)


def solucionar_y_reenviar(
    db: Session,
    solicitud_id: int,
    gestor: User,
    data: Optional[SolicitudCampos] = None,
    nota: Optional[str] = None,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _exigir_gestor_de(db, sol, gestor)
    if sol.estado != ESTADO_DEVUELTA_RECREACION:
        raise ValueError("Solo se solucionan solicitudes devueltas por Recreación")
    if not reservar_estado(db, sol.id, ESTADO_DEVUELTA_RECREACION, ESTADO_PENDIENTE):
        db.rollback()
        raise ValueError("Solo se solucionan solicitudes devueltas por Recreación")
    db.refresh(sol)
    if data is not None:
        _aplicar_campos(sol, data)
    anterior = ESTADO_DEVUELTA_RECREACION
    sol.motivo_devolucion = None
    if nota:
        extra = (sol.observaciones or "").strip()
        sol.observaciones = f"{extra}\n[Gestor] {nota}".strip() if extra else f"[Gestor] {nota}"
    registrar_evento(db, sol, gestor, ACCION_SOLUCIONADA, anterior, ESTADO_PENDIENTE, nota)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db)


def corregir_y_reenviar(
    db: Session,
    solicitud_id: int,
    promotor: User,
    data: SolicitudCampos,
) -> SolicitudResponse:
    if not es_promotor_comercial(promotor):
        raise PermissionError("Solo el Promotor Comercial puede corregir y reenviar")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.user_id != promotor.id:
        raise PermissionError("Solo puedes corregir tus propias solicitudes")
    if sol.estado != ESTADO_POR_CORREGIR:
        raise ValueError("Solo se corrigen solicitudes en estado Por corregir")
    if not reservar_estado(db, sol.id, ESTADO_POR_CORREGIR, ESTADO_VALIDACION):
        db.rollback()
        raise ValueError("Solo se corrigen solicitudes en estado Por corregir")
    db.refresh(sol)
    _aplicar_campos(sol, data)
    anterior = ESTADO_POR_CORREGIR
    sol.gestor_id = promotor.gestor_id or sol.gestor_id
    sol.fecha_entrada_validacion = _ahora()
    sol.motivo_devolucion = None
    sol.motivo_congelacion = None
    registrar_evento(db, sol, promotor, ACCION_REENVIADA_PROMOTOR, anterior, ESTADO_VALIDACION)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db)


def recreacion_devuelve(
    db: Session,
    sol: Solicitud,
    admin: User,
    motivo: Optional[str],
) -> None:
    """Recreación devuelve una solicitud comercial al Gestor, no al Promotor."""
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo es obligatorio para devolver la solicitud")
    anterior = sol.estado
    sol.estado = ESTADO_DEVUELTA_RECREACION
    sol.motivo_devolucion = motivo
    sol.veces_devuelta = (sol.veces_devuelta or 0) + 1
    registrar_evento(
        db, sol, admin, ACCION_DEVUELTA_RECREACION, anterior, ESTADO_DEVUELTA_RECREACION, motivo
    )


def _periodo(fecha_desde: Optional[str], fecha_hasta: Optional[str]):
    return fecha_desde, fecha_hasta


def _filtrar_solicitudes(
    db: Session,
    user: User,
    *,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    gestor_id: Optional[int] = None,
    promotor_id: Optional[int] = None,
    empresa: Optional[str] = None,
    tipo: Optional[str] = None,
    estado: Optional[str] = None,
    incluir_administrativo: bool = False,
) -> List[Solicitud]:
    query = db.query(Solicitud).filter(Solicitud.estado != "eliminado")
    query = aplicar_alcance_comercial(query, db, user)
    query = excluir_administrativas(query, incluir_administrativo)
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= fecha_desde)
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= fecha_hasta)
    if empresa:
        query = query.filter(Solicitud.empresa.ilike(f"%{empresa.strip()}%"))
    if tipo:
        query = query.filter(Solicitud.tipo_servicio == tipo)
    if estado:
        query = query.filter(Solicitud.estado == estado)
    if promotor_id:
        if es_gestor_comercial(user):
            if promotor_id not in ids_promotores_de_gestor(db, user.id):
                return []
        query = query.filter(Solicitud.user_id == promotor_id)
    if gestor_id and (user.is_admin or es_jefe_mercadeo(user)):
        ids = ids_promotores_de_gestor(db, gestor_id)
        if not ids:
            return []
        query = query.filter(Solicitud.user_id.in_(ids))
    return query.all()


def _pct(num: int, den: int) -> Optional[float]:
    if not den:
        return None
    return round(num * 100.0 / den, 1)


def _horas_validacion(sol: Solicitud) -> Optional[float]:
    eventos = list(sol.eventos or [])
    entradas = [
        e for e in eventos
        if e.accion in (ACCION_RADICADA, ACCION_REENVIADA_PROMOTOR) and e.created_at
    ]
    decisiones = [
        e for e in eventos
        if e.accion in (ACCION_CONFIRMADA, ACCION_DEVUELTA_GESTOR) and e.created_at
    ]
    if not entradas or not decisiones:
        inicio = _naive(sol.fecha_entrada_validacion)
        fin = _naive(sol.fecha_validacion_comercial)
        if inicio and fin and fin >= inicio:
            return (fin - inicio).total_seconds() / 3600.0
        return None
    horas = []
    for decision in decisiones:
        previas = [e for e in entradas if _naive(e.created_at) <= _naive(decision.created_at)]
        if not previas:
            continue
        inicio = _naive(previas[-1].created_at)
        fin = _naive(decision.created_at)
        if inicio and fin and fin >= inicio:
            horas.append((fin - inicio).total_seconds() / 3600.0)
    if not horas:
        return None
    return sum(horas) / len(horas)


def _fue_validada(sol: Solicitud) -> bool:
    return sol.estado in ESTADOS_VALIDADOS_COMERCIALMENTE or bool(sol.fecha_validacion_comercial)


def _revisada(sol: Solicitud) -> bool:
    return sol.aprobada_primer_intento is not None or (sol.veces_devuelta or 0) > 0 or _fue_validada(sol)


def _users_by_id(db: Session, ids: Iterable[int]) -> Dict[int, User]:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    return {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}


def catalogos_comerciales(db: Session, user: User) -> Dict[str, Any]:
    gestores = (
        db.query(User)
        .filter(User.is_active == True)  # noqa: E712
        .all()
    )
    gestores = [u for u in gestores if es_gestor_comercial(u)]
    promotores = [
        u for u in db.query(User).filter(User.is_active == True).all()  # noqa: E712
        if es_promotor_comercial(u)
    ]
    if es_gestor_comercial(user):
        promotores = [p for p in promotores if p.gestor_id == user.id]
        gestores = [g for g in gestores if g.id == user.id]
    elif es_promotor_comercial(user):
        promotores = [p for p in promotores if p.id == user.id]
        gestores = [g for g in gestores if g.id == user.gestor_id]
    empresas = db.query(Empresa).order_by(Empresa.nombre).all()
    tipos = [
        r[0]
        for r in db.query(Solicitud.tipo_servicio).distinct().all()
        if r[0]
    ]
    tipos_base = [
        "Pausa Activa", "Cardio Rumba", "Recreación Corporativa",
        "Carrera de Observación", "Dance Ball Fit", "Rumba Kids", "Rumba Dorada",
    ]
    for t in tipos_base:
        if t not in tipos:
            tipos.append(t)
    return {
        "gestores": [
            {
                "id": g.id,
                "nombre": g.full_name or g.username,
                "promotores": [
                    {"id": p.id, "nombre": p.full_name or p.username}
                    for p in promotores if p.gestor_id == g.id
                ],
            }
            for g in gestores
        ],
        "promotores": [
            {
                "id": p.id,
                "nombre": p.full_name or p.username,
                "gestor_id": p.gestor_id,
            }
            for p in promotores
        ],
        "empresas": [{"id": e.id, "nombre": e.nombre, "nit": e.nit} for e in empresas],
        "tipos": tipos,
        "gestor_actual": (
            {
                "id": user.id,
                "nombre": user.full_name or user.username,
                "promotores": [
                    {"id": p.id, "nombre": p.full_name or p.username}
                    for p in promotores if p.gestor_id == user.id
                ],
            }
            if es_gestor_comercial(user)
            else None
        ),
        "mi_gestor": (
            {
                "id": user.gestor_id,
                "nombre": (
                    db.query(User).filter(User.id == user.gestor_id).first().full_name
                    if user.gestor_id else None
                ),
            }
            if es_promotor_comercial(user)
            else None
        ),
    }


def dashboard_comercial(
    db: Session,
    user: User,
    **filtros,
) -> Dict[str, Any]:
    sols = _filtrar_solicitudes(db, user, **filtros)
    radicadas = len(sols)
    validadas = sum(1 for s in sols if _fue_validada(s))
    finalizadas = sum(1 for s in sols if s.estado == ESTADO_FINALIZADO)
    revisadas = [s for s in sols if _revisada(s)]
    primer = sum(1 for s in revisadas if s.aprobada_primer_intento is True)
    con_dev = sum(1 for s in sols if (s.veces_devuelta or 0) > 0)
    horas = [h for h in (_horas_validacion(s) for s in sols) if h is not None]
    tiempo_prom = round(sum(horas) / len(horas), 1) if horas else None

    creadores = _users_by_id(db, [s.user_id for s in sols])
    gestores_ids = {u.gestor_id for u in creadores.values() if u.gestor_id}
    gestores_ids |= {s.gestor_id for s in sols if s.gestor_id}
    gestores = _users_by_id(db, gestores_ids)

    por_promotor: Dict[int, List[Solicitud]] = defaultdict(list)
    for s in sols:
        por_promotor[s.user_id].append(s)

    ranking = []
    for pid, items in por_promotor.items():
        creador = creadores.get(pid)
        if not creador or not es_promotor_comercial(creador):
            continue
        rev = [s for s in items if _revisada(s)]
        ranking.append({
            "promotor_id": pid,
            "promotor": creador.full_name or creador.username,
            "gestor_id": creador.gestor_id,
            "gestor": (
                (gestores.get(creador.gestor_id).full_name or gestores.get(creador.gestor_id).username)
                if creador.gestor_id and gestores.get(creador.gestor_id) else None
            ),
            "radicadas": len(items),
            "validadas": sum(1 for s in items if _fue_validada(s)),
            "finalizadas": sum(1 for s in items if s.estado == ESTADO_FINALIZADO),
            "devoluciones": sum(1 for s in items if (s.veces_devuelta or 0) > 0),
            "pct_devoluciones": _pct(sum(1 for s in items if (s.veces_devuelta or 0) > 0), len(items)),
            "revisadas": len(rev),
            "aprobadas_primer_intento": sum(1 for s in rev if s.aprobada_primer_intento is True),
            "pct_aprobacion_primer_intento": _pct(
                sum(1 for s in rev if s.aprobada_primer_intento is True), len(rev)
            ),
            "por_validar": sum(1 for s in items if s.estado == ESTADO_VALIDACION),
        })
    ranking.sort(key=lambda r: (-r["radicadas"], r["promotor"] or ""))

    equipos = []
    if user.is_admin or es_jefe_mercadeo(user) or es_gestor_comercial(user):
        gestores_lista = [
            u for u in db.query(User).filter(User.is_active == True).all()  # noqa: E712
            if es_gestor_comercial(u)
        ]
        if es_gestor_comercial(user):
            gestores_lista = [g for g in gestores_lista if g.id == user.id]
        if filtros.get("gestor_id") and (user.is_admin or es_jefe_mercadeo(user)):
            gestores_lista = [g for g in gestores_lista if g.id == filtros["gestor_id"]]
        for i, g in enumerate(gestores_lista, start=1):
            ids = set(ids_promotores_de_gestor(db, g.id))
            items = [s for s in sols if s.user_id in ids]
            hs = [h for h in (_horas_validacion(s) for s in items) if h is not None]
            promos = [
                u.full_name or u.username
                for u in db.query(User).filter(User.id.in_(ids)).all()
            ] if ids else []
            equipos.append({
                "gestor_id": g.id,
                "equipo": f"Equipo {i}",
                "gestor": g.full_name or g.username,
                "promotores": promos,
                "radicadas": len(items),
                "validadas": sum(1 for s in items if _fue_validada(s)),
                "finalizadas": sum(1 for s in items if s.estado == ESTADO_FINALIZADO),
                "pct_cumplimiento": _pct(
                    sum(1 for s in items if s.estado == ESTADO_FINALIZADO),
                    sum(1 for s in items if _fue_validada(s)),
                ),
                "pct_devoluciones": _pct(
                    sum(1 for s in items if (s.veces_devuelta or 0) > 0), len(items)
                ),
                "tiempo_promedio_horas": round(sum(hs) / len(hs), 1) if hs else None,
            })

    mix: Dict[str, int] = defaultdict(int)
    por_empresa: Dict[str, int] = defaultdict(int)
    tendencia: Dict[str, Dict[str, int]] = defaultdict(lambda: {"radicadas": 0, "validadas": 0, "finalizadas": 0})
    for s in sols:
        mix[s.tipo_servicio or "Otro"] += 1
        por_empresa[s.empresa] += 1
        mes = (s.fecha_evento or "")[:7]
        if mes:
            tendencia[mes]["radicadas"] += 1
            if _fue_validada(s):
                tendencia[mes]["validadas"] += 1
            if s.estado == ESTADO_FINALIZADO:
                tendencia[mes]["finalizadas"] += 1

    cobertura = _cobertura_empresas(db, sols, filtros.get("fecha_desde"), filtros.get("fecha_hasta"))

    empresas_mes = set()
    hoy = date.today()
    mes_actual = f"{hoy.year:04d}-{hoy.month:02d}"
    for s in sols:
        if (s.fecha_evento or "").startswith(mes_actual) or (
            s.created_at and str(s.created_at)[:7] == mes_actual
        ):
            empresas_mes.add(s.empresa)

    return {
        "kpis": {
            "radicadas": radicadas,
            "validadas": validadas,
            "finalizadas": finalizadas,
            "pct_cumplimiento": _pct(finalizadas, validadas),
            "pct_validadas": _pct(validadas, radicadas),
            "pct_finalizadas": _pct(finalizadas, radicadas),
            "por_validar": sum(1 for s in sols if s.estado == ESTADO_VALIDACION),
            "devueltas_recreacion": sum(1 for s in sols if s.estado == ESTADO_DEVUELTA_RECREACION),
            "en_correccion": sum(1 for s in sols if s.estado == ESTADO_POR_CORREGIR),
            "reprogramaciones_por_validar": sum(1 for s in sols if s.estado == ESTADO_REPROG_COMERCIAL),
            "reprogramaciones_recreacion": sum(1 for s in sols if s.estado == ESTADO_REPROG_RECREACION),
            "tiempo_promedio_horas": tiempo_prom,
            "pct_aprobacion_primer_intento": _pct(primer, len(revisadas)),
            "revisadas": len(revisadas),
            "pct_devoluciones": _pct(con_dev, radicadas),
            "empresas_atendidas_mes": len(empresas_mes) if es_promotor_comercial(user) else cobertura["empresas_con_solicitud"],
        },
        "ranking_promotores": ranking,
        "equipos": equipos,
        "mix_tipos": [
            {"tipo": t, "cantidad": n, "pct": _pct(n, radicadas)}
            for t, n in sorted(mix.items(), key=lambda kv: -kv[1])
        ],
        "cobertura": cobertura,
        "tendencia": [
            {"mes": mes, **vals}
            for mes, vals in sorted(tendencia.items())
        ],
        "empresas_ranking": [
            {"empresa": e, "cantidad": n}
            for e, n in sorted(por_empresa.items(), key=lambda kv: -kv[1])
        ],
    }


def _cobertura_empresas(
    db: Session,
    sols: Sequence[Solicitud],
    fecha_desde: Optional[str],
    fecha_hasta: Optional[str],
) -> Dict[str, Any]:
    hoy = date.today()
    empresas = db.query(Empresa).all()
    # Última actividad real: cualquier solicitud no eliminada, sin recortar al periodo.
    todas = (
        db.query(Solicitud)
        .filter(Solicitud.estado != "eliminado")
        .all()
    )
    ultima: Dict[str, str] = {}
    for s in todas:
        clave = (s.empresa or "").strip().lower()
        fecha = s.fecha_evento or ""
        if clave and fecha and fecha > ultima.get(clave, ""):
            ultima[clave] = fecha

    mes_ref = (fecha_hasta or fecha_desde or hoy.isoformat())[:7]
    nuevas = []
    dormidas = []
    sin_actividad = []
    for emp in empresas:
        creada = emp.created_at.date() if emp.created_at else None
        if creada and f"{creada.year:04d}-{creada.month:02d}" == mes_ref:
            nuevas.append({
                "id": emp.id,
                "nombre": emp.nombre,
                "nit": emp.nit,
                "creada": creada.isoformat(),
            })
        clave = emp.nombre.strip().lower()
        last = ultima.get(clave)
        if last:
            try:
                dias = (hoy - date.fromisoformat(last)).days
            except ValueError:
                dias = None
            if dias is not None and dias >= 60:
                dormidas.append({
                    "id": emp.id,
                    "nombre": emp.nombre,
                    "ultima": last,
                    "dias": dias,
                })
        else:
            if creada:
                dias = (hoy - creada).days
            else:
                dias = None
            sin_actividad.append({
                "id": emp.id,
                "nombre": emp.nombre,
                "creada": creada.isoformat() if creada else None,
                "dias": dias,
            })
            if dias is not None and dias >= 60:
                dormidas.append({
                    "id": emp.id,
                    "nombre": emp.nombre,
                    "ultima": None,
                    "dias": dias,
                })
    dormidas.sort(key=lambda e: -(e["dias"] or 0))
    top = sorted(
        [{"empresa": e, "cantidad": n} for e, n in
         defaultdict(int, {s.empresa: 0 for s in sols}).items()],
        key=lambda x: -x["cantidad"],
    )
    conteo: Dict[str, int] = defaultdict(int)
    for s in sols:
        conteo[s.empresa] += 1
    top = [
        {"empresa": e, "cantidad": n}
        for e, n in sorted(conteo.items(), key=lambda kv: -kv[1])
    ]
    return {
        "top_activas": top[:8],
        "empresas_con_solicitud": len(conteo),
        "nuevas_del_mes": nuevas,
        "cartera_dormida": dormidas,
        "nuevas_sin_actividad": [e for e in sin_actividad if e["nombre"] in {n["nombre"] for n in nuevas}],
    }


def cola_gestor(db: Session, gestor: User, **filtros) -> Dict[str, Any]:
    if not es_gestor_comercial(gestor):
        raise PermissionError("Solo el Gestor Comercial tiene cola de validación")
    sols = _filtrar_solicitudes(db, gestor, **filtros)
    users = _users_by_id(db, [s.user_id for s in sols])
    enriquecidas = {item.id: item.model_dump() for item in _enrich_many(sols, db)}

    def serial(s: Solicitud) -> Dict[str, Any]:
        data = enriquecidas[s.id]
        creador = users.get(s.user_id)
        data["promotor_nombre"] = (creador.full_name or creador.username) if creador else None
        data["reenviada"] = (s.veces_devuelta or 0) > 0 and s.estado == ESTADO_VALIDACION
        data["es_reprogramacion"] = s.estado in {
            ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION,
        } or bool(s.reprogramaciones)
        return data

    return {
        "en_validacion": [serial(s) for s in sols if s.estado == ESTADO_VALIDACION],
        "reprogramaciones": [serial(s) for s in sols if s.estado == ESTADO_REPROG_COMERCIAL],
        "devueltas_recreacion": [serial(s) for s in sols if s.estado == ESTADO_DEVUELTA_RECREACION],
        "en_correccion": [serial(s) for s in sols if s.estado == ESTADO_POR_CORREGIR],
    }


def listar_comercial(db: Session, user: User, **filtros) -> List[Dict[str, Any]]:
    sols = _filtrar_solicitudes(db, user, **filtros)
    users = _users_by_id(db, [s.user_id for s in sols])
    enriquecidas = {item.id: item.model_dump() for item in _enrich_many(sols, db)}
    out = []
    for s in sorted(sols, key=lambda x: (x.fecha_evento or "", x.hora_inicio or ""), reverse=True):
        data = enriquecidas[s.id]
        creador = users.get(s.user_id)
        data["promotor_nombre"] = (creador.full_name or creador.username) if creador else None
        data["es_reprogramacion"] = bool(s.reprogramaciones) or s.estado in {
            ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION,
        }
        # De cara al usuario, las devoluciones se muestran como "Por corregir".
        # El estado interno sigue distinguiendo si le toca al Promotor o al Gestor.
        if s.estado == ESTADO_DEVUELTA_RECREACION:
            data["estado_visible"] = ESTADO_POR_CORREGIR
            data["solo_lectura"] = True
        else:
            data["estado_visible"] = s.estado
            data["solo_lectura"] = False
        out.append(data)
    return out


def _recreadores_de(sol: Solicitud, users: Dict[int, User]) -> List[Dict[str, Any]]:
    """Recreadores asignados: relación M2M y, si falta, el recreador primario."""
    asignados: List[Dict[str, Any]] = []
    vistos = set()
    for rec in (sol.recreadores or []):
        if rec.id in vistos:
            continue
        vistos.add(rec.id)
        asignados.append({
            "id": rec.id,
            "username": rec.username,
            "full_name": rec.full_name,
        })
    if sol.recreador_id and sol.recreador_id not in vistos:
        rec = users.get(sol.recreador_id)
        if rec:
            asignados.append({
                "id": rec.id,
                "username": rec.username,
                "full_name": rec.full_name,
            })
    return asignados


def calendario_comercial(
    db: Session,
    user: User,
    fecha_desde: str,
    fecha_hasta: str,
) -> List[Dict[str, Any]]:
    query = db.query(Solicitud).filter(
        Solicitud.estado != "eliminado",
        Solicitud.fecha_evento >= fecha_desde,
        Solicitud.fecha_evento <= fecha_hasta,
    )
    if es_promotor_comercial(user):
        query = query.filter(Solicitud.user_id == user.id)
        query = excluir_administrativas(query, False)
    elif es_jefe_mercadeo(user) or user.is_admin:
        # El Jefe de Mercadeo ve la agenda completa, incluidas las programadas
        # de Recreación. No se aplica el filtro de "solo lo mío" ni el de
        # administrativas pensado para otros roles.
        query = excluir_administrativas(query, True)
    else:
        # Gestor: agenda completa para validar disponibilidad, no solo su equipo.
        query = excluir_administrativas(query, True)
    sols = query.order_by(Solicitud.fecha_evento, Solicitud.hora_inicio).all()
    ids_usuarios = [s.user_id for s in sols]
    ids_usuarios += [s.recreador_id for s in sols if s.recreador_id]
    users = _users_by_id(db, ids_usuarios)
    items = []
    for s in sols:
        creador = users.get(s.user_id)
        interno = s.categoria_origen == "administrativo"
        recreadores = _recreadores_de(s, users)
        nombres = [
            (r.get("full_name") or r.get("username") or "").strip()
            for r in recreadores
        ]
        nombres = [n for n in nombres if n]
        promotor = (creador.full_name or creador.username) if creador else None
        items.append({
            "id": s.id,
            "empresa": s.empresa,
            "fecha_evento": s.fecha_evento,
            "hora_inicio": s.hora_inicio,
            "hora_fin": s.hora_fin,
            "tipo_servicio": s.tipo_servicio,
            "estado": s.estado,
            "interno": interno,
            "promotor_nombre": promotor,
            "promotor": promotor,
            "categoria_origen": s.categoria_origen,
            "direccion": s.direccion,
            "ciudad": s.ciudad,
            "cantidad_personas": s.cantidad_personas,
            "cantidad_recreadores": s.cantidad_recreadores,
            "observaciones": s.observaciones,
            "tipo_publico": s.tipo_publico,
            "contacto": s.contacto,
            "telefono_email": s.telefono_email,
            "latitud": s.latitud,
            "longitud": s.longitud,
            "recreadores_asignados": recreadores,
            "recreador": ", ".join(nombres) if nombres else None,
            "user_id": s.user_id,
            "user_full_name": creador.full_name if creador else None,
            "user_username": creador.username if creador else None,
        })
    return items


def ocultar_de_recreacion(query):
    return query.filter(~Solicitud.estado.in_(list(ESTADOS_OCULTOS_RECREACION)))
