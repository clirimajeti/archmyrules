package com.shop.orders.infrastructure

class OrderMapper {
    fun toRow(id: String): Map<String, String> = mapOf("id" to id)
}
