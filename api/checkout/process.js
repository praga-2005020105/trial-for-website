/**
 * @license
 * MY STICKERZ ENSEIGNE — Hardened Stripe PaymentIntent Serverless Handler
 * Endpoint: POST /api/checkout/process
 */

import Stripe from "stripe";
import { applyProductionCors, enforceRateLimit, getClientIp } from "../_lib/route-guard.js";
import {
  getOrCreateRequestId,
  validateSchema,
  sendSafeError,
  fetchWithTimeoutRetry
} from "../_lib/http.js";
import {
  ACTIVE_POLICY_VERSION,
  computeAuthoritativePricing,
  reserveCouponAtomic,
  releaseCouponLocal,
  reserveStockAtomic,
  releaseStockLocal,
  reserveIdempotencyKey,
  completeIdempotencyKey,
  clearIdempotencyKey,
  saveOrderRecord,
  getOrderRecord,
  updateOrderPaymentState,
  runFulfillmentWorkerOnce,
  checkOrderVelocity,
  recordVelocityEvent,
  recordDisputeEvidence,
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
    policyAccepted: { type: "boolean" },
    policyVersion: { type: "string", maxLength: 40 },
    captchaToken: { type: "string", maxLength: 2048 },
    billingCountry: { type: "string", maxLength: 80 },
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
        postcode: { type: "string", maxLength: 30 },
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

async function verifyCaptchaIfConfigured(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY || process.env.CAPTCHA_SECRET_KEY || "";
  if (!secret) return { ok: true };
  if (!token || typeof token !== "string") {
    return { ok: false, error: "Bot verification check required. Please refresh and try again." };
  }
  try {
    const res = await fetchWithTimeoutRetry(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token, remoteip: ip || "" })
      },
      { timeoutMs: 4000, retries: 1 }
    );
    const data = await res.json().catch(() => ({}));
    return data.success ? { ok: true } : { ok: false, error: "Bot verification failed." };
  } catch {
    return { ok: false, error: "Unable to verify security challenge. Please retry." };
  }
}

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed. Please submit via POST.", requestId);
  }

  // Per-IP & per-device/session rate limiting
  const ipRate = await enforceRateLimit(req, res, {
    prefix: "checkout_process_ip",
    max: 15,
    windowSeconds: 600,
    message: "Too many checkout attempts. Please wait a few minutes before retrying."
  });
  if (!ipRate.allowed) return;

  const deviceHeader = req.headers?.["x-device-id"];
  if (typeof deviceHeader === "string" && deviceHeader.trim()) {
    const devRate = await enforceRateLimit(req, res, {
      prefix: "checkout_process_dev",
      identifier: `dev:${deviceHeader.trim().slice(0, 64)}`,
      max: 15,
      windowSeconds: 600,
      message: "Too many checkout attempts from this device."
    });
    if (!devRate.allowed) return;
  }

  try {
    const rawBody = req.body || {};
    const clientIp = getClientIp(req);

    // Explicitly verify 3DS PaymentIntent completion (respects webhook-first truth if already paid)
    if (rawBody.action === "verify_intent") {
      const paymentIntentId = String(rawBody.paymentIntentId || "").trim();
      const orderNum = String(rawBody.orderNumber || "").trim();

      const existingOrder = orderNum ? getOrderRecord(orderNum) : null;
      if (existingOrder && existingOrder.paymentStatus === "paid") {
        return res.status(200).json({
          success: true,
          orderNumber: existingOrder.orderNumber,
          paymentIntentId: existingOrder.paymentIntentId || paymentIntentId,
          verifiedTotal: existingOrder.total,
          paymentStatus: "paid",
          message: "Payment already verified via signed webhook."
        });
      }

      if (!stripe || !paymentIntentId) {
        return sendSafeError(res, 400, "Missing Stripe PaymentIntent verification reference.", requestId);
      }

      try {
        const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
        const targetOrderNum = intent.metadata?.orderNumber || orderNum;

        if (intent.status === "succeeded") {
          if (targetOrderNum && getOrderRecord(targetOrderNum)) {
            updateOrderPaymentState(targetOrderNum, "paid", {
              paymentIntentId: intent.id,
              chargeId: intent.latest_charge,
              capturedAmountCents: intent.amount_received || intent.amount
            });
            runFulfillmentWorkerOnce(targetOrderNum, intent.id);
            recordDisputeEvidence(targetOrderNum, {
              threeDSStatus: "challenge_completed",
              riskStatus: "verified"
            });
          }
          recordAuditEvent("PAYMENT_3DS_VERIFIED", intent.receipt_email || "customer", { orderNumber: targetOrderNum, paymentIntentId: intent.id }, "INFO", requestId);
          return res.status(200).json({
            success: true,
            orderNumber: targetOrderNum,
            paymentIntentId: intent.id,
            chargeId: intent.latest_charge,
            paymentStatus: "paid",
            message: "Payment verified after 3D Secure authentication."
          });
        }
        return res.status(402).json({
          success: false,
          outcome: intent.status,
          error: "3D Secure authentication did not complete. Please retry or use another card."
        });
      } catch (verifyErr) {
        recordAuditEvent("STRIPE_3DS_VERIFY_FAILED", "system", { reason: verifyErr.message }, "WARNING", requestId);
        return sendSafeError(res, 402, "3D Secure payment verification failed.", requestId);
      }
    }

    // Schema allowlist validation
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

    // Velocity & CAPTCHA checks
    const velocity = checkOrderVelocity(clientIp, email);
    if (!velocity.allowed) {
      recordAuditEvent("FRAUD_VELOCITY_BLOCK", email, { reason: velocity.reason, ip: clientIp }, "CRITICAL", requestId);
      return sendSafeError(res, 429, "Checkout temporarily paused due to unusual activity. Please contact our workshop.", requestId);
    }

    const captcha = await verifyCaptchaIfConfigured(data.captchaToken, clientIp);
    if (!captcha.ok) {
      return sendSafeError(res, 403, captcha.error, requestId);
    }

    // Idempotency key enforcement (derived from client header/key or order number)
    const headerKey = req.headers?.["idempotency-key"] || req.headers?.["Idempotency-Key"];
    const idempotencyKey =
      (typeof headerKey === "string" && headerKey.trim()) ||
      data.idempotencyKey ||
      null;

    const idemScopeKey = idempotencyKey ? `checkout:${email}:${idempotencyKey}` : null;
    if (idemScopeKey) {
      const idem = reserveIdempotencyKey(idemScopeKey);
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

    // 1. Zero-Trust Integer-Cent Pricing Verification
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

    // 2. Single-Use Coupon Atomic Reservation
    const couponRes = await reserveCouponAtomic(data.couponCode, email, pricing.subtotalCents);
    if (!couponRes.ok) {
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
      return res.status(couponRes.conflict ? 409 : 400).json({
        success: false,
        stayOnPage: true,
        error: couponRes.error,
        requestId
      });
    }

    // 3. Atomic Stock Reservation
    const stockResult = await reserveStockAtomic(data.items);
    if (!stockResult.ok) {
      releaseCouponLocal(couponRes.reservedKey);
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

    const shippingCountry = String(data.customer.country || "France").trim();
    const billingCountry = String(data.billingCountry || shippingCountry).trim();
    const countryMismatch = Boolean(billingCountry && shippingCountry && billingCountry.toLowerCase() !== shippingCountry.toLowerCase());

    recordDisputeEvidence(orderNumber, {
      customerEmail: email,
      ipAddress: clientIp,
      userAgent: String(req.headers?.["user-agent"] || "").slice(0, 180),
      policyVersion: data.policyVersion || ACTIVE_POLICY_VERSION,
      termsAcceptedAt: new Date().toISOString(),
      billingCountry,
      shippingCountry,
      countryMismatch,
      threeDSStatus: data.payment === "card" ? "pending_or_frictionless" : "not_applicable",
      riskStatus: countryMismatch ? "country_mismatch_review" : "normal"
    });
    recordVelocityEvent(clientIp, email, "order");

    const rollbackReservations = () => {
      releaseStockLocal(stockResult.reserved);
      releaseCouponLocal(couponRes.reservedKey);
      if (idemScopeKey) clearIdempotencyKey(idemScopeKey);
    };

    const respondSuccess = (statusCode, payload) => {
      if (idemScopeKey) completeIdempotencyKey(idemScopeKey, statusCode, payload);
      return res.status(statusCode).json(payload);
    };

    // 4. Direct Workshop Order (WhatsApp) or In-Store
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
        countryMismatch,
        message: "Order placed for direct workshop confirmation."
      });
    }

    // 5. PayPal simulated test mode (never marks paid without gateway confirmation)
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

    // 6. Real Stripe PaymentIntent Processing (with full 3DS2 context & derived idempotency)
    if (stripe) {
      if (!data.paymentMethodId && !data.stripeToken) {
        rollbackReservations();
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
          shipping: {
            name: `${data.customer.firstName || ""} ${data.customer.lastName || ""}`.trim() || "Client",
            phone: data.customer.phone || undefined,
            address: {
              line1: data.customer.address || "Atelier",
              city: data.customer.city || "",
              postal_code: data.customer.postcode || "",
              country: shippingCountry.length === 2 ? shippingCountry.toUpperCase() : "FR"
            }
          },
          metadata: {
            orderNumber,
            policyVersion: ACTIVE_POLICY_VERSION,
            countryMismatch: String(countryMismatch),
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

        const stableStripeKey = idempotencyKey ? `pi_${idempotencyKey}` : `pi_${orderNumber}`;
        const paymentIntent = await stripe.paymentIntents.create(intentParams, { idempotencyKey: stableStripeKey });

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
          recordDisputeEvidence(orderNumber, { threeDSStatus: "challenge_required" });
          return respondSuccess(200, {
            success: false,
            requiresAction: true,
            outcome: "challenge_required",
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
            capturedAmountCents: paymentIntent.amount_received || amountInCents,
            paymentStatus: "paid",
            status: "Pending BAT",
            createdAt: new Date().toISOString()
          });
          runFulfillmentWorkerOnce(orderNumber, paymentIntent.id);
          recordDisputeEvidence(orderNumber, { threeDSStatus: "frictionless_authenticated", riskStatus: "normal" });
          recordAuditEvent("PAYMENT_CAPTURED", email, { orderNumber, totalCents: amountInCents, paymentIntentId: paymentIntent.id }, "INFO", requestId);
          return respondSuccess(200, {
            success: true,
            outcome: "frictionless_success",
            orderNumber,
            verifiedTotal: finalAmount,
            verifiedTotalCents: amountInCents,
            paymentIntentId: paymentIntent.id,
            chargeId: paymentIntent.latest_charge,
            paymentStatus: "paid",
            message: "Payment captured successfully via Stripe."
          });
        }

        rollbackReservations();
        recordVelocityEvent(clientIp, email, "decline");
        return sendSafeError(res, 402, "Payment could not be completed by your bank. Please retry or use another card.", requestId);
      } catch (stripeErr) {
        rollbackReservations();
        recordVelocityEvent(clientIp, email, "decline");
        recordAuditEvent("STRIPE_CHARGE_FAILED", email, { orderNumber, code: stripeErr.code || "card_error" }, "WARNING", requestId);
        return sendSafeError(res, 402, "Card payment was declined. Please check your details or try another card.", requestId);
      }
    }

    // 7. Fail-Closed in Production when STRIPE_SECRET_KEY is not configured
    const isProduction = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
    if (isProduction) {
      rollbackReservations();
      return res.status(503).json({
        success: false,
        stayOnPage: true,
        outcome: "unavailable",
        paymentNotConfigured: true,
        error: "Online card checkout is pending Stripe activation. No payment was taken — please select 'Direct Workshop Order (WhatsApp)' to confirm your order safely.",
        requestId
      });
    }

    // 8. Local Non-Production Test Failure Simulation
    if (data.cardNumber && data.cardNumber.endsWith("0002")) {
      rollbackReservations();
      recordVelocityEvent(clientIp, email, "decline");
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
