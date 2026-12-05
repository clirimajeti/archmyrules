from app.billing.application.list import list_billing
from app.billing.web.controller import HANDLERS

ROUTES = {
    "GET /billing": lambda: list_billing("all"),
    "POST /billing": HANDLERS["charge"],
}
