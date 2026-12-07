package com.shop.orders.web

import com.shop.orders.infrastructure.OrderRepository

class OrderLookup(private val repository: OrderRepository = OrderRepository()) {
    fun find(id: String) = repository.find(id)
}
