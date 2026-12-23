import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAdminOrders, updateDeliveryCharge, updateOrderDiscount, updateOrderStatus, updateOrderRemark } from "../api.js";
import { buildReceiptPaymentDetails } from "../utils/receiptPayment.js";
import { renderLetterheadHtml, letterheadStyles } from "../letterhead.js";
import CustomerManagement from "./CustomerManagement.jsx";
import { getCustomerNoteForOrderPanel } from "../utils/orderNotes.js";
import { downloadReceiptFirstPageImage } from "../utils/receiptImage.js";

// Order dashboard: provide refresh, order status, delivery charge, receipt, and delete actions.
const orderStatuses = ["pending", "preparing", "completed"];
const statusForControl = (status) => status === "ready" ? "preparing" : orderStatuses.includes(String(status || "").toLowerCase()) ? String(status).toLowerCase() : "pending";
const formatMoney = (value) => Number(value || 0).toFixed(2);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export default function OrdersManagement({ token }) {
  const { ui } = useLanguage();
  const [orders, setOrders] = useState([]);
  const [deliveryCharges, setDeliveryCharges] = useState({});
  const [discountPercents, setDiscountPercents] = useState({});
  const [remarks, setRemarks] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingCharge, setSavingCharge] = useState({});
  const [updatingStatus, setUpdatingStatus] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deliveryChargesImageUrl, setDeliveryChargesImageUrl] = useState("");

  async function loadOrders(showLoading = true) {
    if (!token) {
      setLoading(false);
      setError("Your admin session has expired. Please sign in again.");
      return;
    }
    if (showLoading) setLoading(true);
    setError("");
    try {
      const data = await getAdminOrders(token);
      const list = Array.isArray(data) ? data : data?.orders || [];
      setOrders(list);
      setDeliveryCharges(Object.fromEntries(list.map((order) => [order.order_id, formatMoney(order.delivery_charge)])));
      setDiscountPercents(Object.fromEntries(list.map((order) => [order.order_id, String(order.discount_percent ?? 0)])));
      setRemarks(Object.fromEntries(list.map((order) => [order.order_id, order.admin_remark || ""])));
    } catch (loadError) {
      setError(loadError.message || "Could not load customer orders.");
    } finally {
      setLoading(false);
    }
  }

  async function saveRemark(order) {
    setSavingCharge((current) => ({ ...current, [`remark-${order.order_id}`]: true }));
    try {
      const result = await updateOrderRemark(token, order.order_id, remarks[order.order_id] || "");
      setOrders((current) => current.map((item) => item.order_id === order.order_id ? { ...item, admin_remark: result.admin_remark } : item));
      setMessage(`Receipt remark saved for order #${order.receipt_number || order.order_id}.`);
      setError("");
    } catch (saveError) {
      setError(saveError.message || "Could not save the receipt remark.");
    } finally {
      setSavingCharge((current) => ({ ...current, [`remark-${order.order_id}`]: false }));
    }
  }

  useEffect(() => {
    loadOrders();
  }, [token]);

  async function changeStatus(order, newStatus) {
    setError("");
    setMessage("");
    setUpdatingStatus((current) => ({ ...current, [order.order_id]: true }));
    try {
      await updateOrderStatus(token, order.order_id, newStatus);
      setOrders((current) => current.map((item) => item.order_id === order.order_id ? { ...item, order_status: newStatus } : item));
      setMessage(`Order #${order.receipt_number || order.order_id} status updated.`);
    } catch (updateError) {
      setError(updateError.message || "Could not update the order status.");
    } finally {
      setUpdatingStatus((current) => ({ ...current, [order.order_id]: false }));
    }
  }

  async function saveCharge(order) {
    const rawCharge = deliveryCharges[order.order_id] ?? "";
    const charge = Number(rawCharge);
    if (String(rawCharge).trim() === "" || !Number.isFinite(charge) || charge < 0) {
      setError("Enter a valid delivery charge of €0.00 or more.");
      setMessage("");
      return;
    }
    setError("");
    setMessage("");
    setSavingCharge((current) => ({ ...current, [order.order_id]: true }));
    try {
      const result = await updateDeliveryCharge(token, order.order_id, charge);
      setOrders((current) => current.map((item) => item.order_id === order.order_id
        ? { ...item, delivery_charge: result.delivery_charge ?? charge, total_amount: result.total_amount ?? item.total_amount }
        : item));
      setDeliveryCharges((current) => ({ ...current, [order.order_id]: formatMoney(result.delivery_charge ?? charge) }));
      setMessage(`Delivery charge saved for order #${order.receipt_number || order.order_id}.`);
    } catch (saveError) {
      setError(saveError.message || "Could not save the delivery charge.");
    } finally {
      setSavingCharge((current) => ({ ...current, [order.order_id]: false }));
    }
  }

  // Admin discount: save a 0–100% discount on the food subtotal while keeping delivery unchanged.
  async function saveDiscount(order) {
    const rawPercent = discountPercents[order.order_id] ?? "0";
    const percent = Number(rawPercent);
    if (String(rawPercent).trim() === "" || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      setError("Enter a discount between 0% and 100%.");
      setMessage("");
      return;
    }
    setError("");
    setMessage("");
    setSavingCharge((current) => ({ ...current, [`discount-${order.order_id}`]: true }));
    try {
      const result = await updateOrderDiscount(token, order.order_id, percent);
      setOrders((current) => current.map((item) => item.order_id === order.order_id
        ? { ...item, discount_percent: result.discount_percent, discount_amount: result.discount_amount, total_amount: result.total_amount }
        : item));
      setMessage(`Discount saved. New total for order #${order.receipt_number || order.order_id}: €${formatMoney(result.total_amount)}.`);
    } catch (discountError) {
      setError(discountError.message || "Could not save the discount.");
    } finally {
      setSavingCharge((current) => ({ ...current, [`discount-${order.order_id}`]: false }));
    }
  }
  async function removeOrder(order) {
    if (!window.confirm(ui(`Cancel order #${order.receipt_number || order.order_id} for ${order.customer_name}? Its history and number will be kept. This does not refund a payment.`))) return;
    setError("");
    setMessage("");
    try {
      const result = await updateOrderStatus(token, order.order_id, "cancelled");
      setOrders((current) => current.map((item) => item.order_id === order.order_id ? {...item,order_status:"cancelled"} : item));
      setMessage(`Order #${order.receipt_number || order.order_id} cancelled. Its number and history are preserved.`);
    } catch (deleteError) {
      setError(deleteError.message || "Could not cancel the order.");
    }
  }

  function printReceipt(order, downloadImage = false) {
    if (downloadImage) {
      setError("");
      setMessage("Preparing first-page receipt image...");
    }
    let receiptFrame = null;
    let printWindow;
    if (downloadImage) {
      receiptFrame = document.createElement("iframe");
      receiptFrame.title = "Receipt image renderer";
      receiptFrame.tabIndex = -1;
      receiptFrame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:700px;border:0;pointer-events:none";
      document.body.appendChild(receiptFrame);
      printWindow = receiptFrame.contentWindow;
    } else {
      printWindow = window.open("", "_blank", "width=900,height=700");
    }
    if (!printWindow) {
      receiptFrame?.remove();
      setError(downloadImage ? "Could not prepare the receipt image." : "Please allow pop-ups to print the receipt.");
      return;
    }
    const rows = (order.items || []).map((dish) => `<tr><td>${escapeHtml(dish.item_name)}</td><td>${escapeHtml(dish.quantity)}</td><td>€${formatMoney(dish.unit_price)}</td><td>€${formatMoney(dish.line_total)}</td></tr>`).join("");
    const deliveryAddress = order.delivery_address ? `<p><strong>Toimitusosoite / Delivery address:</strong> ${escapeHtml(order.delivery_address)}</p>` : "";
    const preferredSchedule = `${order.preferred_date ? `${String(order.preferred_date).slice(0, 10)} · ` : ""}${String(order.preferred_time || "-").slice(0, 5)}`;
    const preferredTime = `<p><strong>Toivottu ${order.order_type === "delivery" ? "toimitusaika" : "noutoaika"} / Preferred ${order.order_type === "delivery" ? "delivery" : "pickup"} time:</strong> ${escapeHtml(preferredSchedule)}</p>`;
    const notes = order.admin_remark ? `<p style="white-space:pre-wrap"><strong>Asiakkaan huomio / Customer note:</strong> ${escapeHtml(order.admin_remark)}</p>` : "";
    const discountAmount = Number(order.discount_amount || 0);
    const subtotal = Number(order.total_amount || 0) - Number(order.delivery_charge || 0) + discountAmount;
    const statusLabels = { pending: "Odottaa / Pending", preparing: "Valmistetaan / Preparing", ready: "Valmis / Ready", completed: "Valmis / Completed", confirmed: "Vahvistettu / Confirmed", cancelled: "Peruttu / Cancelled" };
    const orderStatusLabel = statusLabels[String(order.order_status || "").toLowerCase()] || escapeHtml(order.order_status);
    // Receipt payment request: reflect the customer-selected method with concise payment directions.
    const paymentDetails = buildReceiptPaymentDetails(order, formatMoney);
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Desi Dawat Tilauskuitti / Order Receipt</title><style>${letterheadStyles()}body{font:14px Arial,sans-serif;color:#30150e;padding:12mm}h1,h2{color:#791d2a}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}.total{text-align:right;font-size:20px}@page{size:A4;margin:12mm}/* Receipt print design: polish the page while preserving its existing text and order details. */
*{box-sizing:border-box}body{font:14px/1.55 Arial,sans-serif;color:#39291f;max-width:760px;margin:18px auto;padding:30px 38px;background:#fff;border:1px solid #ead8b8;border-top:8px solid #c79b35;box-shadow:0 12px 36px rgba(48,21,14,.12)}header,.brand{text-align:center;border-bottom:1px solid #ead8b8;padding:0 0 17px;margin:0 0 20px}header img,.brand img{width:82px;height:82px;object-fit:contain;padding:3px;background:#21130e;border:2px solid #c79b35;border-radius:50%}header h1,.brand h1{font:700 28px Georgia,serif;letter-spacing:1.5px;color:#791d2a;margin:10px 0 6px}header p,.brand p{margin:4px 0;color:#65584d}.brand p:nth-of-type(1),.brand p:nth-of-type(2){font-size:14px;font-weight:700;line-height:1.4;margin:5px 0;color:#791d2a}h2{color:#791d2a;margin:18px 0 12px}body>h2{padding:11px 14px;background:#fff7e9;border-left:5px solid #c79b35;border-radius:4px}.details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px}.details p,body>p{margin:5px 0;padding:8px 10px;background:#fcf8f2;border:1px solid #eee4d7;border-radius:5px;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin:18px 0;border:1px solid #ead8b8}th,td{text-align:left;padding:9px 8px;border-bottom:1px solid #eee4d7}thead{background:#791d2a;color:#fff}th{color:#fff!important;font-weight:700}tbody tr:nth-child(even){background:#fcf8f2}.total{margin-top:16px;padding:13px 15px;text-align:right;font-size:22px;background:#fff3d9;border-left:5px solid #c79b35;border-bottom:2px solid #c79b35;border-radius:4px;color:#791d2a}hr{margin:17px 0;border:0;border-top:1px solid #d9c69f}body>p:last-child{text-align:center;background:transparent;border:0;color:#791d2a;font-weight:600}@media print{body{max-width:none;margin:0;padding:0;background:#fff;border:0;border-top:7px solid #c79b35;box-shadow:none}header,.brand,table,.details,.total{break-inside:avoid}thead{print-color-adjust:exact;-webkit-print-color-adjust:exact}tbody tr:nth-child(even),body>h2,.total,th{print-color-adjust:exact;-webkit-print-color-adjust:exact}}/* Single-page receipt print: reduce print spacing so typical orders fit on one A4 page. */@page{size:A4;margin:6mm}@media print{body{max-width:none;margin:0;padding:0;border:0;border-top:4px solid #c79b35;box-shadow:none;font-size:10.5px;line-height:1.25}header,.brand{padding-bottom:6px;margin-bottom:7px}header img,.brand img{width:54px;height:54px;padding:2px}header h1,.brand h1{font-size:20px;margin:4px 0}header p,.brand p{margin:1px 0}h2{font-size:15px;margin:7px 0 5px}body>h2{padding:6px 9px}.details{gap:2px 7px}.details p,body>p{margin:2px 0;padding:4px 6px}table{margin:7px 0;font-size:10px}th,td{padding:4px 5px}.total{margin:6px 0;padding:7px 9px;font-size:17px}hr{margin:6px 0}header,.brand,.total{break-inside:avoid}table,.details{break-inside:auto}}/* Receipt print spacing: use more of the page height while keeping the receipt readable. */@media print{body{font-size:11.5px;line-height:1.4}header,.brand{padding-bottom:10px;margin-bottom:12px}header img,.brand img{width:62px;height:62px}header h1,.brand h1{font-size:22px;margin:6px 0}header p,.brand p{margin:3px 0}h2{font-size:16px;margin:12px 0 8px}body>h2{padding:8px 11px}.details{gap:5px 9px}.details p,body>p{margin:4px 0;padding:6px 8px}table{margin:12px 0;font-size:11px}th,td{padding:6px 7px}.total{margin:10px 0;padding:10px 12px;font-size:19px}hr{margin:10px 0}}/* Receipt color theme: emphasize the restaurant details and make item information easier to scan. */@media print{header p,.brand p{color:#6f4b16;font-weight:600}header p:first-of-type,.brand p:first-of-type{color:#791d2a;font-weight:700}header p:last-of-type,.brand p:last-of-type{color:#5b3510}h3{color:#791d2a;border-bottom:2px solid #c79b35;padding-bottom:4px}table{border:1px solid #d8b65a}thead{background:#791d2a!important;color:#fff!important}th{background:#791d2a!important;color:#fff!important}td{color:#35231d;border-bottom:1px solid #e8d7b2}tbody tr:nth-child(even){background:#fff7e5!important}.details p,body>p:not(:last-child){color:#35231d;background:#fff9ec;border-color:#e3cf9b}.details strong,body>p strong{color:#791d2a}.total{background:#fff0cc;border-left-color:#b58a26;border-bottom-color:#b58a26;color:#791d2a}}/* Sky-blue receipt accents: highlight item names and charge lines, with a clear border around the printed page. */@media print{body{border:2px solid #3b91bd!important;padding:5mm!important;border-top:6px solid #267ba5!important}header,.brand{border-bottom:1px solid #9ecfe4}header p,.brand p{color:#245c78!important}header p:first-of-type,.brand p:first-of-type{color:#175b83!important}header p:last-of-type,.brand p:last-of-type{color:#245c78!important}h3{color:#175b83!important;border-color:#3b91bd!important}table{border:1px solid #76b9d4!important}thead,th{background:#267ba5!important;color:#fff!important}td{border-bottom:1px solid #c9e4ef!important}tbody td:first-child{color:#175b83!important;font-weight:700}tbody tr:nth-child(even){background:#edf8fc!important}.details p,body>p:not(:last-child){color:#234b5d!important;background:#f0f9fc!important;border-color:#b7dce9!important}.details strong,body>p strong{color:#175b83!important}.total{background:#e6f5fb!important;border-color:#3b91bd!important;color:#144f70!important}}/* Minimal receipt theme: replace colored cards with clean typography, fine dividers, and one restrained blue accent. */@media print{body{color:#202124!important;background:#fff!important;border:1px solid #c79b35!important;border-top:4px solid #c79b35!important}h1,h2,h3{color:#202124!important}header,.brand{border-bottom:1px solid #dadce0!important}header p,.brand p,header p:first-of-type,.brand p:first-of-type,header p:last-of-type,.brand p:last-of-type{color:#5f6368!important}.details p,body>p:not(:last-child){color:#3c4043!important;background:transparent!important;border:0!important;border-bottom:1px solid #e8eaed!important;border-radius:0!important;padding:5px 0!important}.details strong,body>p strong{color:#5f6368!important}.details p{border-bottom:1px solid #e8eaed!important}body>h2{background:transparent!important;border:0!important;border-bottom:1px solid #e8eaed!important;border-radius:0!important;padding:7px 0!important}h3{border-color:#dadce0!important}table{border:0!important}thead,th{background:#f8f9fa!important;color:#3c4043!important}th{border-bottom:2px solid #c79b35!important}td{color:#3c4043!important;border-bottom:1px solid #e8eaed!important}tbody td:first-child{color:#202124!important;font-weight:600!important}tbody tr:nth-child(even){background:#fff!important}.total{background:transparent!important;border:0!important;border-top:2px solid #c79b35!important;border-bottom:1px solid #dadce0!important;border-radius:0!important;color:#202124!important;padding:9px 0!important}.total strong{color:#1a73e8!important}}/* Receipt payment block: keep selected payment instructions compact and distinct on the printed receipt. */.receipt-payment-page{break-before:page;page-break-before:always;box-sizing:border-box;min-height:268mm;margin:18px 0 0;padding:22px 26px;background:#faf6ef;border:1.5px solid #d5be95;border-top:6px solid #791d2a;border-radius:10px;font-family:'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;color:#1a1a1a}.payment-page-brand{text-align:center;padding-bottom:12px;margin-bottom:16px;border-bottom:1.5px solid #e2cfa8}.payment-page-brand h1{font:700 22px Georgia,serif;letter-spacing:1px;color:#791d2a;margin:0 0 4px}.payment-page-subtitle{font-size:15px;font-weight:700;color:#791d2a;margin:2px 0}.payment-page-meta{font-size:13px;font-weight:500;color:#333333;margin:3px 0}.payment-amount-banner{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;margin:0 0 16px;background:#fff4d6;border:1.5px solid #d9b563;border-left:5px solid #c79b35;border-radius:10px}.payment-amount-banner span{font-size:12.5px;font-weight:700;letter-spacing:.4px;color:#4a3412}.payment-amount-banner strong{font-size:21px;font-weight:800;color:#791d2a}.receipt-payment-details{margin:0;padding:0;border:0}.payment-method-option{margin:16px 0;padding:16px 18px;background:#ffffff;border:1.5px solid #d5be95;border-left:5px solid #791d2a;border-radius:10px;box-shadow:0 2px 8px rgba(48,21,14,.07);break-inside:avoid;text-align:left}.payment-method-option:first-child{margin-top:0}.payment-method-option:last-child{margin-bottom:0}.payment-method-option h2{margin:0 0 10px;font-size:16px;font-weight:700;color:#791d2a;background:transparent;border:0;padding:0;text-align:left}.payment-method-option p{margin:5px 0;padding:0;border:0;background:transparent;color:#1a1a1a;font-size:13px;font-weight:500;line-height:1.5;text-align:left}.payment-method-option p.payment-en{color:#333333;font-size:13px;font-weight:400;line-height:1.5}.receipt-mobile-payment{display:flex;flex-direction:column;align-items:stretch;text-align:left;gap:8px}.receipt-mobile-payment img{display:block;width:100%;max-width:260px;height:auto;margin:4px auto;border-radius:12px;object-fit:contain}.payment-info-box{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;max-width:none;margin:6px 0 8px;padding:10px 14px;background:#fcfaf5;border:1px solid #d9c6a3;border-radius:8px;text-align:left}.payment-info-label{display:block;font-size:12px;font-weight:600;color:#4a3b32;margin-bottom:2px}.payment-info-value{display:block;font-size:15.5px;font-weight:700;letter-spacing:.3px;color:#111111}.copy-btn{background:#791d2a;color:#fff;border:0;border-radius:6px;padding:8px 14px;font:700 12.5px/1 'Segoe UI',system-ui,-apple-system,Arial,sans-serif;cursor:pointer;white-space:nowrap;flex-shrink:0}.copy-btn:hover{background:#5e141f}.payment-method-cash p{margin:3px 0}@media print{.receipt-payment-page{margin:0;padding:10mm 12mm;background:#faf6ef;border:1.5px solid #d5be95;border-top:5px solid #791d2a;min-height:268mm}.payment-amount-banner,.payment-method-option,.payment-info-box{-webkit-print-color-adjust:exact;print-color-adjust:exact}.receipt-mobile-payment img{max-width:235px}.copy-btn{display:none!important}}</style></head><body>${renderLetterheadHtml()}<h2>Tilauskuitti / Order Receipt</h2><p><strong>Kuitti / Receipt:</strong> #${escapeHtml(order.receipt_number || order.order_id)}</p><p><strong>Päivämäärä / Date:</strong> ${escapeHtml(order.created_at ? new Date(order.created_at).toLocaleString("fi-FI", { timeZone: "Europe/Helsinki" }) : "—")}</p><p><strong>Asiakas / Customer:</strong> ${escapeHtml(order.customer_name)}</p><p><strong>Puhelin / Phone:</strong> ${escapeHtml(order.customer_phone)}</p><p><strong>Tilaustapa / Order type:</strong> ${order.order_type === "delivery" ? "Kotiinkuljetus / Home delivery" : "Nouto / Takeaway"}</p>${deliveryAddress}${preferredTime}${notes}<table><thead><tr><th>Tuote / Item</th><th>Määrä / Qty</th><th>Hinta / Price</th><th>Yhteensä / Total</th></tr></thead><tbody>${rows}</tbody></table><p>Ruokien välisumma / Food subtotal: €${formatMoney(subtotal)}</p>${Number(order.discount_percent || 0) > 0 ? `<p>Alennus / Discount (${formatMoney(order.discount_percent)}%): −€${formatMoney(discountAmount)}</p>` : ""}<p>Kuljetusmaksu / Delivery charge: €${formatMoney(order.delivery_charge)}</p><h2 class="total">YHTEENSÄ / TOTAL: €${formatMoney(order.total_amount)}</h2><p><strong>Tilauksen tila / Order status:</strong> ${orderStatusLabel}</p><hr><p>Kiitos, kun tilasit Desi Dawatista! / Thank you for ordering from Desi Dawat! ❤️</p>${paymentDetails}<script>(function(){function fb(v,cb){var t=document.createElement("textarea");t.value=v;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();try{document.execCommand("copy");cb();}catch(e){}document.body.removeChild(t);}document.querySelectorAll(".copy-btn").forEach(function(b){b.addEventListener("click",function(){var v=b.getAttribute("data-copy")||"";var orig=b.getAttribute("data-label")||b.textContent;b.setAttribute("data-label",orig);var ok=function(){b.textContent="Kopioitu! / Copied!";setTimeout(function(){b.textContent=orig;},2000);};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(v).then(ok,function(){fb(v,ok);});}else{fb(v,ok);}});});})();<\/script></body></html>`);
    printWindow.onload = async () => {
      if (downloadImage) {
        try {
          await downloadReceiptFirstPageImage(printWindow.document.body, order.receipt_number || order.order_id);
          setMessage(`First-page image downloaded for receipt #${order.receipt_number || order.order_id}.`);
        } catch (imageError) {
          setError(imageError.message || "Could not download the receipt image.");
        } finally {
          receiptFrame?.remove();
        }
        return;
      }
      printWindow.focus();
      printWindow.print();
    };
    printWindow.document.close();
  }

  async function openDeliveryChargesImage() {
    setError("");
    setMessage("");
    setDeliveryChargesImageUrl("");
    try {
      const response = await fetch(`${window.location.origin}/images/LOGO.jpeg`);
      if (!response.ok) throw new Error("Could not load the Desi Dawat logo.");
      const logoBlob = await response.blob();
      const logoDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not prepare the logo."));
        reader.readAsDataURL(logoBlob);
      });

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
        <rect width="1240" height="1754" fill="#fffdf7"/><rect x="26" y="26" width="1188" height="1702" fill="none" stroke="#e5d3ad" stroke-width="2"/><rect x="26" y="26" width="1188" height="9" fill="#791d2a"/>
        <defs><clipPath id="logoCircle"><circle cx="620" cy="128" r="66"/></clipPath></defs><circle cx="620" cy="128" r="69" fill="#21130e" stroke="#c79b35" stroke-width="4"/><image href="${logoDataUrl}" x="554" y="62" width="132" height="132" preserveAspectRatio="xMidYMid slice" clip-path="url(#logoCircle)"/>
        <text x="620" y="242" text-anchor="middle" font-family="Georgia,serif" font-size="48" font-weight="700" letter-spacing="2" fill="#791d2a">DESI DAWAT</text>
        <text x="620" y="282" text-anchor="middle" font-family="Arial,sans-serif" font-size="23" font-weight="700" fill="#791d2a">Perinteinen intialainen perhekeittiö</text><text x="620" y="313" text-anchor="middle" font-family="Arial,sans-serif" font-size="23" font-weight="700" fill="#791d2a">Traditional Indian Family Kitchen</text>
        <text x="620" y="346" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" fill="#51443c">Pateniementie 59, 90800 Oulu</text><text x="620" y="377" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" fill="#51443c">Puh. / Tel. +358 44 980 3211</text><text x="620" y="408" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" fill="#51443c">Email: desidawat.food@gmail.com</text>
        <line x1="100" y1="442" x2="1140" y2="442" stroke="#c79b35" stroke-width="3"/><text x="620" y="507" text-anchor="middle" font-family="Georgia,serif" font-size="40" font-weight="700" fill="#791d2a">TOIMITUSMAKSUT</text><text x="620" y="551" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="#51443c">Laskettu Lidl Pateniemen myymälästä</text>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="604" font-size="43">⌖</text><text x="228" y="584" font-size="34" font-weight="700">Enintään 3 km</text></g><g font-family="Arial,sans-serif" fill="#3c2c22" font-size="30"><text x="230" y="620">Alle 15 €: 2 € toimitusmaksu</text><text x="230" y="655">Vähintään 15 €: ilmainen toimitus</text></g><line x1="90" y1="678" x2="1150" y2="678" stroke="#d8b66a" stroke-width="2"/>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="738" font-size="43">⌖</text><text x="228" y="718" font-size="34" font-weight="700">Yli 3 km – enintään 7 km</text></g><text x="228" y="754" font-family="Arial,sans-serif" font-size="30" fill="#3c2c22">3,50 € toimitusmaksu</text><line x1="90" y1="778" x2="1150" y2="778" stroke="#d8b66a" stroke-width="2"/>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="838" font-size="43">⌖</text><text x="228" y="818" font-size="34" font-weight="700">Yli 7 km – enintään 15 km</text></g><text x="228" y="854" font-family="Arial,sans-serif" font-size="30" fill="#3c2c22">6 € toimitusmaksu</text><line x1="90" y1="878" x2="1150" y2="878" stroke="#d8b66a" stroke-width="2"/>
        <rect x="90" y="900" width="1060" height="145" rx="12" fill="#fff6df"/><g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="978" font-size="43">✦</text><text x="228" y="958" font-size="34" font-weight="700">Yli 75 € tilaukset</text></g><text x="228" y="996" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#6e1d2b">Ilmainen toimitus</text>
        <line x1="100" y1="1070" x2="1140" y2="1070" stroke="#c79b35" stroke-width="3"/><text x="620" y="1125" text-anchor="middle" font-family="Georgia,serif" font-size="40" font-weight="700" fill="#791d2a">DELIVERY CHARGES</text><text x="620" y="1163" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="#51443c">From Lidl Store, Pateniemi</text>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="1221" font-size="43">⌖</text><text x="228" y="1201" font-size="34" font-weight="700">Within 3 km</text></g><g font-family="Arial,sans-serif" fill="#3c2c22" font-size="30"><text x="230" y="1237">Orders below €15: €2 delivery fee</text><text x="230" y="1272">Orders of €15 and above: free delivery</text></g><line x1="90" y1="1295" x2="1150" y2="1295" stroke="#d8b66a" stroke-width="2"/>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="1355" font-size="43">⌖</text><text x="228" y="1335" font-size="34" font-weight="700">More than 3 km – up to 7 km</text></g><text x="228" y="1371" font-family="Arial,sans-serif" font-size="30" fill="#3c2c22">€3.50 delivery fee</text><line x1="90" y1="1395" x2="1150" y2="1395" stroke="#d8b66a" stroke-width="2"/>
        <g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="1455" font-size="43">⌖</text><text x="228" y="1435" font-size="34" font-weight="700">More than 7 km – up to 15 km</text></g><text x="228" y="1471" font-family="Arial,sans-serif" font-size="30" fill="#3c2c22">€6 delivery fee</text><line x1="90" y1="1495" x2="1150" y2="1495" stroke="#d8b66a" stroke-width="2"/>
        <rect x="90" y="1517" width="1060" height="145" rx="12" fill="#fff6df"/><g font-family="Georgia,serif" fill="#791d2a"><text x="116" y="1595" font-size="43">✦</text><text x="228" y="1575" font-size="34" font-weight="700">Orders above €75</text></g><text x="228" y="1613" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#6e1d2b">Free delivery</text>
      </svg>`;

      const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      const renderer = new Image();
      renderer.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1240;
        canvas.height = 1754;
        const context = canvas.getContext("2d");
        if (!context) {
          URL.revokeObjectURL(svgUrl);
          setError("Could not create the delivery charges image.");
          return;
        }
        context.fillStyle = "#fffdf7";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(renderer, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          URL.revokeObjectURL(svgUrl);
          if (!pngBlob) {
            setError("Could not generate the delivery charges image.");
            return;
          }
          const imageUrl = URL.createObjectURL(pngBlob);
          setDeliveryChargesImageUrl(imageUrl);
          const downloadLink = document.createElement("a");
          downloadLink.href = imageUrl;
          downloadLink.download = "desi-dawat-delivery-charges.png";
          document.body.appendChild(downloadLink);
          downloadLink.click();
          downloadLink.remove();
          window.setTimeout(() => {
            URL.revokeObjectURL(imageUrl);
            setDeliveryChargesImageUrl("");
          }, 5 * 60_000);
          setMessage("If the download did not start, use the download link below.");
        }, "image/png");
      };
      renderer.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        setError("Could not generate the delivery charges image.");
      };
      renderer.src = svgUrl;
    } catch (imageError) {
      setError(imageError.message || "Could not generate the delivery charges image.");
    }
  }

  return (
    <div className="time-management order-management">
      <div className="panel-heading">
        <div>
          <h2>{ui("Customer Orders / Asiakastilaukset")}</h2>
          <p>{ui(orders.length)}{ui("order(s) ·")}<Link to="/admin/customers">{ui("Open customer management")}</Link></p>
        </div>
        <div className="order-management-toolbar">
          <button type="button" className="button button-outline" onClick={openDeliveryChargesImage}>{ui("Delivery charges / Toimitusmaksut")}</button>
          <button type="button" className="button button-outline" onClick={() => loadOrders()} disabled={loading}>{ui(loading ? "Loading..." : "Refresh orders")}</button>
        </div>
      </div>
      {error && <p className="form-error">{ui(error)}</p>}
      {message && <p className="form-success">{ui(message)}{deliveryChargesImageUrl && <> <a href={deliveryChargesImageUrl} download="desi-dawat-delivery-charges.png">{ui("Download delivery charges image")}</a></>}</p>}
      {ui(loading ? <p>{ui("Loading customer orders...")}</p> : !orders.length ? <p className="notice">{ui("No customer orders found.")}</p> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>{ui("Order")}</th><th>{ui("Customer")}</th><th>{ui("Items")}</th><th>{ui("Delivery charge")}</th><th>{ui("Discount")}</th><th>{ui("Final bill")}</th><th>{ui("Status")}</th><th>{ui("Actions")}</th></tr></thead>
            <tbody>{orders.map((order) => (
              <tr key={order.order_id}>
                <td><strong>{ui("Receipt #")}{ui(order.receipt_number || order.order_id)}</strong><small>{ui(order.created_at ? new Date(order.created_at).toLocaleString() : "")}</small></td>
                <td><strong>{order.customer_name}</strong><small>{order.customer_phone}</small>{Boolean(Number(order.is_registered))
                  ? <><small><span className="status status-on">{ui("Registered")}</span></small><small>{ui("Customer ID: #")}{ui(order.customer_id)}</small><small>{ui("Login email:")}{ui(order.login_email || "—")}</small></>
                  : <><small><span className="status status-off">{ui("Guest / not registered")}</span></small><small>{ui("Customer ID: —")}</small><small>{ui("Login email: —")}</small></>}
                  <small>{ui(order.order_type === "delivery" ? "Home delivery" : "Takeaway")}</small>{order.delivery_address && <small>{order.delivery_address}</small>}{(order.preferred_date || order.preferred_time) && <small>{ui("Requested for:")}{ui(order.preferred_date || "-")}{ui("at")}{ui(String(order.preferred_time || "-").slice(0, 5))}</small>}{getCustomerNoteForOrderPanel(order.customer_notes) && <small>{ui("Note:")}{ui(getCustomerNoteForOrderPanel(order.customer_notes))}</small>}<label htmlFor={`remark-${order.order_id}`}>{ui("Receipt remark")}</label><textarea id={`remark-${order.order_id}`} maxLength={1000} value={remarks[order.order_id] ?? ""} onChange={(event) => setRemarks((current) => ({ ...current, [order.order_id]: event.target.value }))} /><button type="button" className="button button-primary" onClick={() => saveRemark(order)} disabled={Boolean(savingCharge[`remark-${order.order_id}`])}>{ui(savingCharge[`remark-${order.order_id}`] ? "Saving..." : "Save remark")}</button></td>
                <td>{(order.items || []).map((dish, index) => <small key={`${dish.item_id}-${index}`}><strong>{ui(dish.item_name)}</strong><br />{ui("Quantity:")}{ui(dish.quantity)}{ui("· Unit price: €")}{ui(formatMoney(dish.unit_price))}{ui("· Item total: €")}{ui(formatMoney(dish.line_total))}</small>)}</td>
                <td>{order.order_type === "delivery" ? <div className="order-delivery-charge">
                  <label htmlFor={`delivery-charge-${order.order_id}`}>{ui("Delivery charge (€)")}</label>
                  <input id={`delivery-charge-${order.order_id}`} type="number" min="0" step="0.01" value={deliveryCharges[order.order_id] ?? "0.00"} onChange={(event) => setDeliveryCharges((current) => ({ ...current, [order.order_id]: event.target.value }))} disabled={Boolean(savingCharge[order.order_id])} />
                  <button type="button" className="button button-primary" onClick={() => saveCharge(order)} disabled={Boolean(savingCharge[order.order_id])}>{ui(savingCharge[order.order_id] ? "Saving..." : "Save charge")}</button>
                </div> : <span>{ui("€0.00 — Takeaway")}</span>}</td>
                <td><div className="order-discount-control"><label htmlFor={`order-discount-${order.order_id}`}>{ui("Discount (%)")}</label><input id={`order-discount-${order.order_id}`} type="number" min="0" max="100" step="0.01" value={discountPercents[order.order_id] ?? "0"} onChange={(event) => setDiscountPercents((current) => ({ ...current, [order.order_id]: event.target.value }))} disabled={Boolean(savingCharge[`discount-${order.order_id}`])} /><button type="button" className="button button-primary" onClick={() => saveDiscount(order)} disabled={Boolean(savingCharge[`discount-${order.order_id}`])}>{ui(savingCharge[`discount-${order.order_id}`] ? "Saving..." : "Apply discount")}</button></div><small>{ui("Discount: −€")}{ui(formatMoney(order.discount_amount))} ({ui(formatMoney(order.discount_percent))}%)</small></td><td><small>{ui("Food subtotal: €")}{ui(formatMoney(Number(order.total_amount) - Number(order.delivery_charge || 0) + Number(order.discount_amount || 0)))}</small><br /><strong>{ui("Final bill: €")}{ui(formatMoney(order.total_amount))}</strong></td>
                <td>{["cancelled", "canceled"].includes(String(order.order_status || "").toLowerCase())
                  ? <span className={`receipt-order-status status-${String(order.order_status).toLowerCase()}`}>{ui("Cancelled")}</span>
                  : <select aria-label={`Order status for ${order.receipt_number || order.order_id}`} value={statusForControl(order.order_status)} disabled={Boolean(updatingStatus[order.order_id])} onChange={(event) => changeStatus(order, event.target.value)}>{orderStatuses.map((status) => <option key={status} value={status}>{ui(status.charAt(0).toUpperCase() + status.slice(1))}</option>)}</select>}</td>
                <td><div className="order-action-buttons"><button type="button" className="button" onClick={() => printReceipt(order)}>{ui("Print receipt")}</button><button type="button" className="button button-outline" onClick={() => printReceipt(order, true)}>{ui("Download first-page image")}</button><button type="button" className="button button-outline" disabled={order.order_status === "cancelled"} onClick={() => removeOrder(order)}>{ui("Cancel order")}</button></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
