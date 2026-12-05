from app.billing.application.charge import charge_billing
from app.billing.application.refund import refund_billing


def validate(entity_id: str) -> bool:
    return bool(entity_id) and charge_billing is not refund_billing
