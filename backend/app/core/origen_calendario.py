"""Origen visual del calendario.

Prioridad si coinciden varias condiciones: permiso > turismo > viaje a
municipio. El resto conserva el estilo habitual.

No hay un rol ni una tabla aparte. Turismo entra al calendario como
solicitudes del roster de tures (`empresa` por defecto
``Comfenalco Tolima - Turismo``, dirección ``turismo Comfenalco``, contacto
``Turismo Comfenalco Tolima``) o cuando el creador tiene cargo/empresa de
Turismo. Un permiso es una novedad de personal del cronograma: el texto
trae la palabra PERMISO y la clasificación administrativa usa
``R1_NOVEDAD_RRHH``. Un viaje a municipio es una solicitud cuya ``ciudad``
(el campo de municipio del evento) no es Ibagué. Los viáticos de Argus no
alimentan el calendario.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

ORIGEN_TURISMO = "turismo"
ORIGEN_PERMISO = "permiso"
ORIGEN_MUNICIPIO = "municipio"
CIUDAD_SEDE = "IBAGUE"

_PERMISO_DE_USO = re.compile(r"\bPERMISO DE USO\b")
_PALABRA_PERMISO = re.compile(r"\bPERMISOS?\b")


def _texto(valor: Any) -> str:
    if valor is None:
        return ""
    return str(valor).strip()


def normalizar(valor: Any) -> str:
    texto = unicodedata.normalize("NFKD", _texto(valor))
    texto = "".join(ch for ch in texto if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", texto).upper()


def _contiene_turismo(valor: Any) -> bool:
    return "TURISMO" in normalizar(valor)


def es_solicitud_turismo(solicitud: Any, creador: Any = None) -> bool:
    """True si Turismo originó la solicitud o el evento del roster de tures."""
    if creador is not None:
        if _contiene_turismo(getattr(creador, "cargo", None)):
            return True
        if _contiene_turismo(getattr(creador, "empresa", None)):
            return True
    campos = (
        getattr(solicitud, "empresa", None),
        getattr(solicitud, "contacto", None),
        getattr(solicitud, "direccion", None),
        getattr(solicitud, "observaciones", None),
        getattr(solicitud, "user_cargo", None),
        getattr(solicitud, "user_empresa", None),
    )
    return any(_contiene_turismo(campo) for campo in campos)


def _es_texto_permiso(valor: Any) -> bool:
    texto = normalizar(valor)
    if not texto:
        return False
    # "permiso de uso del espacio" no es una novedad de personal.
    limpio = _PERMISO_DE_USO.sub(" ", texto)
    return bool(_PALABRA_PERMISO.search(limpio))


def es_permiso(solicitud: Any) -> bool:
    """True si la fila representa un permiso de personal."""
    motivo = normalizar(getattr(solicitud, "categoria_origen_motivo", None))
    campos = (
        getattr(solicitud, "tipo_servicio", None),
        getattr(solicitud, "empresa", None),
        getattr(solicitud, "observaciones", None),
        getattr(solicitud, "categoria_origen_motivo", None),
    )
    if any(_es_texto_permiso(campo) for campo in campos):
        return True
    return motivo == "R1_NOVEDAD_RRHH" and _es_texto_permiso(
        getattr(solicitud, "observaciones", None)
    )


def es_viaje_municipio(solicitud: Any) -> bool:
    """True si el evento ocurre fuera de Ibagué, sede de Recreación."""
    ciudad = normalizar(getattr(solicitud, "ciudad", None))
    if not ciudad:
        return False
    return ciudad != CIUDAD_SEDE


def origen_calendario(solicitud: Any, creador: Any = None) -> Optional[str]:
    """Permiso > Turismo > viaje a municipio."""
    if es_permiso(solicitud):
        return ORIGEN_PERMISO
    if es_solicitud_turismo(solicitud, creador):
        return ORIGEN_TURISMO
    if es_viaje_municipio(solicitud):
        return ORIGEN_MUNICIPIO
    return None
