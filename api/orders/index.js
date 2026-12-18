/**
 * @license
 * MY STICKERZ ENSEIGNE — BOLA/IDOR-Protected Customer Orders Endpoint
 * Endpoint: GET /api/orders (or /api/orders?orderNumber=ORD-...)
 * Enforces strict server-side ownership checks on every order lookup.
 */

import { applyProductionCors, enforceRateLimit, verifyUserRequest } from "../_lib/route-guard.js";
import { getOrCreateRequestId, sendSafeError } from "../_lib/http.js";
import { getOrderRecord, listOrdersForEmail, listAllOrders, recordAuditEvent } from "../_lib/commerce.js";

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["GET", "OPTIONS"])) {
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendSafeError(res, 405, "Method not allowed. Use GET.", requestId);
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "user_orders",
    max: 60,
    windowSeconds: 60,
    message: "Too many order requests. Please slow down."
  });
  if (!rate.allowed) return;

  const user = verifyUserRequest(req);
  if (!user) {
    return sendSafeError(res, 401, "Authentication required to access orders.", requestId);
  }

  const url = new URL(req.url || "/api/orders", "http://localhost");
  const orderNumber =
    req.query?.orderNumber ||
    url.searchParams.get("orderNumber") ||
    (url.pathname.startsWith("/api/orders/") ? url.pathname.split("/")[3] : null);

  if (orderNumber) {
    const cleanNum = decodeURIComponent(String(orderNumber)).trim();
    const order = getOrderRecord(cleanNum);
    if (!order) {
      return sendSafeError(res, 404, "Order not found.", requestId);
    }

    const ownerEmail = String(order.customer?.email || "").trim().toLowerCase();
    const requesterEmail = String(user.email || "").trim().toLowerCase();

    if (user.role !== "admin" && ownerEmail !== requesterEmail) {
      recordAuditEvent("BOLA_ORDER_ACCESS_DENIED", requesterEmail, { targetOrderNumber: cleanNum }, "CRITICAL", requestId);
      return sendSafeError(res, 403, "Access denied: you do not own this order.", requestId);
    }

    return res.status(200).json({ success: true, order });
  }

  const orders = user.role === "admin" ? listAllOrders() : listOrdersForEmail(user.email);
  return res.status(200).json({ success: true, orders });
}
