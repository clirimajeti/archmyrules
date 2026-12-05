from app.orders.application.place import place_orders
from app.orders.application.cancel import cancel_orders
from app.orders.application.confirm import confirm_orders
from app.orders.application.list import list_orders
from app.orders.application.report import report_orders

ALL = [place_orders, cancel_orders, confirm_orders, list_orders, report_orders]
