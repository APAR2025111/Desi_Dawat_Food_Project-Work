import React from "react";
import NetlifyWhatsAppOrderForm from "./netlify-order-form/NetlifyWhatsAppOrderForm.jsx";
import "./netlify-order-form/netlify-order-form.css";

// /order-form: the same WhatsApp order form as the Netlify form (whatspp-webform-desi-dawat.netlify.app),
// with the same layout, texts, timing logic and "Place order on WhatsApp" behaviour.
export default function WhatsAppOrderFormPage() {
  return (
    <div className="nlo-standalone-order-app">
      <main id="top"><NetlifyWhatsAppOrderForm /></main>
      <footer className="nlo-standalone-order-footer">Desi Dawat · Pateniementie 59, 90800 Oulu, Finland</footer>
    </div>
  );
}
