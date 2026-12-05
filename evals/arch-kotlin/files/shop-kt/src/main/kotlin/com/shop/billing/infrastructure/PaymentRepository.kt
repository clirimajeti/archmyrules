package com.shop.billing.infrastructure

class PaymentRepository(private val mapper: PaymentMapper = PaymentMapper()) {
    fun save(id: String) {
        PaymentDb.rows[id] = mapper.toRow(id)
    }

    fun find(id: String): Any? = PaymentDb.rows[id]
}
