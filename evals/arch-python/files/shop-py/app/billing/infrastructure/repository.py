from app.billing.infrastructure.db import STORE
from app.billing.infrastructure.mapper import to_row


def save(entity_id: str) -> None:
    STORE[entity_id] = to_row(entity_id)


def find(entity_id: str) -> object | None:
    return STORE.get(entity_id)
