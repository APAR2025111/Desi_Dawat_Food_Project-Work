import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { getCustomerOrders, getCustomerOrderReceiptPdf } from "../api.js";
import { useCustomerAccount } from "../CustomerAccount.jsx";

const euro = new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" });

export default function MyOrdersPage() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const orderDate = new Intl.DateTimeFormat(language === "fi" ? "fi-FI" : "en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Helsinki",
});

  const { token, signOut } = useCustomerAccount();
  const [result, setResult] = useState(null);
  const [receiptAction, setReceiptAction] = useState(null);
  const [receiptMessages, setReceiptMessages] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    getCustomerOrders(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ token, ...data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401 || error.status === 403) {
          signOut();
        } else {
          setResult({ token, error: "Could not load your orders. Please try again." });
        }
      });
    return () => controller.abort();
  }, [token, signOut]);

  const current = result?.token === token ? result : null;
  const orders = current?.orders;

  async function handleReceipt(order) {
    const orderId = Number(order.order_id);
    setReceiptAction({ orderId });
    setReceiptMessages((messages) => ({ ...messages, [orderId]: "Preparing your one-page bilingual receipt…" }));
    try {
      const pdf = await getCustomerOrderReceiptPdf(token, orderId);
      const url = URL.createObjectURL(pdf);
      const receiptNumber = order.receipt_number || order.order_id;
      const link = document.createElement("a");
      link.href = url;
      link.download = `desi-dawat-receipt-${receiptNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setReceiptMessages((messages) => ({ ...messages, [orderId]: "Receipt downloaded." }));
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setReceiptMessages((messages) => ({ ...messages, [orderId]: error.message || "Could not load this receipt." }));
    } finally {
      setReceiptAction(null);
    }
  }

  return (
    <section aria-labelledby="my-orders-title">
      <h1 id="my-orders-title">{ui(t("Omat tilaukset", "My Orders"))}</h1>
      {!current && <p role="status">{ui("Loading your orders…")}</p>}
      {current?.error && <p role="alert">{ui(t("Tilauksiasi ei voitu ladata. Yritä uudelleen.", current.error))}</p>}
      {orders?.length === 0 && <p>{ui(t("Et ole vielä tehnyt tilausta kirjautuneena.", "You haven’t placed an order while signed in yet."))}</p>}
      {orders?.length > 0 && (
        <ul className="customer-order-list">
          {orders.map((order) => (
            <li key={order.order_id}>
              <div className="customer-order-heading">
                <h2>{ui(t("Kuitti", "Receipt"))} #{ui(order.receipt_number || order.order_id)}</h2>
                <span className={`customer-order-status status-${String(order.order_status || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                  {ui(order.order_status)}
                </span>
              </div>
              <dl className="customer-order-details">
                <div>
                  <dt>{ui(t("Tilattu", "Ordered"))}</dt>
                  <dd><time dateTime={order.created_at}>{ui(orderDate.format(new Date(order.created_at)))}</time></dd>
                </div>
                <div>
                  <dt>{ui(t("Tilaustapa", "Order type"))}</dt>
                  <dd>{ui(order.order_type === "delivery" ? t("Kotiinkuljetus", "Delivery") : t("Nouto", "Takeaway"))}</dd>
                </div>
                {(order.preferred_date || order.preferred_time) && (
                  <div>
                    <dt>{ui(t("Toivottu ajankohta", "Requested for"))}</dt>
                    <dd>{ui(order.preferred_date || "-")}{ui(order.preferred_time ? ` ${t("klo", "at")} ${String(order.preferred_time).slice(0, 5)}` : "")}</dd>
                  </div>
                )}
                <div className="customer-order-total">
                  <dt>{ui(t("Yhteensä", "Total"))}</dt>
                  <dd>{ui(euro.format(Number(order.total_amount)))}</dd>
                </div>
              </dl>
              <div className="order-receipt-actions">
                <a className="button button-outline" href={`/order-confirmation?order=${order.order_id}`}>{t("Näytä tilaus", "View order")}</a>
                <button className="button button-secondary" type="button" disabled={receiptAction?.orderId === Number(order.order_id)} onClick={() => handleReceipt(order)}>
                  {ui(receiptAction?.orderId === Number(order.order_id) ? "Preparing PDF…" : "Download one-page receipt PDF")}
                </button>
              </div>
              {receiptMessages[order.order_id] && <p className="order-receipt-message" aria-live="polite">{ui(t(({"Preparing your one-page bilingual receipt.": "Valmistellaan yksisivuista kaksikielistä kuittiasi…", "Receipt downloaded.": "Kuitti ladattu.", "Could not load this receipt.": "Kuittia ei voitu ladata."})[receiptMessages[order.order_id]] || "Kuittia ei voitu ladata. Yritä uudelleen.", receiptMessages[order.order_id]))}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
