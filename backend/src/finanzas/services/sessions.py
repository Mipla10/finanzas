"""Abrir, comprobar y cerrar sesiones (RF-1, RF-2, plan 002 §5.5)."""

import uuid

from sqlalchemy.orm import Session

from finanzas.db.models import UserSession
from finanzas.db.repositories import sessions as repo
from finanzas.domain.dates import Clock
from finanzas.domain.session_token import SESSION_LIFETIME, new_token, token_hash


def open_session(
    session: Session, owner_id: uuid.UUID, clock: Clock, signing_key: bytes
) -> str:
    """Abre una sesión y devuelve su token: es la única vez que existe completo."""
    now = clock.now()
    repo.delete_expired(session, owner_id, now)
    token = new_token(signing_key)
    session.add(
        UserSession(
            id=uuid.uuid4(),
            owner_id=owner_id,
            token_hash=token_hash(token),
            created_at=now,
            expires_at=now + SESSION_LIFETIME,
        )
    )
    session.commit()
    return token


def is_open(session: Session, owner_id: uuid.UUID, clock: Clock, token: str) -> bool:
    """¿Es una sesión del dueño que no se ha cerrado ni ha vencido?"""
    return repo.is_open(session, owner_id, token_hash(token), clock.now())


def close_session(session: Session, owner_id: uuid.UUID, token: str) -> None:
    repo.delete_one(session, owner_id, token_hash(token))
    session.commit()


def close_all_sessions(session: Session, owner_id: uuid.UUID) -> None:
    repo.delete_all(session, owner_id)
    session.commit()
