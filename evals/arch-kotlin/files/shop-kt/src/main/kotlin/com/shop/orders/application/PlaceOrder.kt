package com.shop.orders.application

import com.shop.orders.infrastructure.OrderEvents
import com.shop.orders.infrastructure.OrderMapper
import com.shop.orders.infrastructure.OrderRepository
import com.shop.billing.application.ChargePayment

class PlaceOrder(
    private val repository: OrderRepository = OrderRepository(),
    private val mapper: OrderMapper = OrderMapper(),
    private val events: OrderEvents = OrderEvents(),
) {
    fun run(id: String): Map<String, Any?> {
        repository.save(id)
        events.publish("place", id)
        ChargePayment().run(id)
        return mapOf("row" to mapper.toRow(id), "found" to repository.find(id))
    }
}
