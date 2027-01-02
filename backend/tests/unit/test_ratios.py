"""003 T2: redondeo exacto, solo con enteros (RF-3, RNF-1, plan 003 §3.3)."""

import ast
from pathlib import Path

import pytest

from finanzas.domain import ratios
from finanzas.domain.money import MAX_CENTS
from finanzas.domain.ratios import average, percent, round_half_away


@pytest.mark.parametrize(
    ("numerator", "denominator", "expected"),
    [(5, 2, 3), (-5, 2, -3), (4, 3, 1), (-4, 3, -1), (5, 3, 2), (0, 7, 0), (6, 3, 2)],
)
def test_half_goes_away_from_zero(
    numerator: int, denominator: int, expected: int
) -> None:
    assert round_half_away(numerator, denominator) == expected


@pytest.mark.parametrize(
    ("part", "total", "expected"),
    [
        (125, 1000, 13),  # 12,5 %
        (-125, 1000, -13),
        (1249, 10000, 12),  # 12,49 %
        (15000000, 96000000, 16),  # plan §3.8: 15,6 %
        (5000000, 5000000, 100),
        (0, 5000000, 0),
    ],
)
def test_percent(part: int, total: int, expected: int) -> None:
    assert percent(part, total) == expected


def test_amounts_near_the_technical_limit_are_exact() -> None:
    assert percent(MAX_CENTS, MAX_CENTS) == 100
    # Con float esta mitad exacta se perdería: (2^53 − 1) / 2 termina en ,5.
    assert round_half_away(MAX_CENTS, 2) == 4503599627370496
    assert average(3 * 9007199254740900, 3) == 9007199254740900


def test_average_is_rounded_to_the_peso() -> None:
    assert average(149, 1) == 100
    assert average(150, 1) == 200
    assert average(-150, 1) == -200  # el ahorro puede ser negativo
    assert average(262000000, 2) == 131000000  # plan §3.8


def test_s003_cl_14_average_of_three_months() -> None:
    assert average(1000000 + 1000000 + 1000100, 3) == 1000000


def test_s003_cl_18_three_equal_parts_are_33_each() -> None:
    assert [percent(part, 30000) for part in (10000, 10000, 10000)] == [33, 33, 33]


def test_the_file_has_no_float_nor_true_division() -> None:
    tree = ast.parse(Path(ratios.__file__).read_text(encoding="utf-8"))
    nodes = list(ast.walk(tree))
    assert not [n for n in nodes if isinstance(n, ast.Div)]
    assert not [n for n in nodes if isinstance(n, ast.Name) and n.id == "float"]
    assert not [
        n for n in nodes if isinstance(n, ast.Constant) and isinstance(n.value, float)
    ]
