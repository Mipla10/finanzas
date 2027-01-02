"""002 T72: copiar la base y comprobar que la copia sirve (RNF-12, plan 002 §6.10).

Corren los programas de verdad (docker, pg_dump, gpg y pg_restore) contra una
base sintética propia. Nada toca `finanzas`, la base local de la persona.
"""

import importlib.util
import stat
import subprocess
import sys
import uuid
from collections.abc import Callable, Iterator
from datetime import date, timedelta
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from conftest import BACKEND_DIR, TEST_DATABASE_URL
from sqlalchemy import Engine, make_url, select, text
from sqlalchemy.orm import Session

from finanzas.db.base import Base, make_engine
from finanzas.db.models import Account, Category, CategoryBudget, User, UserSession
from finanzas.domain.dates import FixedClock
from finanzas.services.balances import get_balances


def _load_script() -> ModuleType:
    """scripts/ no es un paquete: se carga desde su archivo."""
    path = BACKEND_DIR / "scripts" / "backup.py"
    spec = importlib.util.spec_from_file_location("backup", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules["backup"] = module
    spec.loader.exec_module(module)
    return module


backup = _load_script()

SOURCE_DB = "finanzas_backup_source"
ROLE = "backup_reader_sintetico"
# Con símbolos: en una URL van codificados y deben llegar bien a pg_dump.
ROLE_PASSWORD = "clave/sintetica@de:prueba"
KEY = "clave-inventada-de-la-copia"
NOW = "2026-12-29T21:05:09-05:00"


@pytest.fixture(scope="module")
def admin() -> Iterator[Engine]:
    engine = make_engine(TEST_DATABASE_URL).execution_options(
        isolation_level="AUTOCOMMIT"
    )
    yield engine
    engine.dispose()


def _run(admin: Engine, *statements: str) -> None:
    with admin.connect() as connection:
        for statement in statements:
            connection.execute(text(statement))


def _exists(admin: Engine, database: str) -> bool:
    with admin.connect() as connection:
        return bool(
            connection.scalar(
                text("SELECT count(*) FROM pg_database WHERE datname = :name"),
                {"name": database},
            )
        )


@pytest.fixture
def source_url(admin: Engine) -> Iterator[str]:
    """Una base con las migraciones aplicadas y un usuario solo para copiarla."""
    drop = (
        f"DROP DATABASE IF EXISTS {SOURCE_DB} WITH (FORCE)",
        f"DROP ROLE IF EXISTS {ROLE}",
    )
    password = ROLE_PASSWORD.replace(":", r"\:")  # `:x` sería un parámetro
    _run(
        admin,
        *drop,
        f"CREATE ROLE {ROLE} LOGIN SUPERUSER PASSWORD '{password}'",
        f"CREATE DATABASE {SOURCE_DB}",
    )
    url = make_url(TEST_DATABASE_URL).set(
        database=SOURCE_DB, username=ROLE, password=ROLE_PASSWORD
    )
    rendered = url.render_as_string(hide_password=False)
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.set_main_option("sqlalchemy.url", rendered.replace("%", "%%"))
    command.upgrade(config, "head")
    yield rendered
    _run(admin, *drop)


@pytest.fixture
def db_session(source_url: str) -> Iterator[Session]:
    """Reemplaza a la del proyecto: aquí los datos sí se guardan, para copiarlos."""
    engine = make_engine(source_url)
    with Session(engine) as session:
        yield session
    engine.dispose()


@pytest.fixture
def filled(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    month_scenario: dict[str, Account],
) -> Session:
    """El mes de ejemplo y una sesión abierta, guardados en la base de origen."""
    db_session.add(
        UserSession(
            id=uuid.uuid4(),
            owner_id=owner_a.id,
            token_hash="a" * 64,
            created_at=clock.now(),
            expires_at=clock.now() + timedelta(days=30),
        )
    )
    db_session.commit()
    return db_session


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    return tmp_path / "Respaldos" / "finanzas"


@pytest.fixture
def make_backup(source_url: str, folder: Path) -> Callable[[], Path]:
    return lambda: backup.create(source_url, KEY, folder, FixedClock(NOW))


@pytest.fixture
def commands(monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    """Los argumentos de cada programa que se ejecuta, y se ejecuta de verdad."""
    seen: list[list[str]] = []
    real = subprocess.Popen

    def spy(args: list[str], *rest: Any, **options: Any) -> Any:
        seen.append([str(arg) for arg in args])
        return real(args, *rest, **options)

    monkeypatch.setattr(backup.subprocess, "Popen", spy)
    return seen


def rows(engine: Engine) -> dict[str, list[tuple[Any, ...]]]:
    """Todo el contenido, por tabla."""
    with engine.connect() as connection:
        return {
            table.name: sorted(
                (tuple(row) for row in connection.execute(select(table))), key=str
            )
            for table in Base.metadata.sorted_tables
        }


def balances(engine: Engine, owner_id: uuid.UUID) -> Any:
    with Session(engine) as session:
        return get_balances(session, owner_id)


# --- Copiar y restaurar ---


def test_restoring_keeps_everything_except_the_sessions(
    filled: Session, owner_a: User, make_backup: Callable[[], Path], admin: Engine
) -> None:
    source = filled.get_bind()
    before = rows(source)
    assert before["movements"] and before["movement_versions"] and before["accounts"]
    assert len(before["sessions"]) == 1

    with backup.restored(make_backup(), KEY) as engine:
        after = rows(engine)
        assert balances(engine, owner_a.id) == balances(source, owner_a.id)

    assert after.pop("sessions") == []
    before.pop("sessions")
    assert after == before
    assert not _exists(admin, backup.RESTORE_DATABASE)  # la borra al terminar


def test_003_t11_a_budget_is_copied_and_restored(
    filled: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_backup: Callable[[], Path],
) -> None:
    category = make_category(owner_a, name="Domicilios Prueba")
    for month, amount in ((1, 40000000), (3, None)):  # un tope y su final
        filled.add(
            CategoryBudget(
                id=uuid.uuid4(),
                owner_id=owner_a.id,
                category_id=category.id,
                effective_from=date(2027, month, 1),
                amount_cents=amount,
                created_at=clock.now(),
                updated_at=clock.now(),
            )
        )
    filled.commit()
    before = rows(filled.get_bind())["category_budgets"]
    assert len(before) == 2

    with backup.restored(make_backup(), KEY) as engine:
        assert rows(engine)["category_budgets"] == before


def test_check_shows_a_summary_to_compare_with_the_app(
    filled: Session,
    owner_a: User,
    make_backup: Callable[[], Path],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    path = make_backup()
    total = get_balances(filled, owner_a.id).total_cents
    monkeypatch.setattr(backup.getpass, "getpass", lambda _: KEY)
    assert backup.main(["check", str(path)]) == 0
    output = capsys.readouterr().out
    head = filled.scalar(text("SELECT version_num FROM alembic_version"))
    assert f"Migraciones: {head}" in output
    assert "Cuentas: 4" in output
    assert "Movimientos: 8" in output
    assert f"Saldo total: {backup.pesos(total)}" in output


@pytest.mark.parametrize(
    ("cents", "expected"),
    [
        (0, "$ 0"),
        (2500000, "$ 25.000"),
        (123456, "$ 1.234,56"),
        (-500005, "-$ 5.000,05"),
    ],
)
def test_pesos(cents: int, expected: str) -> None:
    assert backup.pesos(cents) == expected


# --- Cifrado y permisos ---


def test_the_copy_is_encrypted_and_only_for_its_owner(
    filled: Session, make_backup: Callable[[], Path], folder: Path
) -> None:
    path = make_backup()
    content = path.read_bytes()
    assert b"PGDMP" not in content  # la marca de una copia sin cifrar
    assert b"Nequi" not in content
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert stat.S_IMODE(folder.stat().st_mode) == 0o700
    packets = subprocess.run(
        [
            *("gpg", "--batch", "--pinentry-mode", "loopback", "--no-symkey-cache"),
            *("--passphrase", KEY, "--list-packets", str(path)),
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert "cipher 9" in packets  # AES-256


def test_the_wrong_key_does_not_open_it(
    make_backup: Callable[[], Path], admin: Engine
) -> None:
    path = make_backup()
    with (
        pytest.raises(backup.BackupError, match="clave"),
        backup.restored(path, "otra-clave"),
    ):
        pass
    assert not _exists(admin, backup.RESTORE_DATABASE)


@pytest.mark.parametrize("damage", ["cortada", "alterada", "otra cosa"])
def test_a_damaged_copy_is_not_reported_as_good(
    filled: Session, make_backup: Callable[[], Path], admin: Engine, damage: str
) -> None:
    path = make_backup()
    content = bytearray(path.read_bytes())
    if damage == "cortada":
        content = content[: len(content) // 2]
    elif damage == "alterada":
        content[-10] ^= 0xFF  # el final: los datos llegan bien, el sello no
    else:
        content = bytearray(b"esto no es una copia")
    path.write_bytes(content)
    with pytest.raises(backup.BackupError), backup.restored(path, KEY):
        pass
    assert not _exists(admin, backup.RESTORE_DATABASE)


# --- La cadena de conexión no queda a la vista ---


def _secrets(url: str) -> list[str]:
    return [url, ROLE, ROLE_PASSWORD, str(make_url(url).render_as_string(False)), KEY]


def test_secrets_are_not_in_the_output_nor_in_the_arguments(
    source_url: str,
    folder: Path,
    commands: list[list[str]],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    answers = iter([source_url, KEY, KEY])
    monkeypatch.setattr(backup.getpass, "getpass", lambda _: next(answers))
    monkeypatch.setattr(backup, "BACKUP_DIR", folder)
    assert backup.main(["create"]) == 0
    [path] = folder.iterdir()

    captured = capsys.readouterr()
    assert str(path) in captured.out
    shown = captured.out + captured.err + str(commands)
    assert len(commands) == 2  # pg_dump y gpg
    assert [secret for secret in _secrets(source_url) if secret in shown] == []


def test_a_failed_copy_says_why_without_secrets_and_leaves_no_file(
    source_url: str,
    folder: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    wrong = make_url(source_url).set(password="clave-equivocada-sintetica")
    url = wrong.render_as_string(hide_password=False)
    answers = iter([url, KEY, KEY])
    monkeypatch.setattr(backup.getpass, "getpass", lambda _: next(answers))
    monkeypatch.setattr(backup, "BACKUP_DIR", folder)
    assert backup.main(["create"]) == 1

    captured = capsys.readouterr()
    assert "password authentication failed" in captured.err
    shown = captured.out + captured.err
    secrets = [*_secrets(url), "clave-equivocada-sintetica"]
    assert [secret for secret in secrets if secret in shown] == []
    assert list(folder.iterdir()) == []


def test_a_failed_encryption_leaves_no_file(
    source_url: str, folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(backup, "GPG_ENCRYPT", ["gpg", "--opcion-que-no-existe"])
    with pytest.raises(backup.BackupError):
        backup.create(source_url, KEY, folder, FixedClock(NOW))
    assert list(folder.iterdir()) == []


@pytest.mark.parametrize(
    ("url", "reason"),
    [
        ("postgresql://u:p@ep-demo-pooler.us-east-1.example/db", "pooler"),
        ("mysql://u:p@servidor.example/db", "postgresql://"),
        ("esto no es una cadena", "postgresql://"),
        ("postgresql://u@servidor.example/db", "completa"),
        ("postgresql://u:p@servidor.example/db?raro=1", "raro"),
    ],
)
def test_other_connection_strings_are_rejected(
    folder: Path, commands: list[list[str]], url: str, reason: str
) -> None:
    with pytest.raises(backup.BackupError, match=reason) as error:
        backup.create(url, KEY, folder, FixedClock(NOW))
    assert url not in str(error.value)
    assert commands == []


def test_a_remote_connection_is_always_encrypted() -> None:
    remote = backup.connection_variables("postgresql+psycopg://u:p%40@host.example/db")
    assert remote["PGSSLMODE"] == "require"
    assert (remote["PGHOST"], remote["PGPORT"]) == ("host.example", "5432")
    assert (remote["PGUSER"], remote["PGPASSWORD"]) == ("u", "p@")
    neon = backup.connection_variables(
        "postgresql://u:p@host.example/db?sslmode=verify-full&channel_binding=require"
    )
    assert neon["PGSSLMODE"] == "verify-full"
    assert neon["PGCHANNELBINDING"] == "require"
    with pytest.raises(backup.BackupError, match="sslmode"):
        backup.connection_variables("postgresql://u:p@host.example/db?sslmode=disable")


# --- Nombre y carpeta ---


def test_the_name_has_the_date_and_time_of_bogota(
    make_backup: Callable[[], Path], folder: Path
) -> None:
    assert make_backup() == folder / "finanzas-2026-12-29-210509.dump.gpg"


def test_an_existing_copy_is_never_overwritten(
    source_url: str, folder: Path, commands: list[list[str]]
) -> None:
    folder.mkdir(parents=True)
    existing = folder / "finanzas-2026-12-29-210509.dump.gpg"
    existing.write_bytes(b"copia anterior")
    with pytest.raises(backup.BackupError, match="Ya existe"):
        backup.create(source_url, KEY, folder, FixedClock(NOW))
    assert existing.read_bytes() == b"copia anterior"
    assert list(folder.iterdir()) == [existing]
    assert commands == []


def test_the_repository_is_not_a_place_for_copies(commands: list[list[str]]) -> None:
    inside = BACKEND_DIR / "copias"
    with pytest.raises(backup.BackupError, match="repositorio"):
        backup.create("postgresql://u:p@h.example/db", KEY, inside, FixedClock(NOW))
    assert not inside.exists()
    assert commands == []


def test_copies_go_to_the_folder_of_the_guide() -> None:
    assert Path.home() / "Respaldos" / "finanzas" == backup.BACKUP_DIR


# --- Restaurar solo en la base local aparte ---


def test_only_restores_in_a_local_server(
    tmp_path: Path, commands: list[list[str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@servidor.example/finanzas")
    copy = tmp_path / "copia.dump.gpg"
    copy.write_bytes(b"x")
    with (
        pytest.raises(backup.BackupError, match="localhost"),
        backup.restored(copy, KEY),
    ):
        pass
    assert commands == []


def test_an_existing_restore_database_is_not_touched(
    tmp_path: Path, admin: Engine, commands: list[list[str]]
) -> None:
    assert backup.RESTORE_DATABASE == "finanzas_restore"
    copy = tmp_path / "copia.dump.gpg"
    copy.write_bytes(b"x")
    _run(admin, f"CREATE DATABASE {backup.RESTORE_DATABASE}")
    try:
        with (
            pytest.raises(backup.BackupError, match="ya existe"),
            backup.restored(copy, KEY),
        ):
            pass
        assert _exists(admin, backup.RESTORE_DATABASE)
        assert commands == []
    finally:
        _run(admin, f"DROP DATABASE {backup.RESTORE_DATABASE}")


def test_a_missing_file_is_explained(tmp_path: Path) -> None:
    with (
        pytest.raises(backup.BackupError, match="No encuentro"),
        backup.restored(tmp_path / "no-esta.dump.gpg", KEY),
    ):
        pass


# --- Preguntas ---


def test_the_key_is_asked_twice_and_must_match(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for answers in (["una", "otra"], ["", ""]):
        pending = iter(["postgresql://u:p@h.example/db", *answers])
        monkeypatch.setattr(backup.getpass, "getpass", lambda _, p=pending: next(p))
        assert backup.main(["create"]) == 1
        assert "clave" in capsys.readouterr().err


def test_without_a_way_to_hide_the_text_it_does_not_ask(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def visible(_: str) -> str:
        backup.warnings.warn("se vería", backup.getpass.GetPassWarning, stacklevel=2)
        return "secreto-a-la-vista"

    monkeypatch.setattr(backup.getpass, "getpass", visible)
    assert backup.main(["create"]) == 1
    assert "terminal" in capsys.readouterr().err
