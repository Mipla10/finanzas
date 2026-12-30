"""Copias de seguridad de la base publicada (spec 002 RNF-12, plan 002 §6.10).

Desde backend/:

    uv run python scripts/backup.py create             # copia la base publicada
    uv run python scripts/backup.py check <archivo>    # prueba que la copia sirve

La cadena de conexión y la clave se piden sin mostrarlas. No se guardan ni van
en los argumentos de ningún programa: otros programas del computador los ven.
"""

import argparse
import getpass
import os
import shutil
import subprocess
import sys
import uuid
import warnings
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy import URL, Engine, func, make_url, select, text
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.orm import Session

from finanzas.config import DatabaseSettings
from finanzas.db.base import make_engine
from finanzas.db.models import Account, Movement, User
from finanzas.domain.dates import Clock, SystemClock
from finanzas.services.balances import get_balances

REPOSITORY = Path(__file__).resolve().parents[2]
BACKUP_DIR = Path.home() / "Respaldos" / "finanzas"
RESTORE_DATABASE = "finanzas_restore"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}

# La versión 16, la misma de Neon y de local: una más nueva puede generar copias
# que PostgreSQL 16 no restaura bien.
POSTGRES_IMAGE = "postgres:16"
PG_DUMP = ["pg_dump", "--format=custom", "--exclude-table-data=public.sessions"]
PG_RESTORE = [
    "pg_restore",
    "--exit-on-error",
    # Los dueños y permisos de Neon no existen en otra base.
    "--no-owner",
    "--no-privileges",
    f"--dbname={RESTORE_DATABASE}",
]
_GPG = ["gpg", "--batch", "--quiet", "--pinentry-mode=loopback", "--no-symkey-cache"]
GPG_ENCRYPT = [
    *_GPG,
    "--symmetric",
    "--cipher-algo=AES256",
    # Encarece cada intento de adivinar la clave de una copia robada.
    "--s2k-digest-algo=SHA512",
    "--s2k-count=65011712",
]
GPG_DECRYPT = [*_GPG, "--decrypt"]

# Lo que Neon agrega tras el «?» de la cadena → la variable que lee pg_dump.
_OPTIONS = {"sslmode": "PGSSLMODE", "channel_binding": "PGCHANNELBINDING"}
_ENCRYPTED_MODES = {"require", "verify-ca", "verify-full"}


class BackupError(Exception):
    """Algo salió mal. El mensaje se muestra tal cual: nunca lleva secretos."""


# --- Conexión ---


def connection_variables(raw_url: str) -> dict[str, str]:
    """La cadena de conexión como variables de entorno de PostgreSQL."""
    url = _parse(raw_url)
    if not (url.host and url.username and url.password and url.database):
        raise BackupError(
            "La cadena no está completa: debe traer usuario, clave, servidor y base."
        )
    if url.host.split(".")[0].endswith("-pooler"):
        raise BackupError(
            "Esa es la cadena con pooler, que no sirve para copiar. En Neon, "
            "desactiva «Connection pooling» y copia la directa."
        )
    variables = {
        "PGHOST": url.host,
        "PGPORT": str(url.port or 5432),
        "PGUSER": url.username,
        "PGPASSWORD": str(url.password),
        "PGDATABASE": url.database,
        "PGCONNECT_TIMEOUT": "30",
    }
    for name, value in url.query.items():
        if name not in _OPTIONS:
            raise BackupError(f"No conozco la opción «{name}» de la cadena.")
        variables[_OPTIONS[name]] = str(value)
    if url.host not in LOCAL_HOSTS:
        mode = variables.setdefault("PGSSLMODE", "require")
        if mode not in _ENCRYPTED_MODES:
            raise BackupError("Por internet, la cadena debe llevar sslmode=require.")
    return variables


def _parse(raw_url: str) -> URL:
    try:
        url = make_url(raw_url.strip())
    except (ArgumentError, ValueError):
        url = None
    if url is None or url.drivername not in {"postgresql", "postgresql+psycopg"}:
        # `from None` y sin el texto recibido: podría traer la clave.
        raise BackupError("La cadena debe empezar por postgresql://.") from None
    return url


def _local_url() -> URL:
    """La base del computador. Restaurar en otro servidor no está permitido."""
    try:
        url = _parse(DatabaseSettings().database_url)
    except ValidationError:
        raise BackupError("Falta DATABASE_URL en tu archivo .env.") from None
    if url.host not in LOCAL_HOSTS:
        raise BackupError(
            "La copia solo se prueba en localhost, y DATABASE_URL apunta a otro lado."
        )
    return url.set(drivername="postgresql+psycopg")


# --- Programas ---


