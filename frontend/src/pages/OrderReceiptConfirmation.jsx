import React, { useEffect, useState } from "react";
import { API_BASE, verifyStripeCheckoutSession } from "../api.js";
import { renderLetterheadHtml, letterheadStyles } from "../letterhead.js";

const euro = new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" });

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function receiptDocument(confirmation, orderNumber, items) {
  const date = confirmation?.createdAt ? new Date(confirmation.createdAt) : new Date();
  const dateText = Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("fi-FI");
  const money = (value) => Number.isFinite(Number(value)) ? euro.format(Number(value)) : "—";
  const deliveryPending = Boolean(confirmation?.deliveryChargePendingManualReview);
  const deliveryCharge = deliveryPending ? "Vahvistetaan / To be confirmed" : money(confirmation?.deliveryCharge);
  const orderType = confirmation?.orderType === "delivery"
    ? "Kotiinkuljetus / Home delivery"
    : "Nouto / Takeaway";
  const lines = items.map((item) => `
    <tr>
      <td>${escapeHtml(item.name)}${item.displayCode ? ` (${escapeHtml(item.displayCode)})` : ""}</td>
      <td>${escapeHtml(item.quantity)}</td>
      <td>${money(item.unitPrice)}</td>
      <td>${money(item.lineTotal)}</td>
    </tr>`).join("");
  const addressRow = confirmation?.deliveryAddress
    ? `<p><strong>Toimitusosoite / Delivery address:</strong><br>${escapeHtml(confirmation.deliveryAddress)}</p>`
    : "";
  const preferredTimeRow = confirmation?.preferredTime
    ? `<p><strong>Toivottu ${confirmation?.orderType === "delivery" ? "toimitusaika" : "noutoaika"} / Preferred ${confirmation?.orderType === "delivery" ? "delivery" : "pickup"} time:</strong> ${escapeHtml(confirmation.preferredTime)}</p>`
    : "";
  const notesRow = confirmation?.customerNotes
    ? `<p><strong>Lisätiedot / Instructions:</strong><br>${escapeHtml(confirmation.customerNotes)}</p>`
    : "";
  const total = confirmation?.totalAmount ?? confirmation?.subtotal;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Desi Dawat receipt ${escapeHtml(orderNumber)}</title>
<style>
*{box-sizing:border-box}body{max-width:780px;margin:32px auto;padding:32px;color:#34251f;background:#fff;font:16px/1.6 Arial,sans-serif;border:1px solid #decda9;border-top:6px solid #781e2a;border-radius:12px}h1{margin:0;color:#781e2a;font:700 30px Georgia,serif}.receipt-title{padding:12px 16px;background:#fbf3e5;color:#781e2a;border-radius:8px;font-weight:700}.details p{margin:12px 0}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{padding:11px 9px;border-bottom:1px solid #e9dfd1;text-align:left}th{background:#781e2a;color:#fff}td:nth-child(n+2),th:nth-child(n+2){text-align:right}.total{display:flex;justify-content:space-between;padding:15px 18px;background:#fff2d2;border-left:5px solid #c58b28;color:#781e2a;font-size:21px;font-weight:700}.pending{padding:14px;background:#fff5df;border-left:4px solid #c58b28}${letterheadStyles()}@media print{body{margin:0 auto;border-radius:0}}</style></head>
<body>${renderLetterheadHtml()}<div class="receipt-title">TILAUSKUITTI / ORDER RECEIPT · #${escapeHtml(orderNumber)}</div>
<section class="details"><p><strong>Päivämäärä / Date:</strong> ${escapeHtml(dateText)}</p><p><strong>Asiakas / Customer:</strong> ${escapeHtml(confirmation?.customerName || "—")}</p><p><strong>Puhelin / Phone:</strong> ${escapeHtml(confirmation?.customerPhone || "—")}</p><p><strong>Tilaustapa / Order type:</strong> ${orderType}</p>${addressRow}${preferredTimeRow}${notesRow}</section>
<h2>Tuotteet / Items</h2><table><thead><tr><th>Tuote / Item</th><th>Määrä / Qty</th><th>Hinta / Price</th><th>Yhteensä / Total</th></tr></thead><tbody>${lines}</tbody></table>
<p>Ruokien välisummaa / Food subtotal: <strong>${money(confirmation?.subtotal)}</strong></p>
${Number(confirmation?.discountAmount) > 0 ? `<p>Alennus / Discount: <strong>−${money(confirmation.discountAmount)}</strong></p>` : ""}
<p>Toimitusmaksu / Delivery charge: <strong>${deliveryCharge}</strong></p>
<div class="total"><span>YHTEENSÄ / TOTAL</span><span>${money(total)}</span></div>
<p>Kiitos tilauksestasi! / Thank you for your order!</p></body></html>`;
}

export default function OrderReceiptConfirmation() {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get("order");
  const stripeSessionId = params.get("session_id");
  const [stripeVerification, setStripeVerification] = useState({ status: "idle", card_brand: null, card_last4: null });
  const [receiptDownloadMessage, setReceiptDownloadMessage] = useState("");
  let confirmation = null;

  try {
    const saved = sessionStorage.getItem("desiDawatOrderConfirmation");
    confirmation = saved ? JSON.parse(saved) : null;
  } catch {
    confirmation = null;
  }

  const stripeCheckoutReturned = params.has("session_id") && confirmation?.paymentMethod === "stripe";
  if (stripeCheckoutReturned) sessionStorage.removeItem("desiDawatCart");

  useEffect(() => {
    if (!stripeSessionId || !orderId) return undefined;
    let active = true;
    setStripeVerification({ status: "checking", card_brand: null, card_last4: null });
    verifyStripeCheckoutSession(stripeSessionId, orderId)
      .then((result) => {
        if (active) setStripeVerification({
          status: result.payment_status || "pending",
          card_brand: result.card_brand,
          card_last4: result.card_last4,
        });
      })
      .catch(() => {
        if (active) setStripeVerification({ status: "unverified", card_brand: null, card_last4: null });
      });
    return () => { active = false; };
  }, [stripeSessionId, orderId]);

  const items = Array.isArray(confirmation?.items) ? confirmation.items : [];
  const isAccepted = (Boolean(confirmation?.accepted) && (confirmation?.paymentMethod !== "stripe" || stripeVerification.status === "paid"))
    || confirmation?.orderStatus === "confirmed";
  const isPending = confirmation?.orderStatus === "pending" && !isAccepted;
  const isUnverified = !isAccepted && !isPending;
  const orderNumber = isAccepted ? String(confirmation?.receiptNumber || "—") : "—";
  const hasSubtotal = Number.isFinite(Number(confirmation?.subtotal));
  const total = confirmation?.totalAmount ?? confirmation?.subtotal;
  const paymentMethodName = ({
    card: "card",
    mobilepay: "MobilePay",
    klarna: "Klarna",
    sepa_bank_transfer: "SEPA bank transfer",
  })[confirmation?.stripePaymentMethod] || "online payment";
  const canDownloadReceipt = confirmation?.paymentMethod === "stripe"
    && stripeVerification.status === "paid"
    && Boolean(confirmation?.receiptToken && orderId);

  async function downloadReceipt() {
    if (!canDownloadReceipt) return;
    setReceiptDownloadMessage("Preparing your one-page receipt PDF.");
    try {
      const receiptUrl = `${API_BASE}/orders/${encodeURIComponent(orderId)}/receipt?token=${encodeURIComponent(confirmation.receiptToken)}`;
      const response = await fetch(receiptUrl);
      if (!response.ok) {
        const message = await response.text().catch(() => "Could not download the receipt.");
        throw new Error(message || "Could not download the receipt.");
      }
      const fileUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = fileUrl;
      link.download = `desi-dawat-receipt-${orderNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60_000);
      setReceiptDownloadMessage("Receipt downloaded.");
    } catch (error) {
      setReceiptDownloadMessage(error.message || "Could not download the receipt. Please contact Desi Dawat.");
    }
  }
  return (
    <main className="order-confirmation-page">
      <section className="order-confirmation-card">
        <div className="confirmation-success" aria-hidden="true">🎉 😊 ❤️</div>
        <h1>{isPending ? "Order request received — awaiting confirmation" : isUnverified ? "Order status unavailable" : confirmation?.deliveryChargePendingManualReview ? "Your order is accepted" : "Your order has been placed and accepted"}</h1>
        <h2>{isPending ? "Tilauspyyntö vastaanotettu — odottaa vahvistusta" : isUnverified ? "Tilauksen tila ei ole saatavilla" : confirmation?.deliveryChargePendingManualReview ? "Tilauksesi on hyväksytty" : "Tilauksesi on tehty ja hyväksytty"}</h2>

        {isPending && (
          <p className="notice" role="status">
            {confirmation?.confirmationReason || confirmation?.orderMessage || "The restaurant will review your preferred time and confirm your order and share a receipt if feasible. / Ravintola tarkistaa toivomasi ajan ja vahvistaa tilauksen sekä lähettää kuitin, jos se on mahdollista."}
          </p>
        )}
        {isUnverified && (
          <p className="notice" role="status">Vahvistusta ei voitu ladata. Ota yhteyttä ravintolaan ennen kuin oletat tilauksen olevan hyväksytty.<br /><em>We could not load the order confirmation. Please contact the restaurant before assuming the order was accepted.</em></p>
        )}

        {isAccepted && orderId && <p className="confirmation-order-number">Tilausnumero / Order number: <strong>#{orderNumber}</strong></p>}
        {confirmation?.preferredTime && <p className="confirmation-order-number">{confirmation.orderType === "delivery" ? "Toivottu toimitusaika / Preferred delivery time" : "Toivottu noutoaika / Preferred pickup time"}: <strong>{confirmation.preferredTime}</strong></p>}

        <p className="confirmation-update">
          {isAccepted && confirmation?.orderType === "delivery"
            ? <>Vahvistettu toimitusaika voi vaihdella tilausjonon mukaan. Jos aika muuttuu, ilmoitamme siitä ennen ruoan valmistamista. Jos uusi aika ei sovi, voit peruuttaa tilauksesi ja saada täyden hyvityksen.<br /><em>The confirmed delivery time may vary depending on the order queue. If it changes, we’ll let you know before preparing your order. If the new time doesn’t suit you, you may cancel your order for a full refund.</em></>
            : <>Päivitämme sinulle tilauksesi tilanteesta pian ja voimme ottaa sinuun yhteyttä, jos tilauksen tiedot tarvitsevat vahvistusta.<br /><em>We will update you about your order soon and may contact you if any order details need confirmation.</em></>}
        </p>
        <h3>Tilauksesi sisältää / Your order consists of:</h3>
        <section className="confirmation-items-section" aria-label="Your order items">
        {items.length ? (
          <ol className="confirmation-items">
            {items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span>{item.name}{item.displayCode ? ` (${item.displayCode})` : ""} × {item.quantity}</span>
                {Number.isFinite(Number(item.lineTotal)) && <strong>{euro.format(Number(item.lineTotal))}</strong>}
              </li>
            ))}
          </ol>
        ) : (
          <p>Tilauksesi tietoja ei ole saatavilla tässä selainistunnossa.<br /><em>Your order details are not available in this browser session.</em></p>
        )}

        </section>

        {hasSubtotal && (
          <div className="confirmation-receipt-summary">
            <p><span>Ruokien välisummaa / Food subtotal</span><strong>{euro.format(Number(confirmation.subtotal))}</strong></p>
            {Number(confirmation.discountAmount) > 0 && (
              <p><span>Alennus / Discount</span><strong>−{euro.format(confirmation.discountAmount)}</strong></p>
            )}
            <p><span>Toimitusmaksu / Delivery charge</span><strong>{confirmation.deliveryChargePendingManualReview ? "Soveltuvan mukaan / As applicable" : euro.format(Number(confirmation.deliveryCharge || 0))}</strong></p>
            <p className="confirmation-total"><span>Yhteensä / Total</span><strong>{euro.format(Number(total))}</strong></p>
          </div>
        )}

        <div className="confirmation-message">
          <h3>Maksaminen / Payment</h3>
          {confirmation?.paymentMethod === "stripe" || stripeSessionId ? (
            <>
              {stripeVerification.status === "paid" ? (
                <div className="confirmation-payment-copy">
                  <p>Verkkomaksu onnistui: {stripeVerification.card_brand || paymentMethodName}{stripeVerification.card_last4 ? ` ···· ${stripeVerification.card_last4}` : ""}.</p>
                  <p><em>Payment successful via {stripeVerification.card_brand || paymentMethodName}{stripeVerification.card_last4 ? ` ···· ${stripeVerification.card_last4}` : ""}.</em></p>
                </div>
              ) : stripeVerification.status === "checking" ? (
                <p role="status">Checking your Stripe payment status…</p>
              ) : stripeVerification.status === "unverified" ? (
                <p role="status">We couldn’t verify the Stripe payment yet. Check again in a moment before retrying payment.</p>
              ) : (
                <p role="status">{confirmation?.stripePaymentMethod === "sepa_bank_transfer"
                  ? "Your bank transfer is being processed. Your order will be marked paid after Stripe confirms the funds have arrived."
                  : `Stripe has not confirmed your ${paymentMethodName} payment yet. Your order status will update when payment is completed.`}</p>
              )}
            </>
          ) : (
            <>
              <p>Jaamme kuitin ja maksutiedot, kun ruoka on toimitettu.<br />Voit maksaa MobilePaylla, tilisiirrolla tai käteisellä — miten sinulle parhaiten sopii.</p>
              <p><em>We’ll share your receipt and payment details after your food is delivered.<br />You can pay by MobilePay, bank transfer, or cash — whichever suits you.</em></p>
            </>
          )}
        </div>

        <div className="confirmation-actions">
          {canDownloadReceipt && (
            <button type="button" className="confirmation-receipt-download" onClick={downloadReceipt}>
              Download receipt / Lataa kuitti
            </button>
          )}
          <button type="button" className="add-to-cart-btn" onClick={() => {
            sessionStorage.removeItem("desiDawatOrderConfirmation");
            window.location.href = "/";
          }}>
            Return to Menu / Palaa ruokalistaan
          </button>
        </div>
        <p className="confirmation-thanks">Kiitos tilauksestasi! / Thank you for choosing Desi Dawat! ❤️</p>
        {receiptDownloadMessage && <p className="confirmation-receipt-download-message" role="status">{receiptDownloadMessage}</p>}
        <p className="confirmation-whatsapp-contact">
          Kysyttävää? Lähetä meille viesti WhatsAppissa.
          <br />
          <em>Have a question? Message us on WhatsApp.</em>
          <br />
          <a className="confirmation-whatsapp-link" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">WhatsApp: +358 44 980 3211</a>
        </p>
      </section>
    </main>
  );
}
