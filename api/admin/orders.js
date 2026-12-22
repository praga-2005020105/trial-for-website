/**
 * MY STICKERZ ENSEIGNE — Protected Serverless Admin Orders & Refund Endpoint
 * Endpoint: GET / PATCH / POST /api/admin/orders
 */

import { applyProductionCors, enforceRateLimit, verifyAdminRequest, verifyCsrfRequest } from "../_lib/route-guard.js";
import { getOrCreateRequestId, validateSchema, parseJsonBodySafe, sendSafeError, fetchWithTimeoutRetry } from "../_lib/http.js";
import {
  listAllOrders,
  getOrderRecord,
  updateOrderFulfillmentState,
  updateOrderPaymentState,
  canRefundOrder,
  recordAuditEvent
} from "../_lib/commerce.js";

const PATCH_ORDER_SCHEMA = {
  type: "object",
  properties: {
    orderNumber: { type: "string", required: true, minLength: 3, maxLength: 64 },
    status: {
      type: "string",
      required: true,
      enum: ["Pending BAT", "BAT Validated", "Production", "Shipped", "Delivered", "Cancelled", "Refunded"]
    }
  }
};

const REFUND_ORDER_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", required: true, enum: ["refund"] },
    orderNumber: { type: "string", required: true, minLength: 3, maxLength: 64 },
    refundAmountCents: { type: "integer", required: true, min: 1, max: 100000000 }
  }
};

function cleanEnvValue(raw) {
  return String(raw || "").trim().replace(/^["']|["']$/g, "");
}

function getSupabaseConfig() {
  const url = cleanEnvValue(process.env.VITE_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY);
  const secretKey = cleanEnvValue(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  return { url, anonKey, secretKey };
}

function getAdminSupabaseHeaders(secretKey, anonKey, extra = {}) {
  if (secretKey.startsWith("sb_secret_")) {
    return { apikey: secretKey, ...extra };
  }
  return {
    apikey: anonKey || secretKey,
    Authorization: `Bearer ${secretKey}`,
    ...extra
  };
}

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["GET", "PATCH", "POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "GET" && req.method !== "PATCH" && req.method !== "POST") {
    res.setHeader("Allow", "GET, PATCH, POST");
    return sendSafeError(res, 405, "Method not allowed. Use GET, PATCH, or POST.", requestId);
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "admin_orders",
    max: 60,
    windowSeconds: 60,
    message: "Too many admin order requests. Please retry shortly."
  });
  if (!rate.allowed) return;

  const adminSession = verifyAdminRequest(req);
  if (!adminSession || adminSession.role !== "admin") {
    recordAuditEvent("UNAUTHORIZED_ADMIN_ACCESS", "anonymous", { route: "/api/admin/orders" }, "WARNING", requestId);
    return sendSafeError(res, 401, "Admin authorization required.", requestId);
  }

  if ((req.method === "PATCH" || req.method === "POST") && !verifyCsrfRequest(req)) {
    return sendSafeError(res, 403, "Invalid CSRF token.", requestId);
  }

  const { url: sbUrl, anonKey, secretKey } = getSupabaseConfig();

  try {
    if (req.method === "POST") {
      const validation = validateSchema(parseJsonBodySafe(req.body), REFUND_ORDER_SCHEMA, "adminRefund");
      if (!validation.valid) {
        return sendSafeError(res, 400, validation.errors[0] || "Invalid refund payload.", requestId);
      }
      const { orderNumber, refundAmountCents } = validation.value;
      const order = getOrderRecord(orderNumber);
      if (!order) {
        return sendSafeError(res, 404, "Order not found.", requestId);
      }
      const refundCheck = canRefundOrder(order, refundAmountCents);
      if (!refundCheck.ok) {
        return sendSafeError(res, 400, refundCheck.reason, requestId);
      }
      const nextRefundedCents = (Number(order.refundedAmountCents) || 0) + refundAmountCents;
      if (refundCheck.remainingRefundableCents === 0) {
        updateOrderPaymentState(orderNumber, "refunded", { refundedAmountCents: nextRefundedCents });
      } else {
        order.refundedAmountCents = nextRefundedCents;
      }
      recordAuditEvent("ADMIN_REFUND_RECORDED", adminSession.email, { orderNumber, refundAmountCents }, "INFO", requestId);
      return res.status(200).json({
        success: true,
        orderNumber,
        refundedAmountCents: nextRefundedCents,
        remainingRefundableCents: refundCheck.remainingRefundableCents
      });
    }

    if (req.method === "PATCH") {
      const validation = validateSchema(parseJsonBodySafe(req.body), PATCH_ORDER_SCHEMA, "adminOrderPatch");
      if (!validation.valid) {
        return sendSafeError(res, 400, validation.errors[0] || "Invalid orderNumber or status value.", requestId);
      }

      const { orderNumber, status } = validation.value;
      const localOrder = getOrderRecord(orderNumber);
      if (localOrder) {
        const transition = updateOrderFulfillmentState(orderNumber, status);
        if (!transition.updated) {
          return sendSafeError(res, 409, `Order state transition denied (${transition.reason}).`, requestId);
        }
      }

      if (sbUrl && secretKey) {
        const headers = getAdminSupabaseHeaders(secretKey, anonKey, {
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        });
        const patchRes = await fetchWithTimeoutRetry(
          `${sbUrl}/rest/v1/orders?order_number=eq.${encodeURIComponent(orderNumber)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ status })
          },
          { timeoutMs: 5000, retries: 2 }
        );

        if (!patchRes.ok) {
          recordAuditEvent("ADMIN_ORDER_PATCH_CLOUD_FAILED", adminSession.email, { orderNumber, cloudStatus: patchRes.status }, "ERROR", requestId);
          const msg = (patchRes.status === 401 || patchRes.status === 403)
            ? "Cloud database authorization failed — verify SUPABASE_SECRET_KEY in Vercel."
            : `Could not update order status in cloud database (HTTP ${patchRes.status}).`;
          return sendSafeError(res, 502, msg, requestId);
        }
      }

      recordAuditEvent("ADMIN_ORDER_STATUS_UPDATED", adminSession.email, { orderNumber, status }, "INFO", requestId);
      return res.status(200).json({ success: true, orderNumber, status });
    }

    if (sbUrl && secretKey) {
      const headers = getAdminSupabaseHeaders(secretKey, anonKey);
      const sbRes = await fetchWithTimeoutRetry(
        `${sbUrl}/rest/v1/orders?select=*&order=created_at.desc`,
        { method: "GET", headers },
        { timeoutMs: 5000, retries: 1 }
      );
      if (sbRes.ok) {
        const orders = await sbRes.json();
        return res.status(200).json({ success: true, cloudSynced: true, orders: Array.isArray(orders) ? orders : [] });
      }
      recordAuditEvent("ADMIN_ORDERS_FETCH_FAILED", adminSession.email, { status: sbRes.status }, "ERROR", requestId);
      return res.status(200).json({ success: true, cloudSynced: false, cloudStatus: sbRes.status, orders: listAllOrders() });
    }

    return res.status(200).json({ success: true, cloudSynced: false, orders: listAllOrders() });
  } catch (err) {
    recordAuditEvent("ADMIN_ORDERS_ERROR", adminSession.email, { message: err.message }, "ERROR", requestId);
    return sendSafeError(res, 500, "Internal error processing admin orders.", requestId);
  }
}
