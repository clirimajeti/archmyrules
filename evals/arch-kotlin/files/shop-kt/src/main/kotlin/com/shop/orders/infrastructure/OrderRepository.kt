package com.shop.orders.infrastructure

class OrderRepository(private val mapper: OrderMapper = OrderMapper()) {
    fun save(id: String) {
        OrderDb.rows[id] = mapper.toRow(id)
    }

    fun find(id: String): Any? = OrderDb.rows[id]
}
