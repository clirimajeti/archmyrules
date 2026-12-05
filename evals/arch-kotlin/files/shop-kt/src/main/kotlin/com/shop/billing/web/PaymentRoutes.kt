package com.shop.billing.web

import com.shop.billing.application.ListPayments

class PaymentRoutes(private val controller: PaymentController = PaymentController()) {
    fun all() = ListPayments().run("all")
    fun create(id: String) = controller.charge(id)
}
