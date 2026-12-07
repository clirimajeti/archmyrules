from dataclasses import dataclass


@dataclass
class PaymentDto:
    id: str
    action: str
