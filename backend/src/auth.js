import { pool } from "./db.js";
import { isCustomerSessionCurrent } from "./reminders/sessionSecurity.js";
import jwt from "jsonwebtoken";

export function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return res.status(401).json({ error: "Please sign in as admin." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== "admin") {
      return res.status(403).json({ error: "Admin access required." });
    }
    req.admin = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
  }
}

export async function requireCustomer(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return res.status(401).json({ error: "Please sign in to your customer account." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== "customer" || !Number.isInteger(Number(payload.customer_id))) {
      return res.status(403).json({ error: "Customer account access is required." });
    }
    if (!(await isCustomerSessionCurrent(pool, payload))) return res.status(401).json({ error: "Your password was changed. Please log in again." });
    req.customer = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Your customer session has expired. Please sign in again." });
  }
}
