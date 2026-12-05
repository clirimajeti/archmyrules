from app.orders.application.place import place_orders
from app.orders.application.cancel import cancel_orders
from app.orders.application.confirm import confirm_orders
from app.orders.application.list import list_orders
from app.orders.application.report import report_orders

HANDLERS = {
    "place": place_orders,
    "cancel": cancel_orders,
    "confirm": confirm_orders,
    "list": list_orders,
    "report": report_orders,
}
