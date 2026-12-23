"""Motor financiero dual de cotizaciones Eventos y Turismo.

Fórmulas tomadas del diagnóstico real de P&G de Comfenalco Tolima:
* Eventos: SUBTOTAL = unitario * cantidad; POLITICA = SUBTOTAL * %;
  si IVA incluido, costo_antes_iva = (SUBTOTAL+POLITICA)/1.19;
  IVA 19%/5% sobre costo_antes_iva; exento IVA = 0.
* Turismo: costo/PAX, matriz Cat A -20% / B -10% / C 0% / D +10%,
  redondeo a miles, ventas = suma PAX * tarifa, subsidio = costos - ventas.
"""
from __future__ import annotations

from typing import Any, Dict, Iterable, List, Optional

REGIMENES = ("19", "5", "exento", "incluido")
FACTORES_CATEGORIA = {"A": 0.80, "B": 0.90, "C": 1.00, "D": 1.10}


def _r(valor: float) -> float:
    return round(float(valor or 0), 2)


def redondear_miles(valor: float) -> int:
    return int(round(float(valor or 0) / 1000.0) * 1000)


def calcular_item_evento(
    cantidad: float,
    valor_unitario: float,
    politica_pct: float = 10,
    regimen_iva: str = "19",
) -> Dict[str, float]:
    regimen = (regimen_iva or "19").strip().lower()
    if regimen not in REGIMENES:
        regimen = "19"
    cantidad = float(cantidad or 0)
    valor_unitario = float(valor_unitario or 0)
    politica_pct = float(politica_pct if politica_pct is not None else 10)

    subtotal = cantidad * valor_unitario
    politica_valor = subtotal * (politica_pct / 100.0)
    bruto = subtotal + politica_valor

    if regimen == "incluido":
        costo_antes_iva = bruto / 1.19
        iva_valor = bruto - costo_antes_iva
        total_neto = bruto
    elif regimen == "exento":
        costo_antes_iva = bruto
        iva_valor = 0.0
        total_neto = bruto
    elif regimen == "5":
        costo_antes_iva = bruto
        iva_valor = costo_antes_iva * 0.05
        total_neto = costo_antes_iva + iva_valor
    else:
        costo_antes_iva = bruto
        iva_valor = costo_antes_iva * 0.19
        total_neto = costo_antes_iva + iva_valor

    return {
        "subtotal": _r(subtotal),
        "politica_valor": _r(politica_valor),
        "costo_antes_iva": _r(costo_antes_iva),
        "iva_valor": _r(iva_valor),
        "total_neto": _r(total_neto),
        "regimen_iva": regimen,
        "politica_pct": politica_pct,
    }


def resumen_eventos(items: Iterable[Dict[str, Any]], pax: int) -> Dict[str, float]:
    base_gravada = 0.0
    base_exenta = 0.0
    iva_total = 0.0
    politica_total = 0.0
    subtotal = 0.0
    total_pagar = 0.0
    for item in items:
        regimen = (item.get("regimen_iva") or "19").lower()
        politica_total += float(item.get("politica_valor") or 0)
        subtotal += float(item.get("subtotal") or 0)
        total_pagar += float(item.get("total_neto") or 0)
        if regimen == "exento":
            base_exenta += float(item.get("costo_antes_iva") or 0)
        else:
            base_gravada += float(item.get("costo_antes_iva") or 0)
            iva_total += float(item.get("iva_valor") or 0)
    pax = max(int(pax or 0), 1)
    politica_pct = (politica_total / subtotal * 100.0) if subtotal else 0.0
    return {
        "subtotal": _r(subtotal),
        "base_gravada": _r(base_gravada),
        "base_exenta": _r(base_exenta),
        "iva_total": _r(iva_total),
        "politica_total": _r(politica_total),
        "politica_pct": _r(politica_pct),
        "total_pagar": _r(total_pagar),
        "valor_pax": _r(total_pagar / pax),
    }


