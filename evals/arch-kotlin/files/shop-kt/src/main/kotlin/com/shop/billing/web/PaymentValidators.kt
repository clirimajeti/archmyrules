package com.shop.billing.web

import com.shop.billing.application.ChargePayment
import com.shop.billing.application.RefundPayment

class PaymentValidators {
    fun validate(id: String): Boolean = id.isNotEmpty() && ChargePayment::class != RefundPayment::class
}
