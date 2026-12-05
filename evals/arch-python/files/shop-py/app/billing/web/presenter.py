import json

from app.billing.application.list import list_billing
from app.billing.application.report import report_billing
from app.billing.application.charge import charge_billing


def present(entity_id: str) -> str:
    return json.dumps({"list": list_billing(entity_id), "report": report_billing(entity_id), "first": charge_billing(entity_id)})
