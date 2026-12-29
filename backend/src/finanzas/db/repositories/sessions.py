"""Consultas de sesiones, siempre limitadas al dueño (RNF-10)."""

import uuid
from datetime import datetime

from sqlalchemy import delete, exists, select
from sqlalchemy.orm import Session

from finanzas.db.models import UserSession


def is_open(
    session: Session, owner_id: uuid.UUID, token_hash: str, now: datetime
) -> bool:
    query = exists().where(
        UserSession.owner_id == owner_id,
        UserSession.token_hash == token_hash,
        UserSession.expires_at > now,
    )
    return bool(session.scalar(select(query)))


def delete_one(session: Session, owner_id: uuid.UUID, token_hash: str) -> None:
    session.execute(
        delete(UserSession).where(
            UserSession.owner_id == owner_id, UserSession.token_hash == token_hash
        )
    )


def delete_all(session: Session, owner_id: uuid.UUID) -> None:
    session.execute(delete(UserSession).where(UserSession.owner_id == owner_id))


def delete_expired(session: Session, owner_id: uuid.UUID, now: datetime) -> None:
    session.execute(
        delete(UserSession).where(
            UserSession.owner_id == owner_id, UserSession.expires_at <= now
        )
    )