def _in_postgres_image(command: list[str], variables: dict[str, str]) -> list[str]:
    """`-e NOMBRE` sin valor: Docker lo toma del entorno, no de los argumentos."""
    names = [part for name in variables for part in ("-e", name)]
    options = ["--rm", "--init", "--interactive", "--network=host", *names]
    return ["docker", "run", *options, POSTGRES_IMAGE, *command]


@contextmanager
def _passphrase(key: str) -> Iterator[int]:
    """La clave en un tubo que solo lee gpg. Devuelve el número del tubo."""
    reader, writer = os.pipe()
    try:
        with os.fdopen(writer, "wb") as pipe:
            pipe.write(key.encode())
        yield reader
    finally:
        os.close(reader)


def _require_programs() -> None:
    for program in ("docker", "gpg"):
        if shutil.which(program) is None:
            raise BackupError(f"Falta el programa «{program}».")


def _message(process: subprocess.Popen[bytes], hidden: Sequence[str] = ()) -> str:
    """Lo que dijo el programa, sin los datos de `hidden`."""
    assert process.stderr
    message = process.stderr.read().decode(errors="replace").strip()
    for secret in hidden:
        message = message.replace(secret, "***")
    return message


@contextmanager
def _pipeline() -> Iterator[list[subprocess.Popen[bytes]]]:
    """Los programas que se agreguen a la lista no sobreviven al bloque."""
    processes: list[subprocess.Popen[bytes]] = []
    try:
        yield processes
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
            process.wait()
            for stream in (process.stdout, process.stderr):
                if stream:
                    stream.close()


# --- Copiar ---


def create(raw_url: str, key: str, folder: Path, clock: Clock) -> Path:
    """Copia la base en un archivo cifrado y devuelve su ruta."""
    variables = connection_variables(raw_url)
    if folder.resolve().is_relative_to(REPOSITORY):
        raise BackupError("Las copias no se guardan dentro del repositorio.")
    _require_programs()
    path = folder / f"finanzas-{clock.now():%Y-%m-%d-%H%M%S}.dump.gpg"
    if path.exists():
        raise BackupError(f"Ya existe {path}. No se sobrescribe.")
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)

    # Mientras no termine bien, su nombre dice que está a medias.
    partial = path.with_name(path.name + ".partial")
    descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, "wb") as output:
            _dump_encrypted(variables, key, output.fileno())
            os.fsync(output.fileno())
        # A diferencia de renombrar, enlazar falla si el nombre ya existe.
        os.link(partial, path)
    except FileExistsError:
        raise BackupError(f"Ya existe {path}. No se sobrescribe.") from None
    finally:
        partial.unlink()
    return path


