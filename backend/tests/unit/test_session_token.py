"""002 T68 y T75: token de sesión y la clave que lo firma (RNF-5, plan 002 §5.5)."""

import base64
import hashlib
import hmac

import pytest

from finanzas.domain.session_token import (
    is_authentic,
    new_token,
    signing_key,
    token_hash,
)

PASSWORD = "clave-de-prueba-de-16"  # sintética
SECRET = "secreto-de-prueba-de-32-caracteres"  # sintético
KEY = signing_key(SECRET, PASSWORD)


def test_own_token_is_authentic() -> None:
    assert is_authentic(new_token(KEY), KEY)


def test_token_carries_32_random_bytes_and_never_repeats() -> None:
    random_part = new_token(KEY).split(".")[0]
    assert len(base64.urlsafe_b64decode(random_part + "=")) == 32
    assert len({new_token(KEY) for _ in range(100)}) == 100


@pytest.mark.parametrize(
    "other",
    [signing_key(SECRET, PASSWORD + "x"), signing_key(SECRET + "x", PASSWORD)],
)
def test_changing_the_password_or_the_secret_invalidates_the_token(
    other: bytes,
) -> None:
    assert not is_authentic(new_token(KEY), other)


def test_the_password_alone_cannot_reproduce_the_signature() -> None:
    """R-16: con una cookie robada no se pueden comprobar contraseñas."""
    token = new_token(KEY)
    random_part, signature = token.split(".")
    guess = hmac.new(PASSWORD.encode(), random_part.encode(), hashlib.sha256).digest()
    assert signature != base64.urlsafe_b64encode(guess).decode().rstrip("=")
    assert not is_authentic(token, PASSWORD.encode())
    assert not is_authentic(token, signing_key("", PASSWORD))


def test_altered_tokens_are_rejected() -> None:
    random_part, signature = new_token(KEY).split(".")
    other_random, other_signature = new_token(KEY).split(".")
    assert not is_authentic(f"{random_part}.{other_signature}", KEY)
    assert not is_authentic(f"{other_random}.{signature}", KEY)
    assert not is_authentic(f"{random_part}.{signature}x", KEY)


@pytest.mark.parametrize("fake", ["", ".", "abc", "abc.def", "a.b.c", "ñ.ü"])
def test_invented_tokens_are_rejected(fake: str) -> None:
    assert not is_authentic(fake, KEY)


def test_token_does_not_contain_the_password() -> None:
    assert PASSWORD not in new_token(KEY)


def test_hash_is_sha256_in_hexadecimal() -> None:
    token = new_token(KEY)
    assert token_hash(token) == hashlib.sha256(token.encode()).hexdigest()
    assert len(token_hash(token)) == 64
