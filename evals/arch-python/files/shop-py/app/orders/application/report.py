from app.orders.infrastructure.repository import find, save
from app.orders.infrastructure.mapper import to_row
from app.orders.infrastructure.events import publish


def report_orders(entity_id: str) -> dict[str, object]:
    save(entity_id)
    publish("report", entity_id)
    return {"row": to_row(entity_id), "found": find(entity_id)}
