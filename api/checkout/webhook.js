/**
 * @license
 * MY STICKERZ ENSEIGNE — Hardened Stripe Webhook Receiver
 * Endpoint: POST /api/checkout/webhook
 * Features:
 * - Preserves exact raw HTTP request body before JSON parsing
 * - Constant-time HMAC-SHA256 verification (crypto.timingSafeEqual) with secret rotation support
 * - Rejects signatures with >300s replay timestamp skew
 * - Optional webhook IP allowlist defense-in-depth (STRIPE_WEBHOOK_ALLOWED_IPS)
 * - Durable persistence before immediate 200/202 ack; returns 500 only if durable storage fails
 * - Separate idempotent fulfillment worker guarded by per-order uniqueness
 */

import crypto from "crypto";
import { enforceRateLimit, getClientIp } from "../_lib/route-guard.js";
import {
  getOrCreateRequestId,
  validateSchema,
  sendSafeError,
  fetchWithTimeoutRetry,
  timingSafeCompare
} from "../_lib/http.js";
import {
  persistWebhookEventDurable,
  updateOrderPaymentState,
  runFulfillmentWorkerOnce,
  recordDisputeEvidence,
  recordAuditEvent
} from "../_lib/commerce.js";

export const config = {
  api: {
    bodyParser: false
  }
};

const WEBHOOK_EVENT_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string", required: true, minLength: 4, maxLength: 120 },
    type: { type: "string", required: true, minLength: 3, maxLength: 120 },
    created: { type: "integer", min: 1 },
    data: { type: "object", required: true }
  }
};

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Constant-time HMAC-SHA256 Stripe signature verifier with replay tolerance (300s).
 */
export function verifyRawWebhookSignature(rawBodyBuffer, sigHeader, secrets, toleranceSec = 300) {
  if (!sigHeader || typeof sigHeader !== "string" || !rawBodyBuffer || rawBodyBuffer.length === 0) {
    return { valid: false, reason: "MISSING_SIGNATURE_OR_BODY" };
  }

  const parts = sigHeader.split(",").map((s) => s.trim());
  let timestamp = null;
  const v1Sigs = [];
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx);
    const v = part.slice(eqIdx + 1);
    if (k === "t") timestamp = Number(v);
    if (k === "v1" && v) v1Sigs.push(v);
  }

  if (!timestamp || !Number.isFinite(timestamp) || v1Sigs.length === 0) {
    return { valid: false, reason: "MALFORMED_SIGNATURE_HEADER" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > toleranceSec) {
    return { valid: false, reason: "TIMESTAMP_OUTSIDE_TOLERANCE" };
  }

  const signedPayload = `${timestamp}.${rawBodyBuffer.toString("utf8")}`;

  for (const secret of secrets) {
    if (!secret) continue;
    const expectedHmac = crypto
      .createHmac("sha256", secret)
      .update(signedPayload, "utf8")
      .digest("hex");

    for (const candidate of v1Sigs) {
      if (timingSafeCompare(expectedHmac, candidate)) {
        return { valid: true, timestamp };
      }
    }
  }

  return { valid: false, reason: "HMAC_SIGNATURE_MISMATCH" };
}

