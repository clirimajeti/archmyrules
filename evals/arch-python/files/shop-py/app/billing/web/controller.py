from app.billing.application.charge import charge_billing
from app.billing.application.refund import refund_billing
from app.billing.application.invoice import invoice_billing
from app.billing.application.list import list_billing
from app.billing.application.report import report_billing

HANDLERS = {
    "charge": charge_billing,
    "refund": refund_billing,
    "invoice": invoice_billing,
    "list": list_billing,
    "report": report_billing,
}
