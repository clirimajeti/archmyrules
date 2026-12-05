package com.shop.billing.web

import com.shop.billing.application.ChargePayment
import com.shop.billing.application.RefundPayment
import com.shop.billing.application.InvoicePayment
import com.shop.billing.application.ListPayments
import com.shop.billing.application.ReportPayments

class PaymentController {
    fun charge(id: String) = ChargePayment().run(id)
    fun refund(id: String) = RefundPayment().run(id)
    fun invoice(id: String) = InvoicePayment().run(id)
    fun list(id: String) = ListPayments().run(id)
    fun report(id: String) = ReportPayments().run(id)
}
