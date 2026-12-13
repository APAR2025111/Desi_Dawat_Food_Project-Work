import PDFDocument from "pdfkit";
import bcrypt from "bcryptjs";

const failures = new Map();
export const isOnlineOrder = order => order.payment_method === "stripe";
export const isSettledOnlineOrder = order => isOnlineOrder(order) && ["paid", "partially_refunded", "refunded"].includes(order.payment_status);

export async function authorizeCorrection(req, financialChange) {
  const reason = typeof req.body.correction_reason === "string" ? req.body.correction_reason.trim() : "";
  if (reason.length < 5 || reason.length > 1000) throw Object.assign(new Error("Enter a correction reason (5-1000 characters)."), {statusCode:400});
  if (!financialChange) return reason;
  const key = req.ip || "admin", now = Date.now();
  for (const [ip, value] of failures) if (value.until <= now) failures.delete(ip);
  const attempt = failures.get(key);
  if (attempt?.count >= 5) throw Object.assign(new Error("Too many password attempts. Try again in 15 minutes."), {statusCode:429});
  const password = req.body.admin_password;
  let valid = typeof password === "string" && password.length <= 256 && Boolean(process.env.ADMIN_PASSWORD)
    && await bcrypt.compare(password, process.env.ADMIN_PASSWORD).catch(() => false);
  if (!valid && process.env.NODE_ENV !== "production" && typeof password === "string" && process.env.ADMIN_PASSWORD) valid = password === process.env.ADMIN_PASSWORD;
  if (!valid) {
    if (failures.size < 1000 || attempt) failures.set(key, {count:(attempt?.count || 0)+1, until:attempt?.until || now+15*60*1000});
    throw Object.assign(new Error("Admin password is required for changes to paid items or amounts."), {statusCode:403});
  }
  failures.delete(key);
  return reason;
}

export async function savePaidCorrection(connection, req, original, originalItems, corrected, correctedItems) {
  // Authorization compares against the latest correction too, so reverting a
  // financial correction cannot masquerade as a contact-only change.
  const [previousRows] = await connection.execute("SELECT corrected_snapshot FROM paid_receipt_corrections WHERE order_id = ? ORDER BY correction_id DESC LIMIT 1", [original.order_id]);
  const previous = previousRows.length ? (typeof previousRows[0].corrected_snapshot === "string" ? JSON.parse(previousRows[0].corrected_snapshot) : previousRows[0].corrected_snapshot) : null;
  const comparisonOrder = previous?.order || original;
  const comparisonItems = previous?.items || originalItems;
  const financialChange = Number(comparisonOrder.total_amount) !== Number(corrected.total_amount)
    || Number(comparisonOrder.delivery_charge || 0) !== Number(corrected.delivery_charge || 0)
    || Number(comparisonOrder.discount_amount || 0) !== Number(corrected.discount_amount || 0)
    || JSON.stringify(comparisonItems.map(i=>[i.item_id,i.item_name,Number(i.quantity),Number(i.unit_price)])) !== JSON.stringify(correctedItems.map(i=>[i.item_id,i.item_name,Number(i.quantity),Number(i.unit_price)]));
  const reason = await authorizeCorrection(req, financialChange);
  const netPaid = Number((Number(original.total_amount)-Number(original.refunded_amount || 0)).toFixed(2));
  const balance = Number((corrected.total_amount-netPaid).toFixed(2));
  const [result] = await connection.execute(`INSERT INTO paid_receipt_corrections
    (order_id, admin_name, reason, original_snapshot, corrected_snapshot, original_amount, net_paid_amount, corrected_amount, balance_due)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [original.order_id, String(req.admin.username || "admin").slice(0,120), reason,
      JSON.stringify({order:original,items:originalItems}), JSON.stringify({order:corrected,items:correctedItems}),
      original.total_amount, netPaid, corrected.total_amount, balance]);
  return {correction_id:result.insertId, order_id:original.order_id, reason, corrected_amount:corrected.total_amount,
    net_paid_amount:netPaid, balance_due:balance, settlement_status:balance>0?"additional_payment_due":balance<0?"refund_due":"no_difference"};
}


export function buildCorrectionPdf(row) {
  const snapshot = typeof row.corrected_snapshot === "string" ? JSON.parse(row.corrected_snapshot) : row.corrected_snapshot;
  return new Promise((resolve,reject)=>{
    const doc = new PDFDocument({size:"A4",margin:45});const chunks=[];
    doc.on("data",chunk=>chunks.push(chunk));doc.on("error",reject);doc.on("end",()=>resolve(Buffer.concat(chunks)));
    doc.fillColor("#791d2a").fontSize(23).text("DESI DAWAT");
    doc.fontSize(17).text(`Receipt correction C${row.correction_id}`);
    doc.fillColor("#30201b").fontSize(11).text(`Linked to original order #${row.order_id}`);
    doc.text(`Recorded: ${new Date(row.created_at).toISOString()}`);
    doc.moveDown().text("CORRECTION COPY - original receipt and payment are unchanged.");
    doc.moveDown().text(`Reason: ${row.reason}`);
    const order=snapshot.order;
    doc.moveDown().text(`Customer: ${order.customer_name}`).text(`Phone: ${order.customer_phone}`);
    if(order.delivery_address)doc.text(`Address: ${order.delivery_address}`);
    doc.text(`Order type: ${order.order_type}; preferred time: ${order.preferred_time}`);
    if(order.customer_notes)doc.text(`Notes: ${order.customer_notes}`);
    doc.moveDown().fontSize(13).text("Corrected items");doc.fontSize(11);
    for(const item of snapshot.items)doc.text(`${item.quantity} x ${item.item_name} | EUR ${Number(item.unit_price).toFixed(2)} each | EUR ${Number(item.line_total).toFixed(2)}`);
    doc.moveDown().text(`Discount: EUR ${Number(order.discount_amount).toFixed(2)}`);
    doc.text(`Delivery: EUR ${Number(order.delivery_charge).toFixed(2)}`);
    doc.text(`Corrected total: EUR ${Number(row.corrected_amount).toFixed(2)}`);
    doc.text(`Original charged total: EUR ${Number(row.original_amount).toFixed(2)}`);
    doc.text(`Net original payment at correction time (after recorded refunds): EUR ${Number(row.net_paid_amount).toFixed(2)}`);
    const balance=Number(row.balance_due);
    doc.moveDown().fillColor("#791d2a").fontSize(14).text(balance>0?`Additional payment due: EUR ${balance.toFixed(2)}`:balance<0?`Refund due: EUR ${Math.abs(balance).toFixed(2)}`:"No payment difference");
    doc.fillColor("#30201b").fontSize(10).text("No money was collected or refunded by this correction. Arrange settlement separately. This is a snapshot, not confirmation of later payments or refunds. The newest correction supersedes earlier correction copies.");
    doc.end();
  });
}
