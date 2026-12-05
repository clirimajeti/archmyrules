package com.shop.orders.infrastructure

class OrderEvents {
    fun publish(event: String, id: String) = println("$event $id")
}
