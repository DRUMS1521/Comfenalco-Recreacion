"""Ventana laboral de reprogramación y cancelación de Comfenalco Tolima.

Los parámetros viven aquí para que jefatura pueda ajustarlos sin tocar el
flujo: días hábiles, franjas, zona horaria y anticipación mínima.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any, Dict, Optional, Sequence, Tuple
from zoneinfo import ZoneInfo

# Zona horaria institucional. Toda la validación se hace en esta zona.
ZONA_HORARIA = "America/Bogota"

# Lunes=0 … Domingo=6. Por defecto, jornada de lunes a viernes.
DIAS_HABILES: Tuple[int, ...] = (0, 1, 2, 3, 4)

# Franjas inclusivas: 7:00–12:00 y 14:00–17:00.
FRANJAS: Tuple[Tuple[time, time], ...] = (
    (time(7, 0), time(12, 0)),
    (time(14, 0), time(17, 0)),
)

# Cierre de la jornada: último instante hábil del día previo al servicio.
HORA_CIERRE = time(17, 0)

# Días hábiles completos de anticipación antes de la fecha del servicio.
ANTICIPACION_DIAS_HABILES = 1

MENSAJE_REGLA = (
    "Solo se puede reprogramar en jornada laboral de Comfenalco Tolima: "
    "lunes a viernes, de 7:00 a. m. a 12:00 m. y de 2:00 p. m. a 5:00 p. m. "
    "(hora de America/Bogota), con al menos 1 día hábil de anticipación "
    "antes de la fecha del servicio."
)

MENSAJE_REGLA_CANCELACION = (
    "Solo se puede solicitar la cancelación de una actividad programada en jornada laboral "
    "de Comfenalco Tolima: lunes a viernes, de 7:00 a. m. a 12:00 m. y de 2:00 p. m. a 5:00 p. m. "
    "(hora de America/Bogota), con al menos 1 día hábil de anticipación "
    "antes de la fecha del servicio."
)

ACCION_REPROGRAMAR = "reprogramar"
ACCION_CANCELAR = "cancelar"


def zona() -> ZoneInfo:
    return ZoneInfo(ZONA_HORARIA)


def ahora_bogota(ahora: Optional[datetime] = None) -> datetime:
    if ahora is None:
        return datetime.now(zona())
    if ahora.tzinfo is None:
        return ahora.replace(tzinfo=zona())
    return ahora.astimezone(zona())


def es_dia_habil(dia: date, dias_habiles: Sequence[int] = DIAS_HABILES) -> bool:
    return dia.weekday() in set(dias_habiles)


def _hora_minuto(dt: datetime) -> time:
    return time(dt.hour, dt.minute)


def en_jornada(
    ahora: Optional[datetime] = None,
    *,
    dias_habiles: Sequence[int] = DIAS_HABILES,
    franjas: Sequence[Tuple[time, time]] = FRANJAS,
) -> bool:
    local = ahora_bogota(ahora)
    if not es_dia_habil(local.date(), dias_habiles):
        return False
    hm = _hora_minuto(local)
    return any(inicio <= hm <= fin for inicio, fin in franjas)


def dia_habil_anterior(
    fecha: date,
    n: int = ANTICIPACION_DIAS_HABILES,
    dias_habiles: Sequence[int] = DIAS_HABILES,
) -> date:
    if n < 1:
        return fecha
    cursor = fecha
    restantes = n
    while restantes:
        cursor -= timedelta(days=1)
        if es_dia_habil(cursor, dias_habiles):
            restantes -= 1
    return cursor


def fecha_limite_reprogramacion(
    fecha_evento: date,
    *,
    anticipacion: int = ANTICIPACION_DIAS_HABILES,
    hora_cierre: time = HORA_CIERRE,
    dias_habiles: Sequence[int] = DIAS_HABILES,
) -> datetime:
    limite_dia = dia_habil_anterior(fecha_evento, anticipacion, dias_habiles)
    return datetime.combine(limite_dia, hora_cierre, tzinfo=zona())


def _parse_fecha(valor: str) -> date:
    return date.fromisoformat(str(valor)[:10])


def _es_cancelacion(accion: Optional[str]) -> bool:
    texto = (accion or ACCION_REPROGRAMAR).strip().lower()
    return texto in {ACCION_CANCELAR, "cancelacion", "cancelación"}


def _regla_de(accion: Optional[str]) -> str:
    return MENSAJE_REGLA_CANCELACION if _es_cancelacion(accion) else MENSAJE_REGLA


def evaluar_ventana(
    fecha_evento: str,
    ahora: Optional[datetime] = None,
    accion: str = ACCION_REPROGRAMAR,
) -> Dict[str, Any]:
    """Indica si AHORA se puede reprogramar o cancelar un servicio de `fecha_evento`."""
    local = ahora_bogota(ahora)
    regla = _regla_de(accion)
    cancelacion = _es_cancelacion(accion)
    try:
        fecha = _parse_fecha(fecha_evento)
    except ValueError:
        return {
            "permitido": False,
            "en_jornada": False,
            "anticipacion_ok": False,
            "ahora": local.isoformat(),
            "fecha_limite": None,
            "mensaje": "La fecha del servicio no es válida.",
            "regla": regla,
            "config": config_publica(),
        }

    jornada_ok = en_jornada(local)
    limite = fecha_limite_reprogramacion(fecha)
    anticipacion_ok = local <= limite
    permitido = jornada_ok and anticipacion_ok

    detalles = []
    if not jornada_ok:
        if cancelacion:
            detalles.append("fuera de jornada")
        else:
            detalles.append(
                "Ahora mismo estás fuera de la jornada laboral "
                "(lunes a viernes, 7:00–12:00 y 14:00–17:00, America/Bogota)."
            )
    if not anticipacion_ok:
        if cancelacion:
            detalles.append(
                f"ya venció el plazo límite el {limite.strftime('%d/%m/%Y')} a las 5:00 p. m."
            )
        else:
            detalles.append(
                "Ya venció el plazo de 1 día hábil de anticipación: "
                f"el límite era el {limite.strftime('%d/%m/%Y')} a las 5:00 p. m."
            )

    mensaje_ok = (
        "Dentro de la ventana de cancelación."
        if cancelacion
        else "Dentro de la ventana de reprogramación."
    )
    return {
        "permitido": permitido,
        "en_jornada": jornada_ok,
        "anticipacion_ok": anticipacion_ok,
        "ahora": local.isoformat(),
        "fecha_limite": limite.isoformat(),
        "mensaje": regla if not permitido else mensaje_ok,
        "detalle": " ".join(detalles) if detalles else None,
        "regla": regla,
        "config": config_publica(),
        "accion": ACCION_CANCELAR if cancelacion else ACCION_REPROGRAMAR,
    }


def exigir_ventana(
    fecha_evento: str,
    ahora: Optional[datetime] = None,
    accion: str = ACCION_REPROGRAMAR,
) -> Dict[str, Any]:
    resultado = evaluar_ventana(fecha_evento, ahora, accion=accion)
    if not resultado["permitido"]:
        extra = resultado.get("detalle") or ""
        raise ValueError(f"{resultado['regla']} {extra}".strip())
    return resultado


def evaluar_ventana_cancelacion(
    fecha_evento: str,
    ahora: Optional[datetime] = None,
) -> Dict[str, Any]:
    return evaluar_ventana(fecha_evento, ahora, accion=ACCION_CANCELAR)


def exigir_ventana_cancelacion(
    fecha_evento: str,
    ahora: Optional[datetime] = None,
) -> Dict[str, Any]:
    return exigir_ventana(fecha_evento, ahora, accion=ACCION_CANCELAR)


def exigir_fecha_nueva(fecha_nueva: str, ahora: Optional[datetime] = None) -> None:
    """La fecha propuesta también debe respetar la anticipación mínima."""
    resultado = evaluar_ventana(fecha_nueva, ahora)
    if not resultado["anticipacion_ok"]:
        raise ValueError(
            "La nueva fecha del servicio también requiere al menos 1 día hábil "
            "de anticipación. " + MENSAJE_REGLA
        )


def config_publica() -> Dict[str, Any]:
    return {
        "zona_horaria": ZONA_HORARIA,
        "dias_habiles": list(DIAS_HABILES),
        "franjas": [
            {"inicio": inicio.strftime("%H:%M"), "fin": fin.strftime("%H:%M")}
            for inicio, fin in FRANJAS
        ],
        "hora_cierre": HORA_CIERRE.strftime("%H:%M"),
        "anticipacion_dias_habiles": ANTICIPACION_DIAS_HABILES,
        "regla": MENSAJE_REGLA,
    }
