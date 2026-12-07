from app.billing.infrastructure.repository import find, save
from app.billing.infrastructure.mapper import to_row
from app.billing.infrastructure.events import publish


def invoice_billing(entity_id: str) -> dict[str, object]:
    save(entity_id)
    publish("invoice", entity_id)
    return {"row": to_row(entity_id), "found": find(entity_id)}
