from app.orders.application.list import list_orders
from app.orders.web.controller import HANDLERS

ROUTES = {
    "GET /orders": lambda: list_orders("all"),
    "POST /orders": HANDLERS["place"],
}
