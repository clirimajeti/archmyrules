package com.shop.orders.web

import com.shop.orders.application.ListOrders
import com.shop.orders.application.ReportOrders

class OrderPresenter {
    fun present(id: String): String = "list=${ListOrders().run(id)} report=${ReportOrders().run(id)}"
}
