/**
 * @license
 * MY STICKERZ ENSEIGNE — Hardened Stripe PaymentIntent Serverless Handler
 * Endpoint: POST /api/checkout/process
 */

import Stripe from "stripe";
import { applyProductionCors, enforceRateLimit } from "../_lib/route-guard.js";
import {
  getOrCreateRequestId,
  validateSchema,
  sendSafeError,
  fetchWithTimeoutRetry
} from "../_lib/http.js";
import {
  computeAuthoritativePricing,
  reserveStockAtomic,
  releaseStockLocal,
  reserveIdempotencyKey,
  completeIdempotencyKey,
  clearIdempotencyKey,
  saveOrderRecord,
  getOrderRecord,
  updateOrderPaymentState,
  recordAuditEvent
} from "../_lib/commerce.js";

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || "";
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey, { timeout: 8000, maxNetworkRetries: 2 }) : null;

const CHECKOUT_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["create", "verify_intent"], default: "create" },
    payment: { type: "string", enum: ["card", "paypal", "whatsapp", "store"], default: "card" },
    couponCode: { type: "string", maxLength: 40 },
    idempotencyKey: { type: "string", minLength: 8, maxLength: 128 },
    paymentMethodId: { type: "string", maxLength: 120 },
    paymentIntentId: { type: "string", maxLength: 120 },
    stripeToken: { type: "string", maxLength: 120 },
    orderNumber: { type: "string", maxLength: 64 },
    total: { type: "number", min: 0 },
    cardNumber: { type: "string", maxLength: 32 },
    simulateFailure: { type: "boolean" },
    paymentStatus: { type: "string", maxLength: 20 },
    customer: {
      type: "object",
      required: true,
      properties: {
        email: { type: "string", required: true, maxLength: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
        firstName: { type: "string", maxLength: 80 },
        lastName: { type: "string", maxLength: 80 },
        phone: { type: "string", maxLength: 40 },
        address: { type: "string", maxLength: 200 },
        city: { type: "string", maxLength: 100 },
        country: { type: "string", maxLength: 80 }
      }
    },
    items: {
      type: "array",
      minLength: 1,
      maxLength: 50,
      items: {
        type: "object",
        properties: {
          id: { type: "string", maxLength: 80 },
          name: { type: "string", maxLength: 160 },
          quantity: { type: "integer", min: 1, max: 1000, default: 1 },
          price: { type: "number", min: 0, max: 1000000 }
        }
      }
    }
  }
};

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed. Please submit via POST.", requestId);
  }

  // Per-IP rate limit
  const ipRate = await enforceRateLimit(req, res, {
    prefix: "checkout_process_ip",
    max: 15,
    windowSeconds: 600,
    message: "Too many checkout attempts. Please wait a few minutes before retrying."
  });
  if (!ipRate.allowed) return;

  try {
    const rawBody = req.body || {};

    // Verify 3DS PaymentIntent branch
    if (rawBody.action === "verify_intent") {
      const paymentIntentId = String(rawBody.paymentIntentId || "").trim();
      if (!stripe || !paymentIntentId) {
        return sendSafeError(res, 400, "Missing Stripe PaymentIntent verification reference.", requestId);
      }

      try {
        const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
        const orderNumber = intent.metadata?.orderNumber || String(rawBody.orderNumber || "");

        if (intent.status === "succeeded") {
          if (orderNumber && getOrderRecord(orderNumber)) {
            updateOrderPaymentState(orderNumber, "paid", {
              paymentIntentId: intent.id,
              chargeId: intent.latest_charge
            });
          }
          recordAuditEvent("PAYMENT_3DS_VERIFIED", intent.receipt_email || "customer", { orderNumber, paymentIntentId: intent.id }, "INFO", requestId);
          return res.status(200).json({
            success: true,
            orderNumber: orderNumber || "ORD-" + Date.now().toString(36).toUpperCase(),
            paymentIntentId: intent.id,
            chargeId: intent.latest_charge,
            paymentStatus: "paid",
            message: "Payment verified after 3D Secure authentication."
          });
        }
        return res.status(402).json({
          success: false,
          error: "3D Secure authentication did not complete. Please retry or use another card."
        });
      } catch (verifyErr) {
        recordAuditEvent("STRIPE_3DS_VERIFY_FAILED", "system", { reason: verifyErr.message }, "WARNING", requestId);
        return sendSafeError(res, 402, "3D Secure payment verification failed.", requestId);
      }
    }

    // Schema validation for order creation
    const validation = validateSchema(rawBody, CHECKOUT_SCHEMA, "checkout");
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        stayOnPage: true,
        error: validation.errors[0] || "Invalid checkout payload.",
        requestId
      });
    }

    const data = validation.value;
    const email = data.customer.email.toLowerCase();

    // Per-account/email rate limit
    const accountRate = await enforceRateLimit(req, res, {
      prefix: "checkout_process_acct",
      identifier: email,
      max: 10,
      windowSeconds: 600,
      message: "Too many checkout attempts for this account. Please wait a few minutes."
    });
    if (!accountRate.allowed) return;

    // Idempotency key enforcement
    const headerKey = req.headers?.["idempotency-key"] || req.headers?.["Idempotency-Key"];
    const idempotencyKey =
      (typeof headerKey === "string" && headerKey.trim()) ||
      data.idempotencyKey ||
      null;

    if (idempotencyKey) {
      const idem = reserveIdempotencyKey(`checkout:${email}:${idempotencyKey}`);
      if (!idem.acquired) {
        if (idem.existing?.status === "completed") {
          return res.status(idem.existing.statusCode).json({
            ...idem.existing.body,
            idempotentReplay: true
          });
        }
        return sendSafeError(res, 409, "A checkout request with this idempotency key is already in progress.", requestId);
      }
    }

    const idemScopeKey = idempotencyKey ? `checkout:${email}:${idempotencyKey}` : null;

    // 1. Server-side integer-cent pricing & coupon verification
    const pricing = computeAuthoritativePricing(data.items, data.total, data.couponCode);
    if (!pricing.isValid) {
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
      if (pricing.tampered) {
        recordAuditEvent("PRICE_TAMPERING_REJECTED", email, { submittedTotal: data.total, verifiedTotal: pricing.verifiedTotal }, "CRITICAL", requestId);
      }
      return res.status(400).json({
        success: false,
        stayOnPage: true,
        error: pricing.error || "Price verification failed.",
        requestId
      });
    }

    // 2. Atomic stock reservation (conditional decrement with automatic rollback on conflict)
    const stockResult = await reserveStockAtomic(data.items);
    if (!stockResult.ok) {
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
      recordAuditEvent("STOCK_CONFLICT", email, { conflictItemId: stockResult.conflictItemId }, "WARNING", requestId);
      return res.status(409).json({
        success: false,
        stayOnPage: true,
        outOfStock: true,
        conflictItemId: stockResult.conflictItemId,
        error: stockResult.error,
        requestId
      });
    }

    const orderNumber = data.orderNumber || "ORD-" + Date.now().toString(36).toUpperCase();
    const amountInCents = pricing.verifiedTotalCents;
    const finalAmount = pricing.verifiedTotal;

    const respondSuccess = (statusCode, payload) => {
      if (idemScopeKey) completeIdempotencyKey(idemScopeKey, statusCode, payload);
      return res.status(statusCode).json(payload);
    };

    // 3. Direct Workshop Order (WhatsApp) or In-Store
    if (data.payment === "whatsapp" || data.payment === "store") {
      saveOrderRecord({
        orderNumber,
        customer: data.customer,
        items: pricing.lineItems,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        shippingCents: pricing.shippingCents,
        tvaCents: pricing.tvaCents,
        totalCents: amountInCents,
        total: finalAmount,
        paymentMethod: data.payment,
        paymentStatus: "pending",
        status: "Pending BAT",
        createdAt: new Date().toISOString()
      });
      recordAuditEvent("ORDER_CREATED", email, { orderNumber, totalCents: amountInCents, method: data.payment }, "INFO", requestId);
      return respondSuccess(200, {
        success: true,
        orderNumber,
        verifiedTotal: finalAmount,
        verifiedTotalCents: amountInCents,
        paymentStatus: "pending",
        status: "Pending BAT",
        message: "Order placed for direct workshop confirmation."
      });
    }

    // 4. PayPal simulated test mode (never marks paid; awaits confirmation)
    if (data.payment === "paypal") {
      saveOrderRecord({
        orderNumber,
        customer: data.customer,
        items: pricing.lineItems,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        shippingCents: pricing.shippingCents,
        tvaCents: pricing.tvaCents,
        totalCents: amountInCents,
        total: finalAmount,
        paymentMethod: "paypal",
        paymentStatus: "pending",
        status: "Pending BAT",
        createdAt: new Date().toISOString()
      });
      recordAuditEvent("ORDER_CREATED_TEST_PAYPAL", email, { orderNumber, totalCents: amountInCents }, "INFO", requestId);
      return respondSuccess(200, {
        success: true,
        orderNumber,
        verifiedTotal: finalAmount,
        verifiedTotalCents: amountInCents,
        testMode: true,
        paymentStatus: "pending",
        status: "Pending BAT",
        message: "PayPal test order authorized cleanly."
      });
    }

    // 5. Real Stripe PaymentIntent Processing
    if (stripe) {
      if (!data.paymentMethodId && !data.stripeToken) {
        releaseStockLocal(stockResult.reserved);
        if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
        return sendSafeError(res, 400, "Missing encrypted payment token from Stripe. Please re-enter your card details.", requestId);
      }

      try {
        const intentParams = {
          amount: amountInCents > 50 ? amountInCents : 100,
          currency: "eur",
          payment_method_types: ["card"],
          confirm: true,
          description: `Commande ${orderNumber} — Atelier MY STICKERZ ENSEIGNE`,
          receipt_email: email,
          metadata: {
            orderNumber,
            customerName: `${data.customer.firstName || ""} ${data.customer.lastName || ""}`.trim().slice(0, 100),
            itemCount: String(pricing.lineItems.length)
          }
        };

        if (data.paymentMethodId) {
          intentParams.payment_method = data.paymentMethodId;
        } else if (data.stripeToken) {
          intentParams.payment_method_data = {
            type: "card",
            card: { token: data.stripeToken }
          };
        }

        const stripeOpts = idempotencyKey ? { idempotencyKey: `pi_${orderNumber}_${idempotencyKey}` } : undefined;
        const paymentIntent = await stripe.paymentIntents.create(intentParams, stripeOpts);

        if (paymentIntent.status === "requires_action" || paymentIntent.status === "requires_confirmation") {
          saveOrderRecord({
            orderNumber,
            customer: data.customer,
            items: pricing.lineItems,
            totalCents: amountInCents,
            total: finalAmount,
            paymentMethod: "card",
            paymentIntentId: paymentIntent.id,
            paymentStatus: "requires_action",
            status: "Pending BAT",
            createdAt: new Date().toISOString()
          });
          return respondSuccess(200, {
            success: false,
            requiresAction: true,
            clientSecret: paymentIntent.client_secret,
            paymentIntentId: paymentIntent.id,
            orderNumber
          });
        }

        if (paymentIntent.status === "succeeded") {
          saveOrderRecord({
            orderNumber,
            customer: data.customer,
            items: pricing.lineItems,
            totalCents: amountInCents,
            total: finalAmount,
            paymentMethod: "card",
            paymentIntentId: paymentIntent.id,
            chargeId: paymentIntent.latest_charge,
            paymentStatus: "paid",
            status: "Pending BAT",
            createdAt: new Date().toISOString()
          });
          recordAuditEvent("PAYMENT_CAPTURED", email, { orderNumber, totalCents: amountInCents, paymentIntentId: paymentIntent.id }, "INFO", requestId);
          return respondSuccess(200, {
            success: true,
            orderNumber,
            verifiedTotal: finalAmount,
            verifiedTotalCents: amountInCents,
            paymentIntentId: paymentIntent.id,
            chargeId: paymentIntent.latest_charge,
            paymentStatus: "paid",
            message: "Payment captured successfully via Stripe."
          });
        }

        releaseStockLocal(stockResult.reserved);
        if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
        return sendSafeError(res, 402, "Payment could not be completed by your bank. Please retry or use another card.", requestId);
      } catch (stripeErr) {
        releaseStockLocal(stockResult.reserved);
        if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
        recordAuditEvent("STRIPE_CHARGE_FAILED", email, { orderNumber, code: stripeErr.code || "card_error" }, "WARNING", requestId);
        return sendSafeError(res, 402, "Card payment was declined. Please check your details or try another card.", requestId);
      }
    }

    // 6. Fail-Closed in Production when STRIPE_SECRET_KEY is not configured
    const isProduction = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
    if (isProduction) {
      releaseStockLocal(stockResult.reserved);
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
      return res.status(503).json({
        success: false,
        stayOnPage: true,
        paymentNotConfigured: true,
        error: "Online card checkout is pending Stripe activation. No payment was taken — please select 'Direct Workshop Order (WhatsApp)' to confirm your order safely.",
        requestId
      });
    }

    // 7. Local Non-Production Test Failure Simulation
    if (data.cardNumber && data.cardNumber.endsWith("0002")) {
      releaseStockLocal(stockResult.reserved);
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
      return sendSafeError(res, 402, "Transaction declined (Test Failure Simulation).", requestId);
    }

    saveOrderRecord({
      orderNumber,
      customer: data.customer,
      items: pricing.lineItems,
      subtotalCents: pricing.subtotalCents,
      discountCents: pricing.discountCents,
      shippingCents: pricing.shippingCents,
      tvaCents: pricing.tvaCents,
      totalCents: amountInCents,
      total: finalAmount,
      paymentMethod: "card",
      paymentStatus: "pending",
      status: "Pending BAT",
      createdAt: new Date().toISOString()
    });
    recordAuditEvent("ORDER_CREATED_LOCAL_DEV", email, { orderNumber, totalCents: amountInCents }, "INFO", requestId);

    return respondSuccess(200, {
      success: true,
      orderNumber,
      verifiedTotal: finalAmount,
      verifiedTotalCents: amountInCents,
      testMode: true,
      paymentStatus: "pending",
      message: "Order authorized in local development mode (STRIPE_SECRET_KEY not set)."
    });
  } catch (error) {
    recordAuditEvent("CHECKOUT_UNHANDLED_ERROR", "system", { message: error.message }, "ERROR", requestId);
    return sendSafeError(res, 500, "An unexpected error occurred while securing your payment. Please try again.", requestId);
  }
}

export { fetchWithTimeoutRetry };