async function syncOrderPaymentToSupabase(orderNumber, paymentStatus, orderStatus = null) {
  const sbUrl = process.env.VITE_SUPABASE_URL || "";
  const sbSecret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!sbUrl || !sbSecret || !orderNumber) return;

  const patch = { ...(orderStatus ? { status: orderStatus } : {}), payment_status: paymentStatus };
  await fetchWithTimeoutRetry(
    `${sbUrl}/rest/v1/orders?order_number=eq.${encodeURIComponent(orderNumber)}`,
    {
      method: "PATCH",
      headers: {
        apikey: sbSecret,
        Authorization: `Bearer ${sbSecret}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify(patch)
    },
    { timeoutMs: 4000, retries: 2 }
  ).catch(() => {});
}

async function processWebhookEventAsync(event, requestId) {
  const obj = event.data?.object || {};
  const orderNumber = obj.metadata?.orderNumber || null;

  switch (event.type) {
    case "payment_intent.succeeded": {
      if (orderNumber) {
        updateOrderPaymentState(orderNumber, "paid", {
          paymentIntentId: obj.id,
          capturedAmountCents: obj.amount_received || obj.amount
        });
        runFulfillmentWorkerOnce(orderNumber, event.id);
        recordDisputeEvidence(orderNumber, {
          threeDSStatus: obj.charges?.data?.[0]?.payment_method_details?.card?.three_d_secure?.result || "webhook_verified",
          riskStatus: "paid_verified"
        });
        await syncOrderPaymentToSupabase(orderNumber, "paid");
      }
      recordAuditEvent("WEBHOOK_PAYMENT_SUCCEEDED", "stripe", { eventId: event.id, orderNumber, amountCents: obj.amount_received }, "INFO", requestId);
      break;
    }
    case "payment_intent.payment_failed": {
      if (orderNumber) {
        updateOrderPaymentState(orderNumber, "failed", { paymentIntentId: obj.id });
        await syncOrderPaymentToSupabase(orderNumber, "failed");
      }
      recordAuditEvent("WEBHOOK_PAYMENT_FAILED", "stripe", { eventId: event.id, orderNumber }, "WARNING", requestId);
      break;
    }
    case "charge.refunded": {
      if (orderNumber) {
        updateOrderPaymentState(orderNumber, "refunded", { refundedAmountCents: obj.amount_refunded });
        await syncOrderPaymentToSupabase(orderNumber, "refunded", "Refunded");
      }
      recordAuditEvent("WEBHOOK_CHARGE_REFUNDED", "stripe", { eventId: event.id, orderNumber, amountRefundedCents: obj.amount_refunded }, "INFO", requestId);
      break;
    }
    case "charge.dispute.created": {
      if (orderNumber) {
        updateOrderPaymentState(orderNumber, "chargeback");
        recordDisputeEvidence(orderNumber, { riskStatus: "disputed" });
        await syncOrderPaymentToSupabase(orderNumber, "chargeback");
      }
      recordAuditEvent("WEBHOOK_CHARGEBACK_CREATED", "stripe", { eventId: event.id, orderNumber }, "CRITICAL", requestId);
      break;
    }
    default:
      recordAuditEvent("WEBHOOK_UNHANDLED_TYPE", "stripe", { eventId: event.id, type: event.type }, "INFO", requestId);
      break;
  }
}

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed", requestId);
  }

  // Optional defense-in-depth IP allowlist (never replaces HMAC signature check)
  const allowlistRaw = (process.env.STRIPE_WEBHOOK_ALLOWED_IPS || "").trim();
  if (allowlistRaw) {
    const allowedIps = new Set(allowlistRaw.split(",").map((s) => s.trim()).filter(Boolean));
    const sourceIp = getClientIp(req);
    if (!allowedIps.has(sourceIp)) {
      recordAuditEvent("WEBHOOK_IP_REJECTED", "stripe", { ip: sourceIp }, "CRITICAL", requestId);
      return sendSafeError(res, 403, "Source IP not allowlisted for webhooks.", requestId);
    }
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "stripe_webhook",
    max: 120,
    windowSeconds: 60,
    message: "Webhook rate limit exceeded."
  });
  if (!rate.allowed) return;

  // Support secret rotation via comma-separated STRIPE_WEBHOOK_SECRET or STRIPE_WEBHOOK_SECRET_PREVIOUS
  const secrets = [
    ...(process.env.STRIPE_WEBHOOK_SECRET || "").split(","),
    ...(process.env.STRIPE_WEBHOOK_SECRET_PREVIOUS || "").split(",")
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  if (secrets.length === 0) {
    return sendSafeError(res, 503, "Stripe webhook secrets are not configured yet.", requestId);
  }

  const signature = req.headers?.["stripe-signature"];
  if (!signature || typeof signature !== "string") {
    recordAuditEvent("WEBHOOK_SIGNATURE_MISSING", "stripe", {}, "WARNING", requestId);
    return sendSafeError(res, 400, "Missing stripe-signature header.", requestId);
  }

  const rawBodyBuffer = await readRawBody(req);
  const sigCheck = verifyRawWebhookSignature(rawBodyBuffer, signature, secrets, 300);
  if (!sigCheck.valid) {
    recordAuditEvent("WEBHOOK_SIGNATURE_INVALID", "stripe", { reason: sigCheck.reason }, "CRITICAL", requestId);
    return sendSafeError(res, 400, "Invalid or expired webhook signature.", requestId);
  }

  let event;
  try {
    event = JSON.parse(rawBodyBuffer.toString("utf8"));
  } catch {
    return sendSafeError(res, 400, "Invalid JSON webhook payload.", requestId);
  }

  const eventValidation = validateSchema(event, WEBHOOK_EVENT_SCHEMA, "webhookEvent");
  if (!eventValidation.valid) {
    return sendSafeError(res, 400, "Invalid webhook event payload.", requestId);
  }

  // Durable persistence BEFORE side effects; only return 500 if persistence fails
  const durable = await persistWebhookEventDurable(event, rawBodyBuffer);
  if (durable.error) {
    recordAuditEvent("WEBHOOK_PERSISTENCE_FAILED", "stripe", { eventId: event.id, reason: durable.reason }, "ERROR", requestId);
    return sendSafeError(res, 500, "Durable webhook persistence failure.", requestId);
  }
  if (durable.duplicate) {
    recordAuditEvent("WEBHOOK_DUPLICATE_IGNORED", "stripe", { eventId: event.id, type: event.type }, "INFO", requestId);
    return res.status(200).json({ received: true, duplicate: true });
  }

  try {
    await processWebhookEventAsync(event, requestId);
    return res.status(200).json({ received: true, eventId: event.id });
  } catch (err) {
    recordAuditEvent("WEBHOOK_WORKER_ERROR", "stripe", { eventId: event.id, message: err.message }, "ERROR", requestId);
    // Durable event was persisted cleanly; log failure for worker retry instead of losing event
    return res.status(202).json({ received: true, queued: true });
  }
}
