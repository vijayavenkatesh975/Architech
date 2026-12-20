from decimal import ROUND_HALF_UP, Decimal

FACTORS = {"ft": "304.8", "in": "25.4", "m": "1000", "cm": "10", "mm": "1"}


def mm(value, unit="ft"):
    if unit not in FACTORS:
        raise ValueError("Unsupported unit.")
    return int(
        (Decimal(str(value)) * Decimal(FACTORS[unit])).quantize(
            Decimal("1"), rounding=ROUND_HALF_UP
        )
    )
