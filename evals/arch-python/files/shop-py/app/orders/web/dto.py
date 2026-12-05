from dataclasses import dataclass


@dataclass
class OrderDto:
    id: str
    action: str
