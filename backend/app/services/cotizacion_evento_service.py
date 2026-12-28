"""Ciclo de vida de cotizaciones Eventos/Turismo con aislamiento por rol."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.roles import es_gestor_comercial, es_promotor_comercial
from app.models.cotizacion_evento import (
    CatalogoRubroEvento,
    CotizacionEvento,
    CotizacionEventoHistorial,
    CotizacionEventoItem,
    ParametroLaboralEvento,
)
from app.models.solicitud import Solicitud
from app.models.user import User
from app.services.cotizacion_evento_motor import (
    calcular_item_evento,
    calcular_recreadores,
    calcular_turismo,
    resumen_eventos,
)

PREFIJO_EVENTOS = "113102001"
PREFIJO_TURISMO = "113102016"
ESTADOS_EDITABLES = ("por_cotizar", "cotizando", "por_corregir")

CONDICIONES_BASE = [
    "Vigencia de la cotización: 8 días calendario a partir de su emisión.",
    "Forma de pago: 100% anticipado en Caja general UIS Cra. 5ª calle 37 o transferencia a cuenta de ahorros Davivienda de Comfenalco Tolima. Contra el soporte se emite recibo de caja; la factura se emite una vez prestado el servicio.",
    "No incluye: servicios no especificados en esta cotización.",
    "Sujeto a disponibilidad: tarifas sujetas a variación del mercado; este documento no garantiza reserva y está condicionado al número exacto de PAX.",
]
CONDICIONES_TURISMO = [
    "Niños de 5 años en adelante pagan paquete completo; de 0 a 4 años solo seguro de asistencia médica.",
    "Documento de identidad original obligatorio para abordar el bus.",
    "Ley 679 de 2001: prevención de la explotación sexual de menores.",
    "Gorro y licra obligatorios en piscina. Prohibido ingresar alimentos y mascotas.",
]
CONDICIONES_GUAMBITOS = [
    "Proporción de adulto acompañante: 0–5 años, 1 adulto por cada 10 niños; 6–12 años, 1 adulto por cada 11–20 niños.",
    "Envío previo del listado con documento de identidad para categorización.",
]


def es_interno(user: User) -> bool:
    from app.core.roles import puede_operar_cotizaciones_internas
    return puede_operar_cotizaciones_internas(user)


def es_jefatura(user: User) -> bool:
    return bool(user.is_admin or user.is_super_admin)


def es_promotor_o_gestor(user: User) -> bool:
    return bool(
        es_promotor_comercial(user)
        or es_gestor_comercial(user)
        or user.is_promotor
        or getattr(user, "is_gestor", False)
    )


def _nombre(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    return user.full_name or user.username


def _ahora():
    return datetime.now(timezone.utc)


def _siguiente_consecutivo(db: Session, linea: str) -> int:
    actual = (
        db.query(func.max(CotizacionEvento.consecutivo))
        .filter(CotizacionEvento.linea == linea)
        .scalar()
    )
    return int(actual or 1060) + 1


def _radicado(linea: str, consecutivo: int) -> str:
    prefijo = PREFIJO_TURISMO if linea == "turismo" else PREFIJO_EVENTOS
    return f"{prefijo}-R-{consecutivo:04d}"


def _registrar(db: Session, cot: CotizacionEvento, actor: User, accion: str,
               anterior: Optional[str], nuevo: Optional[str], motivo: Optional[str] = None):
    db.add(CotizacionEventoHistorial(
        cotizacion_id=cot.id,
        actor_id=actor.id if actor else None,
        accion=accion,
        estado_anterior=anterior,
        estado_nuevo=nuevo,
        motivo=motivo,
    ))


def parametros_dict(db: Session) -> Dict[str, float]:
    filas = db.query(ParametroLaboralEvento).all()
    return {p.clave: float(p.valor) for p in filas}


def listar_parametros(db: Session) -> List[Dict[str, Any]]:
    return [
        {
            "id": p.id, "clave": p.clave, "nombre": p.nombre, "valor": p.valor,
            "unidad": p.unidad, "vigencia_anio": p.vigencia_anio,
        }
        for p in db.query(ParametroLaboralEvento).order_by(ParametroLaboralEvento.id).all()
    ]


def listar_catalogo(db: Session, linea: Optional[str] = None, q: Optional[str] = None) -> List[Dict[str, Any]]:
    query = db.query(CatalogoRubroEvento).filter(CatalogoRubroEvento.activo == True)  # noqa: E712
    if linea in ("eventos", "turismo"):
        query = query.filter(or_(CatalogoRubroEvento.linea == linea, CatalogoRubroEvento.linea == "ambas"))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(
            CatalogoRubroEvento.nombre.ilike(like),
            CatalogoRubroEvento.categoria.ilike(like),
            CatalogoRubroEvento.codigo.ilike(like),
        ))
    return [
        {
            "id": r.id, "codigo": r.codigo, "nombre": r.nombre, "categoria": r.categoria,
            "linea": r.linea, "unidad": r.unidad, "proveedor_sugerido": r.proveedor_sugerido,
            "valor_unitario": r.valor_unitario, "regimen_iva": r.regimen_iva,
            "politica_pct": r.politica_pct, "activo": bool(r.activo),
        }
        for r in query.order_by(CatalogoRubroEvento.categoria, CatalogoRubroEvento.nombre).all()
    ]


def _scope(db: Session, user: User):
    q = db.query(CotizacionEvento)
    if es_interno(user):
        return q
    if es_gestor_comercial(user) or getattr(user, "is_gestor", False):
        equipo = [u.id for u in db.query(User).filter(User.gestor_id == user.id).all()]
        equipo.append(user.id)
        return q.filter(CotizacionEvento.promotor_id.in_(equipo))
    return q.filter(CotizacionEvento.promotor_id == user.id)


def _puede_ver(cot: CotizacionEvento, user: User, db: Session) -> bool:
    if es_interno(user):
        return True
    if cot.promotor_id == user.id:
        return True
    if es_gestor_comercial(user) or getattr(user, "is_gestor", False):
        promo = db.query(User).filter(User.id == cot.promotor_id).first()
        return bool(promo and promo.gestor_id == user.id)
    return False


def _item_interno(item: CotizacionEventoItem) -> Dict[str, Any]:
    return {
        "id": item.id,
        "rubro_id": item.rubro_id,
        "concepto": item.concepto,
        "proveedor": item.proveedor,
        "cantidad": item.cantidad,
        "valor_unitario": item.valor_unitario,
        "politica_pct": item.politica_pct,
        "regimen_iva": item.regimen_iva,
        "subtotal": item.subtotal,
        "politica_valor": item.politica_valor,
        "costo_antes_iva": item.costo_antes_iva,
        "iva_valor": item.iva_valor,
        "total_neto": item.total_neto,
        "es_recreador": bool(item.es_recreador),
        "orden": item.orden,
    }


def _item_limpio_evento(item: CotizacionEventoItem) -> Dict[str, Any]:
    cantidad = float(item.cantidad or 1) or 1
    unitario_comercial = round(float(item.total_neto or 0) / cantidad, 2)
    return {
        "concepto": item.concepto,
        "cantidad": item.cantidad,
        "valor_unitario": unitario_comercial,
        "iva": item.iva_valor,
        "total": item.total_neto,
        "regimen_iva": item.regimen_iva,
    }


def _condiciones(cot: CotizacionEvento) -> List[str]:
    textos = list(CONDICIONES_BASE)
    tipo = (cot.tipo_evento or "").lower()
    if cot.linea == "turismo":
        textos.extend(CONDICIONES_TURISMO)
    if "guambit" in tipo or "escolar" in tipo or "colegio" in tipo:
        textos.extend(CONDICIONES_GUAMBITOS)
    return textos


def _stepper(cot: CotizacionEvento) -> List[Dict[str, Any]]:
    estado = cot.estado
    pasos = [
        {
            "n": 1, "clave": "solicitud", "titulo": "Solicitud Promotor",
            "responsable": _nombre(cot.promotor),
            "fecha": cot.fecha_solicitud.isoformat() if cot.fecha_solicitud else None,
        },
        {
            "n": 2, "clave": "cotizando", "titulo": "Cotizando",
            "responsable": _nombre(cot.cotizador),
            "fecha": cot.fecha_cotizando.isoformat() if cot.fecha_cotizando else None,
        },
        {
            "n": 3, "clave": "vobo", "titulo": "VoBo Jefatura",
            "responsable": _nombre(cot.aprobado_por) if estado == "aprobada" else None,
            "fecha": (cot.fecha_aprobacion or cot.fecha_vobo).isoformat()
            if (cot.fecha_aprobacion or cot.fecha_vobo) else None,
        },
        {
            "n": 4, "clave": "lista", "titulo": "Lista Promotor",
            "responsable": _nombre(cot.promotor) if estado == "aprobada" else None,
            "fecha": cot.fecha_aprobacion.isoformat() if cot.fecha_aprobacion else None,
        },
    ]
    activo = {
        "por_cotizar": 2,
        "cotizando": 2,
        "por_corregir": 2,
        "en_vobo": 3,
        "aprobada": 4,
    }.get(estado, 1)
    for paso in pasos:
        if estado == "aprobada" or paso["n"] < activo:
            paso["estado"] = "completado"
        elif paso["n"] == activo:
            paso["estado"] = "por_corregir" if estado == "por_corregir" else "activo"
        else:
            paso["estado"] = "pendiente"
    if estado == "por_cotizar":
        pasos[0]["estado"] = "completado"
        pasos[1]["estado"] = "activo"
    return pasos


def _turismo_calc(cot: CotizacionEvento) -> Dict[str, Any]:
    items = [_item_interno(i) for i in cot.items]
    return calcular_turismo(
        items, cot.pax, cot.pax_a, cot.pax_b, cot.pax_c, cot.pax_d,
        cot.ingreso_a, cot.ingreso_b, cot.ingreso_c, cot.ingreso_d,
    )


def serializar(cot: CotizacionEvento, user: User, detalle: bool = False) -> Dict[str, Any]:
    interno = es_interno(user)
    aprobada = cot.estado == "aprobada"
    base = {
        "id": cot.id,
        "radicado": cot.radicado,
        "linea": cot.linea,
        "estado": cot.estado,
        "version": cot.version,
        "empresa": cot.empresa,
        "nit_empresa": cot.nit_empresa,
        "tipo_evento": cot.tipo_evento,
        "fecha_tentativa": cot.fecha_tentativa,
        "lugar": cot.lugar,
        "ciudad": cot.ciudad,
        "pax": cot.pax,
        "requerimientos": cot.requerimientos,
        "solicitud_id": cot.solicitud_id,
        "promotor_id": cot.promotor_id,
        "promotor_nombre": _nombre(cot.promotor),
        "motivo_correccion": cot.motivo_correccion if (interno or cot.estado == "por_corregir") else None,
        "created_at": cot.created_at.isoformat() if cot.created_at else None,
        "updated_at": cot.updated_at.isoformat() if cot.updated_at else None,
        "stepper": _stepper(cot),
        "vista": "interna" if interno else "promotor",
    }
    if interno:
        base.update({
            "cotizador_nombre": _nombre(cot.cotizador),
            "aprobado_por_nombre": _nombre(cot.aprobado_por),
            "fecha_aprobacion": cot.fecha_aprobacion.isoformat() if cot.fecha_aprobacion else None,
            "total": cot.total_pagar,
            "valor_pax": cot.valor_pax,
            "politica_global": cot.politica_global,
        })
    else:
        # El promotor solo ve valor comercial cuando jefatura ya publicó.
        base["total"] = cot.total_pagar if aprobada else None
        base["valor_pax"] = cot.valor_pax if aprobada else None

    if not detalle:
        return base

    base["condiciones"] = _condiciones(cot)
    base["incluye"] = cot.incluye
    if interno:
        base["historial"] = [
            {
                "id": h.id, "accion": h.accion, "estado_anterior": h.estado_anterior,
                "estado_nuevo": h.estado_nuevo, "motivo": h.motivo,
                "actor": _nombre(h.actor),
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in cot.historial
        ]
        if cot.linea == "turismo":
            calc = _turismo_calc(cot)
            base["pyg"] = {
                "items": calc["items"],
                "costos_totales": calc["costos_totales"],
                "costo_pax": calc["costo_pax"],
                "ventas_totales": calc["ventas_totales"],
                "subsidio": calc["subsidio"],
                "subsidio_pct": calc["subsidio_pct"],
                "matriz": calc["matriz"],
                "pax_a": cot.pax_a, "pax_b": cot.pax_b, "pax_c": cot.pax_c, "pax_d": cot.pax_d,
                "ingreso_a": cot.ingreso_a, "ingreso_b": cot.ingreso_b,
                "ingreso_c": cot.ingreso_c, "ingreso_d": cot.ingreso_d,
                "pax_categorizados": calc["pax_categorizados"],
            }
        else:
            items = [_item_interno(i) for i in cot.items]
            resumen = resumen_eventos(items, cot.pax)
            base["pyg"] = {"items": items, **resumen, "politica_global": cot.politica_global}
        if aprobada:
            base["cotizacion_final"] = _vista_limpia(cot)
    else:
        if aprobada:
            base["cotizacion_final"] = _vista_limpia(cot)
        else:
            base["cotizacion_final"] = None
            base["mensaje_estado"] = (
                "La cotización está en elaboración. Recibirás la versión comercial "
                "cuando Jefatura la apruebe."
            )
    return base


def _vista_limpia(cot: CotizacionEvento) -> Dict[str, Any]:
    data = {
        "radicado": cot.radicado,
        "empresa": cot.empresa,
        "nit_empresa": cot.nit_empresa,
        "tipo_evento": cot.tipo_evento,
        "fecha_tentativa": cot.fecha_tentativa,
        "lugar": cot.lugar,
        "ciudad": cot.ciudad,
        "pax": cot.pax,
        "linea": cot.linea,
        "incluye": cot.incluye,
        "condiciones": _condiciones(cot),
        "total": cot.total_pagar,
        "valor_pax": cot.valor_pax,
        "version": cot.version,
    }
    if cot.linea == "turismo":
        calc = _turismo_calc(cot)
        data["tarifas"] = [
            {"categoria": m["categoria"], "tarifa": m["tarifa"], "pax": m["pax"], "recaudo": m["recaudo"]}
            for m in calc["matriz"]
        ]
        data["items"] = [
            {"concepto": i.concepto, "cantidad": i.cantidad}
            for i in cot.items
        ]
    else:
        data["items"] = [_item_limpio_evento(i) for i in cot.items]
        data["iva_total"] = cot.iva_total
    return data


def crear_solicitud(db: Session, data, user: User) -> Dict[str, Any]:
    if data.solicitud_id:
        sol = db.query(Solicitud).filter(Solicitud.id == data.solicitud_id).first()
        if not sol:
            raise ValueError("La solicitud vinculada no existe")
    consecutivo = _siguiente_consecutivo(db, data.linea)
    cot = CotizacionEvento(
        radicado=_radicado(data.linea, consecutivo),
        consecutivo=consecutivo,
        linea=data.linea,
        estado="por_cotizar",
        version=1,
        empresa=data.empresa,
        nit_empresa=data.nit_empresa,
        tipo_evento=data.tipo_evento,
        fecha_tentativa=data.fecha_tentativa,
        lugar=data.lugar,
        ciudad=data.ciudad,
        pax=data.pax,
        requerimientos=data.requerimientos,
        solicitud_id=data.solicitud_id,
        politica_global=10,
        pax_c=data.pax if data.linea == "turismo" else 0,
        promotor_id=user.id,
        fecha_solicitud=_ahora(),
    )
    db.add(cot)
    db.flush()
    _registrar(db, cot, user, "solicitud_radicada", None, "por_cotizar")
    db.commit()
    db.refresh(cot)
    try:
        from app.services.notificacion_service import cotizadores_y_admin, notificar_cotizacion
        notificar_cotizacion(
            db,
            actor=user,
            titulo=f"Nueva cotización {cot.radicado}",
            mensaje=f"{cot.empresa} · {cot.linea} · {cot.radicado} quedó por cotizar.",
            destinatarios=cotizadores_y_admin(db),
            solicitud_id=cot.solicitud_id,
        )
        db.commit()
    except Exception:
        db.rollback()
    return serializar(cot, user, detalle=True)


def obtener(db: Session, cotizacion_id: int) -> Optional[CotizacionEvento]:
    return db.query(CotizacionEvento).filter(CotizacionEvento.id == cotizacion_id).first()


def listar(
    db: Session,
    user: User,
    estado: Optional[str] = None,
    linea: Optional[str] = None,
    q: Optional[str] = None,
) -> Dict[str, Any]:
    query = _scope(db, user)
    if estado and estado != "todas":
        mapa = {
            "por_cotizar": ["por_cotizar", "cotizando"],
            "en_vobo": ["en_vobo"],
            "por_corregir": ["por_corregir"],
            "aprobada": ["aprobada"],
            "aprobadas": ["aprobada"],
        }
        estados = mapa.get(estado, [estado])
        query = query.filter(CotizacionEvento.estado.in_(estados))
    if linea in ("eventos", "turismo"):
        query = query.filter(CotizacionEvento.linea == linea)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(
            CotizacionEvento.radicado.ilike(like),
            CotizacionEvento.empresa.ilike(like),
            CotizacionEvento.tipo_evento.ilike(like),
        ))
    filas = query.order_by(CotizacionEvento.updated_at.desc(), CotizacionEvento.id.desc()).all()
    items = [serializar(c, user, detalle=False) for c in filas]
    resumen_q = _scope(db, user)
    por_estado = dict(
        resumen_q.with_entities(CotizacionEvento.estado, func.count(CotizacionEvento.id))
        .group_by(CotizacionEvento.estado).all()
    )
    por_linea = dict(
        resumen_q.with_entities(CotizacionEvento.linea, func.count(CotizacionEvento.id))
        .group_by(CotizacionEvento.linea).all()
    )
    aprobadas_valor = (
        resumen_q.filter(CotizacionEvento.estado == "aprobada")
        .with_entities(func.sum(CotizacionEvento.total_pagar)).scalar() or 0
    )
    if not es_interno(user):
        aprobadas_valor = (
            resumen_q.filter(CotizacionEvento.estado == "aprobada")
            .with_entities(func.sum(CotizacionEvento.total_pagar)).scalar() or 0
        )
    return {
        "items": items,
        "total": resumen_q.with_entities(func.count(CotizacionEvento.id)).scalar() or 0,
        "por_estado": {
            "por_cotizar": int(por_estado.get("por_cotizar", 0) + por_estado.get("cotizando", 0)),
            "en_vobo": int(por_estado.get("en_vobo", 0)),
            "por_corregir": int(por_estado.get("por_corregir", 0)),
            "aprobada": int(por_estado.get("aprobada", 0)),
        },
        "por_linea": {
            "eventos": int(por_linea.get("eventos", 0)),
            "turismo": int(por_linea.get("turismo", 0)),
        },
        "aprobadas_valor": round(float(aprobadas_valor), 2),
        "en_vobo": int(por_estado.get("en_vobo", 0)),
    }


def _aplicar_items(cot: CotizacionEvento, items_in, politica_global: float):
    nuevos = []
    calculados = []
    for orden, data in enumerate(items_in or []):
        politica = data.politica_pct if data.politica_pct is not None else politica_global
        if cot.linea == "turismo":
            subtotal = round(float(data.cantidad) * float(data.valor_unitario), 2)
            item = CotizacionEventoItem(
                rubro_id=data.rubro_id,
                concepto=data.concepto,
                proveedor=data.proveedor,
                cantidad=data.cantidad,
                valor_unitario=data.valor_unitario,
                politica_pct=0,
                regimen_iva="exento",
                subtotal=subtotal,
                politica_valor=0,
                costo_antes_iva=subtotal,
                iva_valor=0,
                total_neto=subtotal,
                es_recreador=bool(data.es_recreador),
                orden=orden,
            )
            calculados.append({"cantidad": data.cantidad, "valor_unitario": data.valor_unitario})
        else:
            calc = calcular_item_evento(data.cantidad, data.valor_unitario, politica, data.regimen_iva)
            item = CotizacionEventoItem(
                rubro_id=data.rubro_id,
                concepto=data.concepto,
                proveedor=data.proveedor,
                cantidad=data.cantidad,
                valor_unitario=data.valor_unitario,
                politica_pct=politica,
                regimen_iva=calc["regimen_iva"],
                subtotal=calc["subtotal"],
                politica_valor=calc["politica_valor"],
                costo_antes_iva=calc["costo_antes_iva"],
                iva_valor=calc["iva_valor"],
                total_neto=calc["total_neto"],
                es_recreador=bool(data.es_recreador),
                orden=orden,
            )
            calculados.append({**calc, "regimen_iva": calc["regimen_iva"]})
        nuevos.append(item)
    cot.items = nuevos
    return calculados


def _recalcular_totales(cot: CotizacionEvento):
    if cot.linea == "turismo":
        calc = calcular_turismo(
            [{"cantidad": i.cantidad, "valor_unitario": i.valor_unitario} for i in cot.items],
            cot.pax, cot.pax_a, cot.pax_b, cot.pax_c, cot.pax_d,
            cot.ingreso_a, cot.ingreso_b, cot.ingreso_c, cot.ingreso_d,
        )
        cot.costos_totales = calc["costos_totales"]
        cot.ventas_totales = calc["ventas_totales"]
        cot.subsidio = calc["subsidio"]
        cot.subsidio_pct = calc["subsidio_pct"]
        cot.total_pagar = calc["ventas_totales"]
        cot.valor_pax = calc["valor_pax"]
        cot.base_gravada = 0
        cot.base_exenta = 0
        cot.iva_total = 0
        cot.politica_total = 0
    else:
        items = [
            {
                "regimen_iva": i.regimen_iva, "politica_valor": i.politica_valor,
                "subtotal": i.subtotal, "total_neto": i.total_neto,
                "costo_antes_iva": i.costo_antes_iva, "iva_valor": i.iva_valor,
            }
            for i in cot.items
        ]
        resumen = resumen_eventos(items, cot.pax)
        cot.base_gravada = resumen["base_gravada"]
        cot.base_exenta = resumen["base_exenta"]
        cot.iva_total = resumen["iva_total"]
        cot.politica_total = resumen["politica_total"]
        cot.total_pagar = resumen["total_pagar"]
        cot.valor_pax = resumen["valor_pax"]


def guardar_pyg(db: Session, cot: CotizacionEvento, data, user: User) -> Dict[str, Any]:
    if not es_interno(user):
        raise PermissionError("Solo cotizador o jefatura puede armar el P&G")
    if cot.estado not in ESTADOS_EDITABLES:
        raise ValueError("La cotización no se puede editar en este estado")
    if data.politica_global is not None:
        cot.politica_global = float(data.politica_global)
    if data.pax:
        cot.pax = int(data.pax)
    for campo in ("pax_a", "pax_b", "pax_c", "pax_d"):
        valor = getattr(data, campo)
        if valor is not None:
            setattr(cot, campo, int(valor))
    for campo in ("ingreso_a", "ingreso_b", "ingreso_c", "ingreso_d"):
        valor = getattr(data, campo)
        if valor is not None:
            setattr(cot, campo, float(valor))
    for campo in ("incluye", "tipo_evento", "fecha_tentativa", "lugar", "ciudad"):
        valor = getattr(data, campo)
        if valor is not None:
            setattr(cot, campo, valor)
    _aplicar_items(cot, data.items, cot.politica_global)
    _recalcular_totales(cot)
    anterior = cot.estado
    if cot.estado in ("por_cotizar", "por_corregir"):
        if cot.estado == "por_corregir":
            cot.version = int(cot.version or 1) + 1
        cot.estado = "cotizando"
        cot.cotizador_id = user.id
        cot.fecha_cotizando = cot.fecha_cotizando or _ahora()
        _registrar(db, cot, user, "inicio_cotizacion", anterior, "cotizando")
    else:
        cot.cotizador_id = cot.cotizador_id or user.id
        _registrar(db, cot, user, "pyg_actualizado", cot.estado, cot.estado)
    db.commit()
    db.refresh(cot)
    return serializar(cot, user, detalle=True)


def enviar_vobo(db: Session, cot: CotizacionEvento, user: User) -> Dict[str, Any]:
    if not es_interno(user):
        raise PermissionError("Solo cotizador o jefatura puede enviar a VoBo")
    if cot.estado not in ("cotizando", "por_corregir", "por_cotizar"):
        raise ValueError("Solo se envía a VoBo una cotización en elaboración")
    if not cot.items:
        raise ValueError("Agrega al menos un rubro antes de enviar a VoBo")
    anterior = cot.estado
    if anterior == "por_corregir":
        cot.version = int(cot.version or 1) + 1
    cot.estado = "en_vobo"
    cot.cotizador_id = user.id
    cot.fecha_vobo = _ahora()
    cot.motivo_correccion = None
    _registrar(db, cot, user, "enviada_vobo", anterior, "en_vobo")
    db.commit()
    db.refresh(cot)
    try:
        from app.services.notificacion_service import jefes_recreacion, notificar_cotizacion, super_admins
        destinos = jefes_recreacion(db) + super_admins(db)
        promo = db.query(User).filter(User.id == cot.promotor_id).first()
        if promo:
            destinos.append(promo)
        notificar_cotizacion(
            db,
            actor=user,
            titulo=f"Cotización {cot.radicado} en VoBo",
            mensaje=f"{cot.empresa} · {cot.radicado} espera aprobación de Jefatura.",
            destinatarios=destinos,
            solicitud_id=cot.solicitud_id,
        )
        db.commit()
    except Exception:
        db.rollback()
    return serializar(cot, user, detalle=True)


def aprobar(db: Session, cot: CotizacionEvento, user: User) -> Dict[str, Any]:
    if not es_jefatura(user):
        raise PermissionError("Solo Jefatura de Recreación puede aprobar")
    if cot.estado != "en_vobo":
        raise ValueError("Solo se aprueba una cotización en VoBo")
    anterior = cot.estado
    cot.estado = "aprobada"
    cot.aprobado_por_id = user.id
    cot.fecha_aprobacion = _ahora()
    cot.motivo_correccion = None
    _registrar(db, cot, user, "aprobada_publicada", anterior, "aprobada")
    db.commit()
    db.refresh(cot)
    try:
        from app.services.notificacion_service import notificar_cotizacion
        destinos = []
        for uid in (cot.promotor_id, cot.cotizador_id):
            if uid:
                u = db.query(User).filter(User.id == uid).first()
                if u:
                    destinos.append(u)
        notificar_cotizacion(
            db,
            actor=user,
            titulo=f"Cotización {cot.radicado} aprobada",
            mensaje=f"{cot.empresa} · {cot.radicado} fue aprobada y publicada.",
            destinatarios=destinos,
            solicitud_id=cot.solicitud_id,
        )
        db.commit()
    except Exception:
        db.rollback()
    return serializar(cot, user, detalle=True)


def enviar_corregir(db: Session, cot: CotizacionEvento, user: User, motivo: str) -> Dict[str, Any]:
    if not es_jefatura(user):
        raise PermissionError("Solo Jefatura de Recreación puede devolver a corrección")
    if cot.estado != "en_vobo":
        raise ValueError("Solo se devuelve una cotización en VoBo")
    if not (motivo or "").strip():
        raise ValueError("El motivo de corrección es obligatorio")
    anterior = cot.estado
    cot.estado = "por_corregir"
    cot.motivo_correccion = motivo.strip()
    _registrar(db, cot, user, "devuelta_correccion", anterior, "por_corregir", motivo.strip())
    db.commit()
    db.refresh(cot)
    try:
        from app.services.notificacion_service import notificar_cotizacion
        destinos = []
        for uid in (cot.promotor_id, cot.cotizador_id):
            if uid:
                u = db.query(User).filter(User.id == uid).first()
                if u:
                    destinos.append(u)
        notificar_cotizacion(
            db,
            actor=user,
            titulo=f"Cotización {cot.radicado} por corregir",
            mensaje=f"{cot.empresa} · Motivo: {motivo.strip()}",
            destinatarios=destinos,
            solicitud_id=cot.solicitud_id,
        )
        db.commit()
    except Exception:
        db.rollback()
    return serializar(cot, user, detalle=True)


def calcular_staff(db: Session, data) -> Dict[str, Any]:
    return calcular_recreadores(parametros_dict(db), **data.model_dump())
