import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { API_BASE, verifyStripeCheckoutSession, getOrderConfirmation } from "../api.js";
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
  const deliveryCharge = deliveryPending ? "Maksetaan toimitettaessa / Payable on delivery" : money(confirmation?.deliveryCharge);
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
<div class="total"><span>${deliveryPending ? "FOOD TOTAL (DELIVERY EXTRA)" : "YHTEENSÄ / TOTAL"}</span><span>${money(total)}</span></div>
<p>Kiitos tilauksestasi! / Thank you for your order!</p></body></html>`;
}

export default function OrderReceiptConfirmation() {
  const { ui, language } = useLanguage();
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get("order");
  const stripeSessionId = params.get("session_id");
  const [stripeVerification, setStripeVerification] = useState({ status: "idle", card_brand: null, card_last4: null });
  const [receiptDownloadMessage, setReceiptDownloadMessage] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [confirmationError, setConfirmationError] = useState("");
  const [loadingConfirmation, setLoadingConfirmation] = useState(true);
  let accessToken = new URLSearchParams(window.location.hash.slice(1)).get("confirmation");
  try {
    const saved = JSON.parse(sessionStorage.getItem("desiDawatOrderConfirmation") || "null");
    if (!accessToken && String(saved?.orderId) === orderId) accessToken = saved.confirmationToken;
    if (!accessToken) accessToken = sessionStorage.getItem("desiDawatCustomerToken");
  } catch { /* A private confirmation link does not require browser storage. */ }

  useEffect(() => {
    const controller = new AbortController();
    setLoadingConfirmation(true);
    setConfirmation(null);
    setConfirmationError("");
    getOrderConfirmation(orderId || "", accessToken, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setConfirmation(result);
      if (!stripeSessionId) setStripeVerification({ status: result.paymentStatus || "pending", card_brand: result.cardBrand, card_last4: result.cardLast4 });
    }).catch(error => {
      if (!controller.signal.aborted) setConfirmationError(error.message);
    }).finally(() => { if (!controller.signal.aborted) setLoadingConfirmation(false); });
    return () => controller.abort();
  }, [orderId, accessToken, stripeSessionId, stripeVerification.status === "paid"]);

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

  // Stripe success return: the cart is kept while the customer pays (so a cancelled payment keeps it),
  // and is emptied here once Stripe confirms the payment. Failed or unverified payments keep the cart for a retry.
  useEffect(() => {
    if (!stripeSessionId || !orderId) return;
    if (stripeVerification.status !== "paid" && confirmation?.paymentStatus !== "paid") return;
    try { sessionStorage.removeItem("desiDawatCart"); } catch { /* Storage is optional. */ }
  }, [stripeSessionId, orderId, stripeVerification.status, confirmation?.paymentStatus]);

  const items = Array.isArray(confirmation?.items) ? confirmation.items : [];
  const isStripePaid = (confirmation?.paymentMethod === "stripe" || Boolean(stripeSessionId))
    && (stripeVerification.status === "paid" || confirmation?.paymentStatus === "paid");
  const isAccepted = (Boolean(confirmation?.accepted) && (confirmation?.paymentMethod !== "stripe" || stripeVerification.status === "paid" || confirmation?.paymentStatus === "paid"))
    || confirmation?.orderStatus === "confirmed"
    || isStripePaid;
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
    && (stripeVerification.status === "paid" || confirmation?.paymentStatus === "paid")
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
  if (loadingConfirmation) return <p role="status">{ui(language === "fi" ? "Ladataan tilausvahvistusta..." : "Loading order confirmation...")}</p>;
  if (confirmationError) return <section className="notice" role="alert"><p>{ui(language === "fi" ? "Tilausta ei voitu avata. Kirjaudu sisään tai käytä tilauksesi yksityistä vahvistuslinkkiä. Linkki voi olla vanhentunut." : "Could not open this order. Sign in or use your private confirmation link. The link may have expired.")}</p><a href="/order-now/login">{ui(language === "fi" ? "Kirjaudu sisään" : "Sign in")}</a></section>;

  return (
    <main className="order-confirmation-page">
      <section className="order-confirmation-card">
        <p className="muted">{language === "fi" ? "Voit avata tämän sivun uudelleen yksityisellä linkillä 30 päivän ajan. Pidä linkki salassa, sillä se antaa pääsyn tilauksesi tietoihin." : "You can reopen this page using its private link for 30 days. Keep the link private: it grants access to your order details."}</p>
        <div className="confirmation-success" aria-hidden="true">🎉 😊 ❤️</div>
        <h1>{ui(isPending ? "Order request received — awaiting confirmation" : isUnverified ? "Order status unavailable" : confirmation?.deliveryChargePendingManualReview ? "Your order is accepted" : "Your order has been placed and accepted")}</h1>


        {isPending && (
          <p className="notice" role="status">
            {ui(confirmation?.confirmationReason || confirmation?.orderMessage || "The restaurant will review your preferred time and confirm your order and share a receipt if feasible. / Ravintola tarkistaa toivomasi ajan ja vahvistaa tilauksen sekä lähettää kuitin, jos se on mahdollista.")}
          </p>
        )}
        {isUnverified && (
          <p className="notice" role="status">{language === "fi" && ui("Vahvistusta ei voitu ladata. Ota yhteyttä ravintolaan ennen kuin oletat tilauksen olevan hyväksytty.")}<br /><em hidden={language !== "en"}>{ui("We could not load the order confirmation. Please contact the restaurant before assuming the order was accepted.")}</em></p>
        )}

        {isAccepted && orderId && <p className="confirmation-order-number">{ui("Tilausnumero / Order number:")}<strong>#{ui(orderNumber)}</strong></p>}
        {confirmation?.preferredTime && <p className="confirmation-order-number">{ui(confirmation.orderType === "delivery" ? "Toivottu toimitusaika / Preferred delivery time" : "Toivottu noutoaika / Preferred pickup time")}: <strong>{ui(confirmation.preferredTime)}</strong></p>}

        <p className="confirmation-update">
          {isAccepted && confirmation?.orderType === "delivery"
            ? <>{language === "fi" && ui("Vahvistettu toimitusaika voi vaihdella tilausjonon mukaan. Jos aika muuttuu, ilmoitamme siitä ennen ruoan valmistamista. Jos uusi aika ei sovi, voit peruuttaa tilauksesi ja saada täyden hyvityksen.")}<br /><em hidden={language !== "en"}>{ui("The confirmed delivery time may vary depending on the order queue. If it changes, we’ll let you know before preparing your order. If the new time doesn’t suit you, you may cancel your order for a full refund.")}</em></>
            : <>{language === "fi" && ui("Päivitämme sinulle tilauksesi tilanteesta pian ja voimme ottaa sinuun yhteyttä, jos tilauksen tiedot tarvitsevat vahvistusta.")}<br /><em hidden={language !== "en"}>{ui("We will update you about your order soon and may contact you if any order details need confirmation.")}</em></>}
        </p>
        <h3>{ui("Tilauksesi sisältää / Your order consists of:")}</h3>
        <section className="confirmation-items-section" aria-label={ui("Your order items")}>
        {items.length ? (
          <ol className="confirmation-items">
            {items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span>{ui(item.name)}{ui(item.displayCode ? ` (${item.displayCode})` : "")}{ui("×")}{ui(item.quantity)}</span>
                {Number.isFinite(Number(item.lineTotal)) && <strong>{ui(euro.format(Number(item.lineTotal)))}</strong>}
              </li>
            ))}
          </ol>
        ) : (
          <p>{language === "fi" && ui("Tilauksesi tietoja ei ole saatavilla tässä selainistunnossa.")}<br /><em hidden={language !== "en"}>{ui("Your order details are not available in this browser session.")}</em></p>
        )}

        </section>

        {hasSubtotal && (
          <div className="confirmation-receipt-summary">
            <p><span>{ui("Ruokien välisummaa / Food subtotal")}</span><strong>{ui(euro.format(Number(confirmation.subtotal)))}</strong></p>
            {Number(confirmation.discountAmount) > 0 && (
              <p><span>{ui("Alennus / Discount")}</span><strong>−{ui(euro.format(confirmation.discountAmount))}</strong></p>
            )}
            <p><span>{ui("Toimitusmaksu / Delivery charge")}</span><strong>{ui(confirmation.deliveryChargePendingManualReview ? "Maksetaan toimitettaessa / Payable on delivery" : euro.format(Number(confirmation.deliveryCharge || 0)))}</strong></p>
            <p className="confirmation-total"><span>{ui(confirmation.deliveryChargePendingManualReview ? "Ruoka yhteensä (toimitusmaksu lisätään) / Food total (delivery extra)" : "Yhteensä / Total")}</span><strong>{ui(euro.format(Number(total)))}</strong></p>
          </div>
        )}

        <div className="confirmation-message">
          <h3>{language === "fi" ? "Maksaminen" : "Payment"}</h3>
          {confirmation?.paymentMethod === "stripe" || stripeSessionId ? (
            <>
              {ui(stripeVerification.status === "paid" ? (
                <div className="confirmation-payment-copy">
                  <p hidden={language !== "fi"}>{ui("Verkkomaksu onnistui: ")}{ui(stripeVerification.card_brand || paymentMethodName)}{ui(stripeVerification.card_last4 ? ` ···· ${stripeVerification.card_last4}` : "")}.</p>
                  <p><em hidden={language !== "en"}>{ui("Payment successful via ")}{ui(stripeVerification.card_brand || paymentMethodName)}{ui(stripeVerification.card_last4 ? ` ···· ${stripeVerification.card_last4}` : "")}.</em></p>
                </div>
              ) : stripeVerification.status === "checking" ? (
                <p role="status">{ui("Checking your Stripe payment status…")}</p>
              ) : stripeVerification.status === "unverified" ? (
                <p role="status">{ui("We couldn’t verify the Stripe payment yet. Check again in a moment before retrying payment.")}</p>
              ) : (
                <p role="status">{ui(confirmation?.stripePaymentMethod === "sepa_bank_transfer"
                  ? "Your bank transfer is being processed. Your order will be marked paid after Stripe confirms the funds have arrived."
                  : `Stripe has not confirmed your ${paymentMethodName} payment yet. Your order status will update when payment is completed.`)}</p>
              ))}
            </>
          ) : (
            <>
              <p>{language === "fi" && ui("Jaamme kuitin ja maksutiedot, kun ruoka on toimitettu.")}<br />{language === "fi" && ui("Voit maksaa MobilePaylla, tilisiirrolla tai käteisellä — miten sinulle parhaiten sopii.")}</p>
              <p><em hidden={language !== "en"}>{ui("We’ll share your receipt and payment details after your food is delivered.")}<br />{ui("You can pay by MobilePay, bank transfer, or cash — whichever suits you.")}</em></p>
            </>
          )}
        </div>

        <div className="confirmation-actions">
          {canDownloadReceipt && (
            <button type="button" className="confirmation-receipt-download" onClick={downloadReceipt}>{ui("Download receipt / Lataa kuitti")}</button>
          )}
          <button type="button" className="add-to-cart-btn" onClick={() => {
            try { sessionStorage.removeItem("desiDawatOrderConfirmation"); } catch { /* Storage is optional. */ }
            window.location.href = "/";
          }}>{ui("Return to Menu / Palaa ruokalistaan")}</button>
        </div>
        <p className="confirmation-thanks">{ui("Kiitos tilauksestasi! / Thank you for choosing Desi Dawat! ❤️")}</p>
        {receiptDownloadMessage && <p className="confirmation-receipt-download-message" role="status">{ui(receiptDownloadMessage)}</p>}
        <p className="confirmation-whatsapp-contact">{language === "fi" && ui("Kysyttävää? Lähetä meille viesti WhatsAppissa.")}<br />
          <em hidden={language !== "en"}>{ui("Have a question? Message us on WhatsApp.")}</em>
          <br />
          <a className="confirmation-whatsapp-link" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">{ui("WhatsApp: +358 44 980 3211")}</a>
        </p>
      </section>
    </main>
  );
}
