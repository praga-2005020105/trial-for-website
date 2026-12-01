/**
 * @license
 * MY STICKERZ ENSEIGNE — Stripe Webhook Receiver
 * Endpoint: POST /api/checkout/webhook
 * Features:
 * - Verifies cryptographic `stripe-signature` using STRIPE_WEBHOOK_SECRET
 * - Handles asynchronous 3DS, card capture, failure, and refund notifications
 */

import Stripe from "stripe";

export const config = {
  api: {
    bodyParser: false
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

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || "";
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";

  if (!stripeSecretKey || !webhookSecret) {
    return res.status(503).json({ error: "Stripe webhook secrets are not configured yet." });
  }

  const stripe = new Stripe(stripeSecretKey);
  const signature = req.headers["stripe-signature"];

  if (!signature) {
    return res.status(400).json({ error: "Missing stripe-signature header." });
  }

  let event;
  try {
    const rawBody = await readRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("[STRIPE WEBHOOK SIGNATURE ERROR]", err.message);
    return res.status(400).json({ error: "Invalid webhook signature." });
  }

  try {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object;
        console.log(`[STRIPE WEBHOOK] Payment succeeded: ${pi.id} (Order: ${pi.metadata?.orderNumber || "N/A"}, Amount: €${(pi.amount_received / 100).toFixed(2)})`);
        break;
      }
      case "payment_intent.payment_failed": {
        const pi = event.data.object;
        console.warn(`[STRIPE WEBHOOK] Payment failed: ${pi.id} (Order: ${pi.metadata?.orderNumber || "N/A"}, Reason: ${pi.last_payment_error?.message || "Unknown"})`);
        break;
      }
      case "charge.refunded": {
        const charge = event.data.object;
        console.log(`[STRIPE WEBHOOK] Charge refunded: ${charge.id} (€${(charge.amount_refunded / 100).toFixed(2)})`);
        break;
      }
      default:
        break;
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error("[STRIPE WEBHOOK HANDLER ERROR]", err);
    return res.status(500).json({ error: "Webhook processing error." });
  }
}
