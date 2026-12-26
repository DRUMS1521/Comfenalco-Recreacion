"""Catálogo oficial de tipos de actividad / servicio.

El orden es el de los formularios: ``Otro`` queda siempre al final.
Las solicitudes históricas pueden conservar valores fuera de esta lista;
el backend no rechaza esos textos para no romper datos ya guardados.
"""

TIPOS_ACTIVIDAD = (
    "Pausa Activa",
    "Cardio Rumba",
    "Recreación Corporativa",
    "Carrera de Observación",
    "Dance Ball Fit",
    "Rumba Kids",
    "Rumba Dorada",
    "Fiesta Infantil",
    "Maestro de Ceremonia",
    "Baby Shower",
    "Logística",
    "Decoración",
    "Otro",
)

TIPOS_ACTIVIDAD_NUEVOS = (
    "Fiesta Infantil",
    "Maestro de Ceremonia",
    "Baby Shower",
    "Logística",
    "Decoración",
)


def catalogo_tipos_actividad(existentes=None):
    """Catálogo en orden oficial, más valores históricos que no estén en la lista."""
    tipos = list(TIPOS_ACTIVIDAD)
    vistos = set(tipos)
    extras = []
    for valor in existentes or []:
        texto = (valor or "").strip()
        if texto and texto not in vistos:
            extras.append(texto)
            vistos.add(texto)
    extras.sort()
    if not extras:
        return tipos
    return tipos[:-1] + extras + [tipos[-1]]
