import { createHmac } from "node:crypto";
export const passwordTag = (hash, secret=process.env.JWT_SECRET) => createHmac("sha256",secret).update(String(hash)).digest("hex");
// A reset creates a durable tag; all earlier sessions (including legacy tokens) fail.
export async function isCustomerSessionCurrent(pool, payload) {
  try {
    const [rows]=await pool.query("SELECT password_tag FROM customer_session_security WHERE customer_id = ?",[Number(payload.customer_id)]);
    return !rows.length || (typeof payload.password_tag==="string" && rows[0].password_tag===payload.password_tag);
  } catch(error) {
    // Before migration 032 there can be no successful resets or revocation records.
    if(error.code==="ER_NO_SUCH_TABLE")return true;
    throw error;
  }
}
