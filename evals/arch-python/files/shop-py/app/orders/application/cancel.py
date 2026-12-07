from app.orders.infrastructure.repository import find, save
from app.orders.infrastructure.mapper import to_row
from app.orders.infrastructure.events import publish


def cancel_orders(entity_id: str) -> dict[str, object]:
    save(entity_id)
    publish("cancel", entity_id)
    return {"row": to_row(entity_id), "found": find(entity_id)}
