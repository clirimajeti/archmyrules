package com.shop.orders.web

import com.shop.orders.application.PlaceOrder
import com.shop.orders.application.CancelOrder
import com.shop.orders.application.ConfirmOrder
import com.shop.orders.application.ListOrders
import com.shop.orders.application.ReportOrders

class OrderController {
    fun place(id: String) = PlaceOrder().run(id)
    fun cancel(id: String) = CancelOrder().run(id)
    fun confirm(id: String) = ConfirmOrder().run(id)
    fun list(id: String) = ListOrders().run(id)
    fun report(id: String) = ReportOrders().run(id)
}
