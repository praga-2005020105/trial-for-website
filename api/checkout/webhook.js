/**
 * @license
 * MY STICKERZ ENSEIGNE — Hardened Stripe Webhook Receiver
 * Endpoint: POST /api/checkout/webhook
 * Features:
 * - Verifies cryptographic `stripe-signature` on the raw body
 * - Rejects stale replays and deduplicates event IDs (idempotent)
 * - Drives explicit order payment state machine transitions
 */

import Stripe from "stripe";
import { enforceRateLimit } from "../_lib/route-guard.js";
import { getOrCreateRequestId, validateSchema, sendSafeError, fetchWithTimeoutRetry } from "../_lib/http.js";
import { claimWebhookEvent, updateOrderPaymentState, recordAuditEvent } from "../_lib/commerce.js";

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

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed", requestId);
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "stripe_webhook",
    max: 120,
    windowSeconds: 60,
    message: "Webhook rate limit exceeded."
  });
  if (!rate.allowed) return;

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || "";
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";

  if (!stripeSecretKey || !webhookSecret) {
    return sendSafeError(res, 503, "Stripe webhook secrets are not configured yet.", requestId);
  }

  const stripe = new Stripe(stripeSecretKey);
  const signature = req.headers?.["stripe-signature"];

  if (!signature || typeof signature !== "string") {
    recordAuditEvent("WEBHOOK_SIGNATURE_MISSING", "stripe", {}, "WARNING", requestId);
    return sendSafeError(res, 400, "Missing stripe-signature header.", requestId);
  }

  let event;
  try {
    const rawBody = await readRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    recordAuditEvent("WEBHOOK_SIGNATURE_INVALID", "stripe", { reason: err.message }, "CRITICAL", requestId);
    return sendSafeError(res, 400, "Invalid webhook signature.", requestId);
  }

  const eventValidation = validateSchema(event, WEBHOOK_EVENT_SCHEMA, "webhookEvent");
  if (!eventValidation.valid) {
    return sendSafeError(res, 400, "Invalid webhook event payload.", requestId);
  }

  // Idempotency & replay attack check
  const claim = claimWebhookEvent(event.id, event.created, 300);
  if (!claim.accepted) {
    if (claim.duplicate) {
      recordAuditEvent("WEBHOOK_DUPLICATE_IGNORED", "stripe", { eventId: event.id, type: event.type }, "INFO", requestId);
      return res.status(200).json({ received: true, duplicate: true });
    }
    recordAuditEvent("WEBHOOK_REPLAY_REJECTED", "stripe", { eventId: event.id, reason: claim.reason }, "WARNING", requestId);
    return sendSafeError(res, 400, "Stale or invalid webhook event.", requestId);
  }

  try {
    const obj = event.data?.object || {};
    const orderNumber = obj.metadata?.orderNumber || null;

    switch (event.type) {
      case "payment_intent.succeeded": {
        if (orderNumber) {
          updateOrderPaymentState(orderNumber, "paid", { paymentIntentId: obj.id });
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
          updateOrderPaymentState(orderNumber, "refunded");
          await syncOrderPaymentToSupabase(orderNumber, "refunded", "Refunded");
        }
        recordAuditEvent("WEBHOOK_CHARGE_REFUNDED", "stripe", { eventId: event.id, orderNumber, amountRefundedCents: obj.amount_refunded }, "INFO", requestId);
        break;
      }
      case "charge.dispute.created": {
        if (orderNumber) {
          updateOrderPaymentState(orderNumber, "chargeback");
          await syncOrderPaymentToSupabase(orderNumber, "chargeback");
        }
        recordAuditEvent("WEBHOOK_CHARGEBACK_CREATED", "stripe", { eventId: event.id, orderNumber }, "CRITICAL", requestId);
        break;
      }
      default:
        recordAuditEvent("WEBHOOK_UNHANDLED_TYPE", "stripe", { eventId: event.id, type: event.type }, "INFO", requestId);
        break;
    }

    return res.status(200).json({ received: true, eventId: event.id });
  } catch (err) {
    recordAuditEvent("WEBHOOK_PROCESSING_ERROR", "stripe", { eventId: event?.id, message: err.message }, "ERROR", requestId);
    return sendSafeError(res, 500, "Webhook processing error.", requestId);
  }
}
