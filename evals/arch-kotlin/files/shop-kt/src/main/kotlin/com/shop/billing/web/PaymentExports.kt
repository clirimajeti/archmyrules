package com.shop.billing.web

import com.shop.billing.application.ChargePayment
import com.shop.billing.application.RefundPayment
import com.shop.billing.application.InvoicePayment
import com.shop.billing.application.ListPayments
import com.shop.billing.application.ReportPayments

val billingAll = listOf(ChargePayment(), RefundPayment(), InvoicePayment(), ListPayments(), ReportPayments())
