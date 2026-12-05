package com.shop.billing.infrastructure

class PaymentMapper {
    fun toRow(id: String): Map<String, String> = mapOf("id" to id)
}
