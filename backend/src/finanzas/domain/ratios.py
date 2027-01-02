"""Porcentajes y promedios exactos (003 RF-3, plan 003 §3.3).

Solo enteros: nunca se pierde un centavo por el camino. La mitad exacta se aleja
de cero: 12,5 → 13 y −12,5 → −13.
"""

CENTS_PER_PESO = 100


def round_half_away(numerator: int, denominator: int) -> int:
    """numerator ÷ denominator al entero más cercano. El denominador es positivo."""
    sign = -1 if numerator < 0 else 1
    return sign * ((2 * abs(numerator) + denominator) // (2 * denominator))


def percent(part: int, total: int) -> int:
    """Qué porcentaje de `total` es `part`. El total es mayor que cero."""
    return round_half_away(100 * part, total)


def average(total_cents: int, months: int) -> int:
    """Promedio mensual en centavos, redondeado al peso."""
    pesos = round_half_away(total_cents, CENTS_PER_PESO * months)
    return pesos * CENTS_PER_PESO
