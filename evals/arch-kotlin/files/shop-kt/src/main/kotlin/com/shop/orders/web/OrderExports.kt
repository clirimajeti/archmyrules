package com.shop.orders.web

import com.shop.orders.application.PlaceOrder
import com.shop.orders.application.CancelOrder
import com.shop.orders.application.ConfirmOrder
import com.shop.orders.application.ListOrders
import com.shop.orders.application.ReportOrders

val ordersAll = listOf(PlaceOrder(), CancelOrder(), ConfirmOrder(), ListOrders(), ReportOrders())
