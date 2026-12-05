from app.orders.infrastructure.repository import find


def lookup(entity_id: str) -> object | None:
    return find(entity_id)
