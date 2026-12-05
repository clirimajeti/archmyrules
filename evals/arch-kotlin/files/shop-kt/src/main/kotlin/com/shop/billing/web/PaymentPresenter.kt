package com.shop.billing.web

import com.shop.billing.application.ListPayments
import com.shop.billing.application.ReportPayments

class PaymentPresenter {
    fun present(id: String): String = "list=${ListPayments().run(id)} report=${ReportPayments().run(id)}"
}