def _dump_encrypted(variables: dict[str, str], key: str, output: int) -> None:
    """pg_dump → gpg → archivo. La copia sin cifrar nunca toca el disco."""
    with _passphrase(key) as passphrase, _pipeline() as processes:
        dump = subprocess.Popen(
            _in_postgres_image(PG_DUMP, variables),
            env={**os.environ, **variables},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        processes.append(dump)
        encrypt = subprocess.Popen(
            [*GPG_ENCRYPT, f"--passphrase-fd={passphrase}"],
            stdin=dump.stdout,
            stdout=output,
            stderr=subprocess.PIPE,
            pass_fds=[passphrase],
        )
        processes.append(encrypt)
        assert dump.stdout
        dump.stdout.close()  # así pg_dump se entera si gpg termina antes
        if encrypt.wait() != 0:
            raise BackupError(f"No se pudo cifrar la copia:\n{_message(encrypt)}")
        if dump.wait() != 0:
            hidden = [variables[n] for n in ("PGPASSWORD", "PGHOST", "PGUSER")]
            raise BackupError(f"No se pudo copiar la base:\n{_message(dump, hidden)}")


# --- Comprobar ---


@contextmanager
def restored(path: Path, key: str) -> Iterator[Engine]:
    """La copia restaurada en una base local aparte, que se borra al salir."""
    if not path.is_file():
        raise BackupError(f"No encuentro {path}.")
    local = _local_url()
    _require_programs()
    # Se conecta a `postgres`, la base de mantenimiento, y nunca a `finanzas`.
    server = make_engine(
        local.set(database="postgres").render_as_string(hide_password=False),
        pooled=False,
    ).execution_options(isolation_level="AUTOCOMMIT")
    _create_restore_database(server)
    try:
        target = local.set(database=RESTORE_DATABASE)
        url = target.render_as_string(hide_password=False)
        _restore_decrypted(path, key, connection_variables(url))
        engine = make_engine(url, pooled=False)
        try:
            yield engine
        finally:
            engine.dispose()
    finally:
        with server.connect() as connection:
            connection.execute(text(f"DROP DATABASE {RESTORE_DATABASE} WITH (FORCE)"))
        server.dispose()


def _create_restore_database(server: Engine) -> None:
    try:
        with server.connect() as connection:
            exists = connection.scalar(
                text("SELECT 1 FROM pg_database WHERE datname = :name"),
                {"name": RESTORE_DATABASE},
            )
            if exists:
                raise BackupError(
                    f"La base local {RESTORE_DATABASE} ya existe. No la toco: "
                    "revisa qué tiene y bórrala tú si no la necesitas."
                )
            connection.execute(
                text(f"CREATE DATABASE {RESTORE_DATABASE} TEMPLATE template0")
            )
    except SQLAlchemyError:
        raise BackupError(
            "No se pudo preparar la base local. ¿Está encendida? "
            "Desde la raíz del proyecto: docker compose up -d db"
        ) from None


def _restore_decrypted(path: Path, key: str, variables: dict[str, str]) -> None:
    """archivo → gpg → pg_restore."""
    with _passphrase(key) as passphrase, _pipeline() as processes:
        decrypt = subprocess.Popen(
            [*GPG_DECRYPT, f"--passphrase-fd={passphrase}", str(path.resolve())],
            env={**os.environ, "LC_ALL": "C"},  # mensajes en inglés: se leen abajo
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            pass_fds=[passphrase],
        )
        processes.append(decrypt)
        restore = subprocess.Popen(
            _in_postgres_image(PG_RESTORE, variables),
            env={**os.environ, **variables},
            stdin=decrypt.stdout,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        processes.append(restore)
        assert decrypt.stdout
        decrypt.stdout.close()
        restore_code, decrypt_code = restore.wait(), decrypt.wait()
        # gpg también falla si pg_restore se detuvo antes: ahí manda pg_restore.
        opened = "decryption failed" not in (reason := _message(decrypt))
        if opened and restore_code != 0 and "no valid OpenPGP" not in reason:
            raise BackupError(f"No se pudo restaurar la copia:\n{_message(restore)}")
        if decrypt_code != 0:
            raise BackupError(
                "No se pudo abrir la copia: la clave no es esa o el archivo está "
                "dañado."
            )


def summary(engine: Engine) -> list[str]:
    """Lo que la persona compara con la app."""
    with Session(engine) as session:
        version = session.scalar(text("SELECT version_num FROM alembic_version"))
        accounts = movements = total = 0
        for owner_id in session.scalars(select(User.id)).all():
            accounts += _count(session, Account, owner_id)
            movements += _count(session, Movement, owner_id)
            total += get_balances(session, owner_id).total_cents
    return [
        f"Migraciones: {version}",
        f"Cuentas: {accounts} (con las archivadas)",
        f"Movimientos: {movements} (con los anulados)",
        f"Saldo total: {pesos(total)}",
    ]


def _count(
    session: Session, model: type[Account] | type[Movement], owner_id: uuid.UUID
) -> int:
    query = select(func.count()).select_from(model).where(model.owner_id == owner_id)
    return session.scalar(query) or 0


def pesos(cents: int) -> str:
    """Como los muestra la app: «$ 1.234,56», sin centavos si son cero."""
    whole, rest = divmod(abs(cents), 100)
    decimals = f",{rest:02d}" if rest else ""
    return f"{'-' if cents < 0 else ''}$ {whole:,}".replace(",", ".") + decimals


# --- Preguntas y comandos ---


def _ask(question: str) -> str:
    """Pregunta sin mostrar lo que se escribe o se pega."""
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(question)
        except getpass.GetPassWarning:
            raise BackupError(
                "Aquí no puedo ocultar lo que escribes. Usa una terminal normal."
            ) from None


def _create_command() -> None:
    url = _ask("Cadena directa de Neon (no se verá al pegarla): ")
    connection_variables(url)  # si está mal, avisa antes de pedir la clave
    key = _ask("Clave de la copia: ")
    if not key or key != _ask("Repite la clave: "):
        raise BackupError("La clave está vacía o no coincide. No se hizo la copia.")
    print("Copiando…")
    path = create(url, key, BACKUP_DIR, SystemClock())
    print(f"Copia cifrada lista: {path}")
    print(f"Ahora compruébala: uv run python scripts/backup.py check {path}")


def _check_command(path: Path) -> None:
    key = _ask("Clave de la copia: ")
    print(f"Restaurando en {RESTORE_DATABASE}, una base local aparte…")
    with restored(path, key) as engine:
        lines = summary(engine)
    print("La copia se puede restaurar. Compara con la app:")
    for line in lines:
        print(f"  {line}")
    print(f"La base {RESTORE_DATABASE} ya se borró.")


def main(arguments: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Copias de seguridad de la base.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create", help="copia la base publicada, cifrada")
    check = commands.add_parser("check", help="prueba que una copia se restaura")
    check.add_argument("file", type=Path, help="el archivo .dump.gpg")
    options = parser.parse_args(arguments)
    try:
        if options.command == "create":
            _create_command()
        else:
            _check_command(options.file)
    except BackupError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nCancelado.", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    sys.exit(main())
