package com.shop.orders.web

import com.shop.orders.application.ListOrders

class OrderRoutes(private val controller: OrderController = OrderController()) {
    fun all() = ListOrders().run("all")
    fun create(id: String) = controller.place(id)
}
