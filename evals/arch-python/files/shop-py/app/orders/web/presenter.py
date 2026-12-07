import json

from app.orders.application.list import list_orders
from app.orders.application.report import report_orders
from app.orders.application.place import place_orders


def present(entity_id: str) -> str:
    return json.dumps({"list": list_orders(entity_id), "report": report_orders(entity_id), "first": place_orders(entity_id)})
