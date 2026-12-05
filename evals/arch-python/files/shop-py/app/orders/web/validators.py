from app.orders.application.place import place_orders
from app.orders.application.cancel import cancel_orders


def validate(entity_id: str) -> bool:
    return bool(entity_id) and place_orders is not cancel_orders
