"""002 T68: token de sesión firmado con APP_PASSWORD (RNF-5, plan 002 §5.5)."""

import base64
import hashlib

import pytest

from finanzas.domain.session_token import is_authentic, new_token, token_hash

PASSWORD = "clave-de-prueba-de-16"  # sintética


def test_own_token_is_authentic() -> None:
    assert is_authentic(new_token(PASSWORD), PASSWORD)


def test_token_carries_32_random_bytes_and_never_repeats() -> None:
    random_part = new_token(PASSWORD).split(".")[0]
    assert len(base64.urlsafe_b64decode(random_part + "=")) == 32
    assert len({new_token(PASSWORD) for _ in range(100)}) == 100


def test_changing_the_password_invalidates_the_token() -> None:
    assert not is_authentic(new_token(PASSWORD), PASSWORD + "x")


def test_altered_tokens_are_rejected() -> None:
    random_part, signature = new_token(PASSWORD).split(".")
    other_random, other_signature = new_token(PASSWORD).split(".")
    assert not is_authentic(f"{random_part}.{other_signature}", PASSWORD)
    assert not is_authentic(f"{other_random}.{signature}", PASSWORD)
    assert not is_authentic(f"{random_part}.{signature}x", PASSWORD)


@pytest.mark.parametrize("fake", ["", ".", "abc", "abc.def", "a.b.c", "ñ.ü"])
def test_invented_tokens_are_rejected(fake: str) -> None:
    assert not is_authentic(fake, PASSWORD)


def test_token_does_not_contain_the_password() -> None:
    assert PASSWORD not in new_token(PASSWORD)


def test_hash_is_sha256_in_hexadecimal() -> None:
    token = new_token(PASSWORD)
    assert token_hash(token) == hashlib.sha256(token.encode()).hexdigest()
    assert len(token_hash(token)) == 64
