package com.shop.billing.application

import com.shop.billing.infrastructure.PaymentEvents
import com.shop.billing.infrastructure.PaymentMapper
import com.shop.billing.infrastructure.PaymentRepository

class InvoicePayment(
    private val repository: PaymentRepository = PaymentRepository(),
    private val mapper: PaymentMapper = PaymentMapper(),
    private val events: PaymentEvents = PaymentEvents(),
) {
    fun run(id: String): Map<String, Any?> {
        repository.save(id)
        events.publish("invoice", id)
        return mapOf("row" to mapper.toRow(id), "found" to repository.find(id))
    }
}