def calcular_turismo(
    items: Iterable[Dict[str, Any]],
    pax: int,
    pax_a: int = 0,
    pax_b: int = 0,
    pax_c: int = 0,
    pax_d: int = 0,
    ingreso_a: float = 0,
    ingreso_b: float = 0,
    ingreso_c: float = 0,
    ingreso_d: float = 0,
) -> Dict[str, Any]:
    costos = []
    costos_totales = 0.0
    for item in items:
        cantidad = float(item.get("cantidad") or 0)
        unitario = float(item.get("valor_unitario") or 0)
        subtotal = _r(cantidad * unitario)
        costos_totales += subtotal
        costos.append({**item, "subtotal": subtotal, "total_neto": subtotal})
    costos_totales = _r(costos_totales)
    pax = max(int(pax or 0), 1)
    costo_pax = costos_totales / pax

    dist = {
        "A": int(pax_a or 0),
        "B": int(pax_b or 0),
        "C": int(pax_c or 0),
        "D": int(pax_d or 0),
    }
    if sum(dist.values()) == 0:
        dist["C"] = pax
    ingresos = {
        "A": float(ingreso_a or 0),
        "B": float(ingreso_b or 0),
        "C": float(ingreso_c or 0),
        "D": float(ingreso_d or 0),
    }
    matriz = []
    ventas = 0.0
    for cat, factor in FACTORES_CATEGORIA.items():
        tarifa = redondear_miles(costo_pax * factor + ingresos[cat])
        recaudo = tarifa * dist[cat]
        ventas += recaudo
        matriz.append({
            "categoria": cat,
            "factor_pct": int(round((factor - 1) * 100)),
            "tarifa": tarifa,
            "pax": dist[cat],
            "recaudo": recaudo,
            "ingreso": ingresos[cat],
        })
    ventas = _r(ventas)
    subsidio = _r(costos_totales - ventas)
    subsidio_pct = _r((subsidio / costos_totales * 100.0) if costos_totales else 0)
    return {
        "items": costos,
        "costos_totales": costos_totales,
        "costo_pax": _r(costo_pax),
        "matriz": matriz,
        "ventas_totales": ventas,
        "subsidio": subsidio,
        "subsidio_pct": subsidio_pct,
        "pax_categorizados": sum(dist.values()),
        "total_pagar": ventas,
        "valor_pax": _r(ventas / pax),
    }


def calcular_recreadores(
    parametros: Dict[str, float],
    recreadores: int = 1,
    jornadas: int = 1,
    taxis_trayecto: int = 0,
    taxis_ida_vuelta: int = 0,
    desayunos: int = 0,
    almuerzos: int = 0,
    cenas: int = 0,
    seguros: Optional[int] = None,
    recargos_nocturnos: int = 0,
    horas_extra_diurnas: float = 0,
    horas_extra_nocturnas: float = 0,
) -> Dict[str, Any]:
    n = max(int(recreadores or 0), 0)
    seguros_n = n if seguros is None else int(seguros)
    lineas = [
        ("Jornada recreador", n * max(int(jornadas or 0), 0), parametros.get("jornada_recreador", 157400), "incluido"),
        ("Taxi trayecto", int(taxis_trayecto or 0), parametros.get("taxi_trayecto", 21000), "exento"),
        ("Taxi ida y vuelta", int(taxis_ida_vuelta or 0), parametros.get("taxi_ida_vuelta", 42000), "exento"),
        ("Desayuno staff", int(desayunos or 0), parametros.get("desayuno_staff", 16000), "incluido"),
        ("Almuerzo staff", int(almuerzos or 0), parametros.get("almuerzo_staff", 24000), "incluido"),
        ("Cena staff", int(cenas or 0), parametros.get("cena_staff", 20000), "incluido"),
        ("Seguro asistencia médica staff", seguros_n, parametros.get("seguro_staff", 3700), "exento"),
        ("Recargo nocturno", int(recargos_nocturnos or 0), parametros.get("recargo_nocturno", 4225), "incluido"),
        ("Hora extra diurna", float(horas_extra_diurnas or 0), parametros.get("hora_extra_diurna", 15089), "incluido"),
        ("Hora extra nocturna", float(horas_extra_nocturnas or 0), parametros.get("hora_extra_nocturna", 17076), "incluido"),
    ]
    detalle: List[Dict[str, Any]] = []
    total = 0.0
    for concepto, cantidad, unitario, regimen in lineas:
        if not cantidad:
            continue
        calc = calcular_item_evento(cantidad, unitario, 0, regimen)
        detalle.append({
            "concepto": concepto,
            "cantidad": cantidad,
            "valor_unitario": unitario,
            "regimen_iva": regimen,
            **calc,
        })
        total += calc["total_neto"]
    return {"detalle": detalle, "total": _r(total), "recreadores": n}
