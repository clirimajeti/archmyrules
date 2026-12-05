package com.shop.orders.application

import com.shop.orders.web.OrderDto
import com.shop.orders.infrastructure.OrderEvents
import com.shop.orders.infrastructure.OrderMapper
import com.shop.orders.infrastructure.OrderRepository

class CancelOrder(
    private val repository: OrderRepository = OrderRepository(),
    private val mapper: OrderMapper = OrderMapper(),
    private val events: OrderEvents = OrderEvents(),
) {
    fun run(id: String): Map<String, Any?> {
        val dto = OrderDto(id, "cancel")
        events.publish(dto.action, dto.id)
        repository.save(id)
        events.publish("cancel", id)
        return mapOf("row" to mapper.toRow(id), "found" to repository.find(id))
    }
}
