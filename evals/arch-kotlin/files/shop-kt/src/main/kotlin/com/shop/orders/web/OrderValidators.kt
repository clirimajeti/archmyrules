package com.shop.orders.web

import com.shop.orders.application.PlaceOrder
import com.shop.orders.application.CancelOrder

class OrderValidators {
    fun validate(id: String): Boolean = id.isNotEmpty() && PlaceOrder::class != CancelOrder::class
}
