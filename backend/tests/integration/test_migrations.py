"""T14: las migraciones van y vuelven, y coinciden con los modelos (regla 7).

003 T11: además, la 0006 no cambia ninguna fila existente (RNF-7).
"""

import uuid
from collections.abc import Iterator
from datetime import UTC, date, datetime
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from conftest import BACKEND_DIR, TEST_DATABASE_URL
from sqlalchemy import Engine, MetaData, inspect, make_url, select, text

from finanzas.db.base import make_engine

TABLES = {
    "users",
    "accounts",
    "categories",
    "movements",
    "movement_versions",
    "sessions",
    "category_budgets",
}


def test_migrations_go_down_to_base_and_back_up(
    db_engine: Engine, alembic_config: Config
) -> None:
    try:
        command.downgrade(alembic_config, "base")
        assert TABLES.isdisjoint(inspect(db_engine).get_table_names())
    finally:
        command.upgrade(alembic_config, "head")  # deja la BD lista para los demás
    assert set(inspect(db_engine).get_table_names()) >= TABLES


def test_models_and_migrations_say_the_same(
    db_engine: Engine, alembic_config: Config
) -> None:
    """Si alguien cambia un modelo sin crear su migración, esto falla."""
    command.check(alembic_config)


# --- 003 T11: pasar de 0005 a 0006 con datos ---

MIGRATION_DB = "finanzas_migration_test"  # propia: aquí los datos sí se guardan
NOW = datetime(2027, 1, 2, 15, 0, tzinfo=UTC)


@pytest.fixture
def at_0005() -> Iterator[tuple[Engine, Config]]:
    """Una base aparte detenida en la 0005, como la publicada antes de la 003."""
    admin = make_engine(TEST_DATABASE_URL).execution_options(
        isolation_level="AUTOCOMMIT"
    )
    drop = text(f"DROP DATABASE IF EXISTS {MIGRATION_DB} WITH (FORCE)")
    with admin.connect() as connection:
        connection.execute(drop)
        connection.execute(text(f"CREATE DATABASE {MIGRATION_DB}"))
    url = make_url(TEST_DATABASE_URL).set(database=MIGRATION_DB)
    rendered = url.render_as_string(hide_password=False)
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.set_main_option("sqlalchemy.url", rendered.replace("%", "%%"))
    command.upgrade(config, "0005")
    engine = make_engine(rendered)
    yield engine, config
    engine.dispose()
    with admin.connect() as connection:
        connection.execute(drop)
    admin.dispose()


def fill(engine: Engine) -> None:
    """Datos sintéticos en cada tabla de la 0005.

    Se escriben con las tablas que tiene la base, no con los modelos: así la
    prueba sigue sirviendo aunque los modelos cambien después.
    """
    metadata = MetaData()
    metadata.reflect(engine)
    user, bank, pocket, food, salary = (uuid.uuid4() for _ in range(5))

    def account(id_: uuid.UUID, name: str, **extra: Any) -> dict[str, Any]:
        return {
            "id": id_,
            "owner_id": user,
            "name": name,
            "name_key": name.casefold(),
            "type": "bank",
            "initial_balance_cents": 150000000,
            "start_date": date(2027, 1, 1),
            "created_at": NOW,
            **extra,
        }

    def category(id_: uuid.UUID, name: str, kind: str, **extra: Any) -> dict[str, Any]:
        return {
            "id": id_,
            "owner_id": user,
            "name": name,
            "name_key": name.casefold(),
            "kind": kind,
            "created_at": NOW,
            **extra,
        }

    shapes: list[dict[str, Any]] = [
        {"type": "expense", "from_account_id": bank, "category_id": food},
        {"type": "income", "to_account_id": bank, "category_id": salary},
        {"type": "transfer", "from_account_id": bank, "to_account_id": pocket},
        {"type": "yield", "to_account_id": pocket},
        {
            "type": "adjustment",
            "from_account_id": bank,
            "adjustment_direction": "out",
            "voided_at": NOW,
            "void_reason": "Motivo inventado",
        },
    ]
    with engine.begin() as connection:

        def insert(table: str, **row: Any) -> None:
            connection.execute(metadata.tables[table].insert().values(**row))

        insert("users", id=user, created_at=NOW)
        insert("accounts", **account(bank, "Banco Prueba"))
        insert("accounts", **account(pocket, "Bolsillo", type="pocket", parent_id=bank))
        insert("categories", **category(food, "Comida Prueba", "expense"))
        insert("categories", **category(salary, "Sueldo", "income", archived_at=NOW))
        for number, shape in enumerate(shapes, start=1):
            movement = uuid.uuid4()
            data = {"amount_cents": number * 1000, "date": date(2027, 1, number)}
            insert(
                "movements",
                id=movement,
                owner_id=user,
                created_at=NOW,
                updated_at=NOW,
                current_version=1,
                merchant="Tienda Ñandú",
                merchant_key="tienda ñandú",
                **data,
                **shape,
            )
            refs = {k: v for k, v in shape.items() if k.endswith("_id")}
            insert(
                "movement_versions",
                id=uuid.uuid4(),
                owner_id=user,
                movement_id=movement,
                version_no=1,
                changed_fields=[],
                created_at=NOW,
                **data,
                **refs,
            )
        insert(
            "sessions",
            id=uuid.uuid4(),
            owner_id=user,
            token_hash="a" * 64,
            created_at=NOW,
            expires_at=NOW,
        )


def contents(engine: Engine) -> dict[str, Any]:
    """Las columnas y todas las filas de cada tabla que hay en la base."""
    metadata = MetaData()
    metadata.reflect(engine)
    with engine.connect() as connection:
        return {
            name: (
                [(column.name, str(column.type)) for column in table.columns],
                sorted((tuple(r) for r in connection.execute(select(table))), key=str),
            )
            for name, table in metadata.tables.items()
        }


def test_0006_only_adds_a_table_and_leaves_every_row_identical(
    at_0005: tuple[Engine, Config],
) -> None:
    engine, config = at_0005
    fill(engine)
    before = contents(engine)
    assert all(rows for _, rows in before.values()), "una tabla quedó sin datos"
    assert before.pop("alembic_version")[1] == [("0005",)]

    command.upgrade(config, "0006")

    after = contents(engine)
    assert after.pop("alembic_version")[1] == [("0006",)]
    assert after.pop("category_budgets")[1] == []  # la única novedad, vacía
    assert after == before
