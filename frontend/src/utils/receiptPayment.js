// Receipt payment request: list all three choices on a separate, clearly divided second page (Finnish first, English second).
export function buildReceiptPaymentDetails(order, formatMoney) {
  if (order.payment_method === "stripe") {
    if (order.payment_status === "paid") {
      const brand = order.stripe_card_brand
        ? `${order.stripe_card_brand.charAt(0).toUpperCase()}${order.stripe_card_brand.slice(1)}`
        : "card";
      const card = order.stripe_card_last4 ? ` ···· ${order.stripe_card_last4}` : "";
      return `<p class="receipt-paid-summary"><strong>Maksu suoritettu / Payment successful:</strong> ${brand}${card}</p>`;
    }
    const status = order.payment_status === "expired" ? "Maksuistunto vanhentunut / Online checkout expired"
      : order.payment_status === "failed" ? "Verkkomaksu epäonnistui / Online payment failed"
        : "Odottaa verkkomaksua / Awaiting online payment";
    return `<p class="receipt-paid-summary"><strong>Maksu / Payment:</strong> ${status}</p>`;
  }
  const amount = `€${formatMoney(order.total_amount)}`;
  const receiptNumber = order.receipt_number || order.order_id || "—";
  return `<div class="receipt-payment-page"><header class="payment-page-brand"><p class="payment-page-subtitle">Maksutavat / Payment Options</p><p class="payment-page-meta">Kuitti / Receipt #${receiptNumber} · Maksettava / Amount due: ${amount}</p></header><div class="payment-amount-banner"><span>MAKSETTAVA / AMOUNT DUE</span><strong>${amount}</strong></div><section class="receipt-payment-details"><div class="payment-method-option payment-method-mobilepay"><h2>1. Maksa MobilePaylla / MobilePay</h2><div class="receipt-mobile-payment"><img src="/images/Mobile_Pay_QR.jpeg" alt="MobilePay QR-koodi / MobilePay QR code" width="737" height="905"><div class="payment-info-box"><div><span class="payment-info-label">MobilePay-numero / MobilePay number (Ruchi Srivastava)</span><strong class="payment-info-value">+358 44 9803211</strong></div><button type="button" class="copy-btn" data-copy="+358449803211">Kopioi / Copy</button></div><p>Skannaa QR-koodi tai kopioi numero maksaaksesi MobilePaylla.</p><p class="payment-en">Please scan the QR code or copy the number to pay via MobilePay.</p></div></div><div class="payment-method-option"><h2>2. Tilisiirto / Bank Transfer (OP Bank)</h2><p><strong>Tilinomistaja / Account holder:</strong> Ruchi Srivastava · OP Bank, Finland</p><div class="payment-info-box"><div><span class="payment-info-label">IBAN · BIC/SWIFT: OKOYFIHH</span><strong class="payment-info-value">FI61 5744 5020 0942 71</strong></div><button type="button" class="copy-btn" data-copy="FI6157445020094271">Kopioi / Copy</button></div><p>Kopioi yllä oleva tilinumero tilisiirtoa varten (${amount}).</p><p class="payment-en">Please copy the above bank account number for bank transfer (${amount}).</p></div><div class="payment-method-option payment-method-cash"><h2>3. Käteinen / Cash</h2><p>Maksa ${amount} käteisellä noudon tai toimituksen yhteydessä.</p><p class="payment-en">Please pay ${amount} in cash on pickup or delivery.</p></div></section></div>`;
}
