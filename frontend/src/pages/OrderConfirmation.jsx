
import React from "react";

export default function OrderConfirmation() {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get("order");

  let confirmation = null;

  try {
    const saved = sessionStorage.getItem("desiDawatOrderConfirmation");
    confirmation = saved ? JSON.parse(saved) : null;
  } catch {
    confirmation = null;
  }

  const items = confirmation?.items || [];

  return (
    <main className="order-confirmation-page">
      <section className="order-confirmation-card">
        <img
          src="/images/LOGO.jpeg"
          alt="Desi Dawat logo"
          className="confirmation-logo"
        />

        <div className="confirmation-success">🎉 😊 ❤️</div>
        {/* Delivery review: make a manually quoted delivery charge clear to the customer. */}
        <h1>Your order has been placed</h1>
        <h2>Tilauksesi on vastaanotettu</h2>

        {confirmation?.deliveryChargePendingManualReview && (
          <p className="notice">Please pay your applicable delivery fees at the time of pickup/delivery.<br /><em>Maksa mahdollinen toimitusmaksu noudon tai toimituksen yhteydessä.</em></p>
        )}
        {orderId && (
          <p className="confirmation-order-number">
            Order number: {orderId}
          </p>
        )}
        {confirmation?.preferredDate && (
          <p className="confirmation-schedule">
            Requested {confirmation.orderType === "delivery" ? "delivery" : "pickup"}: {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Helsinki" }).format(new Date(`${confirmation.preferredDate}T12:00:00Z`))} at {confirmation.preferredTime}
          </p>
        )}

        {/* Confirmation update: reassure customers that we will share order progress. */}
        <p className="confirmation-update">
          Ravintola vahvistaa tilauksesi pian.
          <br />
          <em>The restaurant will confirm your order shortly.</em>
        </p>

        <h3>Your order consists of:</h3>
        <p><em>Tilauksesi sisältää:</em></p>

        {items.length > 0 ? (
          <ol className="confirmation-items">
            {items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                {item.name} — Quantity: {item.quantity}
              </li>
            ))}
          </ol>
        ) : (
          <p>
            Your order details are not available in this browser session.
            <br />
            <em>
              Tilauksesi tietoja ei ole saatavilla tässä selainistunnossa.
            </em>
          </p>
        )}

        {/* Confirmation payment: customers may use any method listed on their receipt. */}
        <div className="confirmation-message">
          <h3>Payment / Maksaminen</h3>
          <p>You may pay using any of the payment methods listed on your receipt.</p>
          <p><em>Voit maksaa millä tahansa kuitissa mainituista maksutavoista.</em></p>
        </div>

        <p className="confirmation-thanks">
          Thank you for choosing Desi Dawat! ❤️
          <br />
          <em>Kiitos, että valitsit Desi Dawatin!</em>
        </p>

        <button
          type="button"
          className="add-to-cart-btn"
          onClick={() => {
            sessionStorage.removeItem("desiDawatOrderConfirmation");
            window.location.href = "/";
          }}
        >
          Return to Menu / Palaa ruokalistaan
        </button>
      </section>
    </main>
  );
}
