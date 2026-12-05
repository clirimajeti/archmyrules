package com.shop.billing.infrastructure

class PaymentEvents {
    fun publish(event: String, id: String) = println("$event $id")
}
