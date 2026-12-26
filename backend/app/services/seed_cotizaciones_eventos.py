"""Siembra idempotente del catálogo, parámetros laborales 2026 y demo local."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models.cotizacion_evento import (
    CatalogoRubroEvento,
    CotizacionEvento,
    CotizacionEventoHistorial,
    CotizacionEventoItem,
    ParametroLaboralEvento,
)
from app.models.user import User
from app.services.cotizacion_evento_motor import calcular_item_evento, calcular_turismo, resumen_eventos
from app.services.seed_comercial import _password

logger = logging.getLogger("comfenalco.cotizaciones_eventos")

PARAMETROS_2026 = [
    ("jornada_recreador", "Jornada recreador (IVA incluido)", 157400, "JORNADA"),
    ("taxi_trayecto", "Taxi trayecto", 21000, "TRAYECTO"),
    ("taxi_ida_vuelta", "Taxi ida y vuelta", 42000, "SERVICIO"),
    ("desayuno_staff", "Desayuno staff", 16000, "UNIDAD"),
    ("almuerzo_staff", "Almuerzo staff", 24000, "UNIDAD"),
    ("cena_staff", "Cena staff", 20000, "UNIDAD"),
    ("seguro_staff", "Seguro asistencia médica staff", 3700, "PAX"),
    ("seguro_pax", "Seguro asistencia médica PAX", 3700, "PAX"),
    ("imprevistos_pax", "Imprevistos por PAX", 10000, "PAX"),
    ("recargo_nocturno", "Recargo nocturno", 4225, "JORNADA"),
    ("hora_extra_diurna", "Hora extra diurna", 15089, "HORA"),
    ("hora_extra_nocturna", "Hora extra nocturna", 17076, "HORA"),
]

CATALOGO = [
    ("REF-001", "Refrigerio / snack / estación café", "Alimentación", "ambas", "PAX", "Restaurante El Solar", 16300, "incluido", 10),
    ("ALM-001", "Almuerzo ejecutivo", "Alimentación", "ambas", "PAX", "Restaurante El Solar", 36000, "exento", 10),
    ("ALM-002", "Almuerzo pasadía / sancocho", "Alimentación", "turismo", "PAX", "Restaurante Caiké", 36000, "exento", 0),
    ("CEN-001", "Cena especial / gala", "Alimentación", "eventos", "PAX", "Restaurante El Solar", 55000, "19", 10),
    ("REC-001", "Jornada recreador", "Talento Humano", "ambas", "JORNADA", "Comfenalco - Recreación", 157400, "incluido", 10),
    ("VIA-001", "Viáticos y seguro staff", "Talento Humano", "ambas", "PAX", "Comfenalco - Recreación", 69700, "exento", 10),
    ("SEG-001", "Tarjeta asistencia médica / seguro", "Seguros", "ambas", "PAX", "Asistencia Médica", 3700, "exento", 0),
    ("IMP-001", "Imprevistos", "Seguros", "turismo", "PAX", "Comfenalco", 10000, "exento", 0),
    ("BUS-001", "Transporte bus de turismo", "Transporte", "turismo", "SERVICIO", "Flota Tolima Turismo", 1650000, "exento", 0),
    ("LAN-001", "Transporte lancha", "Transporte", "turismo", "PAX", "Operador local", 27000, "exento", 0),
    ("ING-001", "Ingreso parque / centro vacacional", "Espacios", "turismo", "PAX", "Parque Caiké", 16000, "exento", 0),
    ("MOB-001", "Sillas y mesas con mantelería", "Mobiliario", "eventos", "UNIDAD", "Eventos Ibagué S.A.S.", 13400, "19", 10),
    ("SON-001", "Sonido y luces (montaje)", "Producción AV", "eventos", "SERVICIO", "Audio Tolima", 1100000, "19", 10),
    ("SHO-001", "Show de animación y bingo", "Entretenimiento", "eventos", "SERVICIO", "Producciones Cumbre", 840000, "19", 10),
    ("DEC-001", "Decoración y ambientación", "Mobiliario", "eventos", "SERVICIO", "Flores y Eventos DL", 1200000, "19", 10),
    ("CAM-001", "Cámara 360 / cabina de fotos", "Entretenimiento", "eventos", "SERVICIO", "Foto Eventos", 1600000, "19", 10),
    ("SAL-001", "Alquiler salón de eventos", "Espacios", "eventos", "SERVICIO", "Salón institucional", 1600000, "19", 10),
    ("CIN-001", "Bonos / boletas de cine", "Entretenimiento", "eventos", "UNIDAD", "Convenio cine", 10300, "exento", 10),
]


def _asegurar_usuario(db, username, full_name, cargo, password_hash=None, **flags):
    email = f"{username}@comfenalcotolima.com"
    user = db.query(User).filter(User.username == username).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if user:
        return user
    user = User(
        username=username,
        email=email,
        hashed_password=password_hash or get_password_hash(_password()),
        full_name=full_name,
        empresa="Comfenalco Tolima",
        cargo=cargo,
        is_active=True,
        is_admin=flags.get("is_admin", False),
        is_recreador=False,
        is_promotor=flags.get("is_promotor", False),
        is_cotizador=flags.get("is_cotizador", False),
        is_super_admin=flags.get("is_super_admin", False),
        is_gestor=False,
        is_jefe_mercadeo=False,
    )
    try:
        with db.begin_nested():
            db.add(user)
            db.flush()
    except IntegrityError:
        user = db.query(User).filter(User.username == username).first()
        if not user:
            user = db.query(User).filter(User.email == email).first()
        if not user:
            raise
    return user


def _item_evento(concepto, proveedor, cantidad, unitario, politica, regimen, orden, recreador=False):
    calc = calcular_item_evento(cantidad, unitario, politica, regimen)
    return CotizacionEventoItem(
        concepto=concepto, proveedor=proveedor, cantidad=cantidad, valor_unitario=unitario,
        politica_pct=politica, regimen_iva=calc["regimen_iva"], subtotal=calc["subtotal"],
        politica_valor=calc["politica_valor"], costo_antes_iva=calc["costo_antes_iva"],
        iva_valor=calc["iva_valor"], total_neto=calc["total_neto"],
        es_recreador=recreador, orden=orden,
    )


def _item_turismo(concepto, proveedor, cantidad, unitario, orden):
    subtotal = round(cantidad * unitario, 2)
    return CotizacionEventoItem(
        concepto=concepto, proveedor=proveedor, cantidad=cantidad, valor_unitario=unitario,
        politica_pct=0, regimen_iva="exento", subtotal=subtotal, politica_valor=0,
        costo_antes_iva=subtotal, iva_valor=0, total_neto=subtotal, orden=orden,
    )


def _totales_evento(cot):
    items = [{
        "regimen_iva": i.regimen_iva, "politica_valor": i.politica_valor, "subtotal": i.subtotal,
        "total_neto": i.total_neto, "costo_antes_iva": i.costo_antes_iva, "iva_valor": i.iva_valor,
    } for i in cot.items]
    r = resumen_eventos(items, cot.pax)
    cot.base_gravada = r["base_gravada"]
    cot.base_exenta = r["base_exenta"]
    cot.iva_total = r["iva_total"]
    cot.politica_total = r["politica_total"]
    cot.total_pagar = r["total_pagar"]
    cot.valor_pax = r["valor_pax"]


def _totales_turismo(cot):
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


def asegurar_cotizaciones_eventos() -> None:
    db = SessionLocal()
    try:
        for clave, nombre, valor, unidad in PARAMETROS_2026:
            if not db.query(ParametroLaboralEvento).filter(ParametroLaboralEvento.clave == clave).first():
                try:
                    with db.begin_nested():
                        db.add(ParametroLaboralEvento(
                            clave=clave, nombre=nombre, valor=valor, unidad=unidad, vigencia_anio=2026,
                        ))
                        db.flush()
                except IntegrityError:
                    pass
        for codigo, nombre, categoria, linea, unidad, proveedor, valor, regimen, politica in CATALOGO:
            if not db.query(CatalogoRubroEvento).filter(CatalogoRubroEvento.codigo == codigo).first():
                try:
                    with db.begin_nested():
                        db.add(CatalogoRubroEvento(
                            codigo=codigo, nombre=nombre, categoria=categoria, linea=linea, unidad=unidad,
                            proveedor_sugerido=proveedor, valor_unitario=valor, regimen_iva=regimen,
                            politica_pct=politica, activo=True,
                        ))
                        db.flush()
                except IntegrityError:
                    pass
        db.commit()

        jefe = db.query(User).filter(User.is_super_admin == True).first()  # noqa: E712
        if not jefe:
            jefe = db.query(User).filter(User.is_admin == True).first()  # noqa: E712
        password = _password()
        if not password:
            logger.warning(
                "SEED_PASSWORD_DEFAULT vacía: se omite la creación de usuarios demo de cotizaciones."
            )
            cotizador = db.query(User).filter(User.username == "andrea.armero").first()
            promotor = db.query(User).filter(User.username == "jessica.barrios").first()
        else:
            password_hash = get_password_hash(password)
            cotizador = _asegurar_usuario(
                db, "andrea.armero", "Andrea Armero", "Persona de Cotizaciones",
                password_hash=password_hash, is_cotizador=True,
            )
            promotor = _asegurar_usuario(
                db, "jessica.barrios", "Jessica Barrios", "Promotor Comercial",
                password_hash=password_hash, is_promotor=True,
            )
        db.commit()

        if not cotizador or not promotor:
            return

        if db.query(CotizacionEvento).count() > 0:
            return

        ahora = datetime.now(timezone.utc)
        pyg_celsia = [
            _item_evento("Almuerzo ejecutivo", "Restaurante El Solar", 120, 36000, 10, "exento", 0),
            _item_evento("Estación de refrigerio", "Panadería La Ibaguereña", 120, 16300, 10, "incluido", 1),
            _item_evento("Sillas y mesas con mantelería", "Eventos Ibagué S.A.S.", 120, 13400, 10, "19", 2),
            _item_evento("Sonido y luces (montaje)", "Audio Tolima", 1, 1100000, 15, "19", 3),
            _item_evento("Show de animación y bingo", "Producciones Cumbre", 1, 840000, 10, "19", 4),
            _item_evento("Decoración y ambientación", "Flores y Eventos DL", 1, 1200000, 10, "19", 5),
            _item_evento("Jornada recreadores", "Comfenalco - Recreación", 4, 157400, 10, "incluido", 6, True),
            _item_evento("Viáticos y seguro staff", "Comfenalco - Recreación", 4, 69700, 10, "exento", 7, True),
        ]
        celsia = CotizacionEvento(
            radicado="113102001-R-1062", consecutivo=1062, linea="eventos", estado="en_vobo",
            version=1, empresa="Celsia Tolima", tipo_evento="Día de la Familia",
            fecha_tentativa="2026-12-28", lugar="Sede Celsia", ciudad="Ibagué", pax=120,
            requerimientos="Evento familiar con almuerzo, recreación y sonido.",
            politica_global=10, promotor_id=promotor.id, cotizador_id=cotizador.id,
            fecha_solicitud=ahora - timedelta(days=5), fecha_cotizando=ahora - timedelta(days=1),
            fecha_vobo=ahora, items=pyg_celsia,
        )
        _totales_evento(celsia)
        db.add(celsia)
        db.flush()
        db.add(CotizacionEventoHistorial(cotizacion_id=celsia.id, actor_id=promotor.id,
                                         accion="solicitud_radicada", estado_nuevo="por_cotizar"))
        db.add(CotizacionEventoHistorial(cotizacion_id=celsia.id, actor_id=cotizador.id,
                                         accion="enviada_vobo", estado_anterior="cotizando",
                                         estado_nuevo="en_vobo"))

        turismo_items = [
            _item_turismo("Bus de turismo × 2", "Flota Tolima Turismo", 2, 1650000, 0),
            _item_turismo("Ingreso parque × 80", "Parque Caiké", 80, 16000, 1),
            _item_turismo("Almuerzo × 80", "Restaurante Caiké", 80, 36000, 2),
            _item_turismo("Seguro asistencia × 80", "Asistencia Médica", 80, 3700, 3),
            _item_turismo("Imprevistos × 80", "Comfenalco", 80, 10000, 4),
            _item_turismo("Recreadores × 3 jornadas", "Comfenalco - Recreación", 3, 157400, 5),
            _item_turismo("Viáticos staff × 3", "Comfenalco - Recreación", 3, 69700, 6),
        ]
        tomogo = CotizacionEvento(
            radicado="113102016-R-1058", consecutivo=1058, linea="turismo", estado="en_vobo",
            version=1, empresa="Celsia Tolima", tipo_evento="Pasadía Parque Caiké",
            fecha_tentativa="2027-02-20", lugar="Parque Caiké", ciudad="Ibagué", pax=80,
            requerimientos="Pasadía con transporte, almuerzo y recreación.",
            pax_a=28, pax_b=22, pax_c=18, pax_d=12,
            incluye="Transporte, ingreso al parque, almuerzo, seguro, recreación y coordinación.",
            promotor_id=promotor.id, cotizador_id=cotizador.id,
            fecha_solicitud=ahora - timedelta(days=4), fecha_cotizando=ahora - timedelta(days=1),
            fecha_vobo=ahora, items=turismo_items,
        )
        _totales_turismo(tomogo)
        db.add(tomogo)

        aprobada_items = [
            _item_evento("Taller de bienestar", "Comfenalco - Recreación", 85, 45000, 10, "exento", 0),
            _item_evento("Refrigerio", "Restaurante El Solar", 85, 16300, 10, "incluido", 1),
        ]
        aprobada = CotizacionEvento(
            radicado="113102001-R-1061", consecutivo=1061, linea="eventos", estado="aprobada",
            version=1, empresa="Gobernación del Tolima", tipo_evento="Taller de bienestar",
            fecha_tentativa="2026-12-30", lugar="Auditorio", ciudad="Ibagué", pax=85,
            politica_global=10, promotor_id=promotor.id, cotizador_id=cotizador.id,
            aprobado_por_id=jefe.id if jefe else None, fecha_aprobacion=ahora,
            fecha_solicitud=ahora - timedelta(days=6), fecha_cotizando=ahora - timedelta(days=2),
            fecha_vobo=ahora - timedelta(days=1), items=aprobada_items,
            incluye="Taller de bienestar y refrigerio.",
        )
        _totales_evento(aprobada)
        db.add(aprobada)

        extras = [
            ("113102001-R-1065", 1065, "eventos", "por_cotizar", "Celsia Tolima", "Día de la Familia", 150, None),
            ("113102016-R-1064", 1064, "turismo", "por_cotizar", "Banco de la República", "Pasadía Tomogó", 55, None),
            ("113102016-R-1057", 1057, "turismo", "por_corregir", "Colegio San Simón", "Guambitos escolar", 64, "Ajustar proporción adulto/niño"),
            ("113102001-R-1060", 1060, "eventos", "en_vobo", "Banco de la República", "Simposio académico", 70, None),
        ]
        for radicado, consec, linea, estado, empresa, tipo, pax, motivo in extras:
            cot = CotizacionEvento(
                radicado=radicado, consecutivo=consec, linea=linea, estado=estado, version=1,
                empresa=empresa, tipo_evento=tipo, fecha_tentativa="2027-01-15",
                lugar="Ibagué", ciudad="Ibagué", pax=pax, politica_global=10,
                pax_c=pax if linea == "turismo" else 0,
                promotor_id=promotor.id,
                cotizador_id=cotizador.id if estado != "por_cotizar" else None,
                motivo_correccion=motivo,
                fecha_solicitud=ahora - timedelta(days=2),
            )
            db.add(cot)
        db.commit()
        logger.info("Sembrado el módulo de cotizaciones Eventos/Turismo")
    except IntegrityError:
        db.rollback()
        logger.info("Seed de cotizaciones de eventos: se omitieron duplicados ya existentes")
    except Exception:
        db.rollback()
        logger.exception("No se pudo sembrar cotizaciones de eventos")
        raise
    finally:
        db.close()
