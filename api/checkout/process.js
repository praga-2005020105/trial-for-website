/**
 * @license
 * MY STICKERZ ENSEIGNE — Hardened Stripe PaymentIntent Serverless Handler
 * Endpoint: POST /api/checkout/process
 * Features:
 * - Stripe PaymentIntents with 3D Secure (SCA) support in Euros (€)
 * - Fail-closed in production when live Stripe keys are not configured
 * - Server-side pricing verification (authoritative subtotal, shipping, 20% TVA)
 * - Origin lockdown & per-IP rate limiting for serverless protection
 */

import Stripe from "stripe";

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || "";
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

// In-memory serverless rate limiter (max 15 attempts per 10 minutes per IP)
const checkoutAttempts = new Map();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 15;

function checkCheckoutRateLimit(req) {
  const forwarded = req.headers["x-forwarded-for"] || "";
  const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
    req.socket?.remoteAddress ||
    "unknown";

  const now = Date.now();
  const record = checkoutAttempts.get(ip);

  if (!record || now - record.windowStart > RATE_WINDOW_MS) {
    checkoutAttempts.set(ip, { windowStart: now, count: 1 });
    // Prevent unbounded map growth across warm invocations
    if (checkoutAttempts.size > 2000) {
      for (const [k, v] of checkoutAttempts.entries()) {
        if (now - v.windowStart > RATE_WINDOW_MS) checkoutAttempts.delete(k);
      }
    }
    return { allowed: true };
  }

  record.count += 1;
  if (record.count > RATE_MAX_REQUESTS) {
    return { allowed: false };
  }
  return { allowed: true };
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin or server call without Origin header

  const host = req.headers.host || "";
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "mystickerzenseigne.com" ||
      hostname.endsWith(".mystickerzenseigne.com") ||
      hostname === "mystickerzenseigne.netlify.app" ||
      hostname.endsWith(".vercel.app")
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// Base catalogue pricing table (EUR HT)
const CATALOG_BASE_PRICES = {
  "neon-signs": 350,
  "business-signs": 100,
  "aluminium-facades": 175,
  "pvc-cut-letters": 100,
  "lettres-3d-lumineuses": 365,
  "lettres-3d-retro-halo": 390,
  "lettres-3d-lateral": 390,
  "lettres-3d-plateau-acp": 600,
  "caisson-lumineux": 460,
  "enseigne-drapeau": 850,
  "vehicle-wrapping": 750,
  "vehicle-lettering-graphics": 350,
  "3d-raised-letters": 180,
  "acrylic-signs-displays": 129,
  "retractable-awnings": 299,
  "suspended-ceilings": 399,
  "adhesive-stickers": 29,
  "wall-stickers": 49
};

/**
 * Recalculate and verify cart subtotal, shipping, TVA (20%), and total.
 * Always enforces server-computed totals to guard against client tampering.
 */
function verifyOrderPricing(items, clientTotal) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      isValid: false,
      error: "Cart is empty or exceeds item limits.",
      subtotal: 0,
      shipping: 0,
      tva: 0,
      verifiedTotal: 0,
      finalTotal: 0
    };
  }

  let subtotal = 0;
  for (const item of items) {
    const qty = Math.min(1000, Math.max(1, parseInt(item?.quantity || 1, 10) || 1));
    let price = Number(item?.price);
    if (!Number.isFinite(price) || price < 0) price = 0;

    const isCustom = Boolean(
      item?.customSize ||
      item?.isCustom ||
      item?.customizer ||
      item?.customText ||
      item?.text ||
      (item?.options && Object.keys(item.options).length > 0)
    );

    if (item?.id && CATALOG_BASE_PRICES[item.id] && !isCustom) {
      if (price < CATALOG_BASE_PRICES[item.id]) {
        price = CATALOG_BASE_PRICES[item.id];
      }
    }

    // Minimum product baseline: custom signage requires at least €10 workshop minimum
    if (price < 10) {
      price = 10;
    }

    subtotal += price * qty;
  }

  const shipping = subtotal > 0 ? 10 : 0;
  const tva = (subtotal + shipping) * 0.20;
  const verifiedTotal = Number((subtotal + shipping + tva).toFixed(2));

  const cTotal = Number(clientTotal) || 0;
  const isSevereUnderpayment = cTotal > 0 && (verifiedTotal - cTotal) > 1.00;

  return {
    isValid: !isSevereUnderpayment,
    subtotal: Number(subtotal.toFixed(2)),
    shipping,
    tva: Number(tva.toFixed(2)),
    verifiedTotal,
    finalTotal: verifiedTotal
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      success: false,
      error: "Method not allowed. Please submit via POST."
    });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({
      success: false,
      stayOnPage: true,
      error: "Origin not permitted for checkout requests."
    });
  }

  const rate = checkCheckoutRateLimit(req);
  if (!rate.allowed) {
    return res.status(429).json({
      success: false,
      stayOnPage: true,
      error: "Too many checkout attempts. Please wait a few minutes before retrying."
    });
  }

  try {
    const {
      action,
      customer,
      items,
      total,
      payment,
      paymentMethodId,
      paymentIntentId,
      stripeToken,
      cardNumber
    } = req.body || {};

    // 1. Validate customer email format
    const email = typeof customer?.email === "string" ? customer.email.trim().toLowerCase() : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        stayOnPage: true,
        error: "Please enter a valid customer email address."
      });
    }

    // 2. Confirm 3D Secure PaymentIntent completion after client handleNextAction
    if (action === "verify_intent") {
      if (!stripe || !paymentIntentId) {
        return res.status(400).json({
          success: false,
          error: "Missing Stripe PaymentIntent verification reference."
        });
      }

      try {
        const intent = await stripe.paymentIntents.retrieve(String(paymentIntentId));
        if (intent.status === "succeeded") {
          return res.status(200).json({
            success: true,
            orderNumber: intent.metadata?.orderNumber || ("ORD-" + Date.now().toString(36).toUpperCase()),
            paymentIntentId: intent.id,
            chargeId: intent.latest_charge,
            message: "Payment verified after 3D Secure authentication."
          });
        }
        return res.status(402).json({
          success: false,
          error: `3D Secure authentication did not complete (status: ${intent.status}). Please retry or use another card.`
        });
      } catch (verifyErr) {
        console.error("[STRIPE 3DS VERIFY ERROR]", verifyErr.message);
        return res.status(402).json({
          success: false,
          error: verifyErr.message || "3D Secure payment verification failed."
        });
      }
    }

    // 3. Server-side price calculation & integrity verification
    const pricing = verifyOrderPricing(items, total);
    if (!pricing.isValid) {
      console.warn(`[SECURITY ALERT] Price mismatch detected for ${email}: submitted €${total}, verified €${pricing.verifiedTotal}`);
      return res.status(400).json({
        success: false,
        stayOnPage: true,
        error: "Price verification failed. The submitted order total does not match your cart items. Please refresh and try again."
      });
    }

    const orderNumber = "ORD-" + Date.now().toString(36).toUpperCase();
    const finalAmount = pricing.finalTotal;
    const amountInCents = Math.round(finalAmount * 100);

    // 4. Direct Workshop Order (WhatsApp) or In-Store
    if (payment === "whatsapp" || payment === "store") {
      return res.status(200).json({
        success: true,
        orderNumber,
        verifiedTotal: finalAmount,
        status: "Pending BAT",
        message: "Order placed for direct workshop confirmation."
      });
    }

    // 5. Block unimplemented PayPal gateway cleanly
    if (payment === "paypal") {
      return res.status(503).json({
        success: false,
        stayOnPage: true,
        error: "PayPal online checkout is not yet activated. Please choose Credit / Debit Card or Direct Workshop Order (WhatsApp)."
      });
    }

    // 6. Real Stripe PaymentIntent Processing (with 3D Secure / SCA support)
    if (stripe) {
      if (!paymentMethodId && !stripeToken) {
        return res.status(400).json({
          success: false,
          stayOnPage: true,
          error: "Missing encrypted payment token from Stripe. Please re-enter your card details."
        });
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
            customerName: `${customer.firstName || ""} ${customer.lastName || ""}`.trim().slice(0, 100),
            customerPhone: String(customer.phone || "").slice(0, 40),
            itemCount: String(Array.isArray(items) ? items.length : 1)
          }
        };

        if (paymentMethodId) {
          intentParams.payment_method = String(paymentMethodId);
        } else if (stripeToken) {
          intentParams.payment_method_data = {
            type: "card",
            card: { token: String(stripeToken) }
          };
        }

        const paymentIntent = await stripe.paymentIntents.create(intentParams);

        if (paymentIntent.status === "requires_action" || paymentIntent.status === "requires_confirmation") {
          return res.status(200).json({
            success: false,
            requiresAction: true,
            clientSecret: paymentIntent.client_secret,
            paymentIntentId: paymentIntent.id,
            orderNumber
          });
        }

        if (paymentIntent.status === "succeeded") {
          return res.status(200).json({
            success: true,
            orderNumber,
            verifiedTotal: finalAmount,
            paymentIntentId: paymentIntent.id,
            chargeId: paymentIntent.latest_charge,
            message: "Payment captured successfully via Stripe."
          });
        }

        return res.status(402).json({
          success: false,
          error: "Payment could not be completed by your bank. Please retry or use another card."
        });
      } catch (stripeErr) {
        console.error("[STRIPE ERROR]", stripeErr.message);
        return res.status(402).json({
          success: false,
          error: stripeErr.message || "Card declined by issuing bank."
        });
      }
    }

    // 7. Fail-Closed in Production when STRIPE_SECRET_KEY is not configured
    const isProduction = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
    if (isProduction) {
      return res.status(503).json({
        success: false,
        stayOnPage: true,
        paymentNotConfigured: true,
        error: "Online card checkout is pending Stripe activation. No payment was taken — please select 'Direct Workshop Order (WhatsApp)' to confirm your order safely."
      });
    }

    // 8. Local Non-Production Test Failure Simulation
    if (cardNumber && String(cardNumber).endsWith("0002")) {
      return res.status(402).json({
        success: false,
        error: "Transaction declined (Test Failure Simulation)."
      });
    }

    // Local development mock fallback (only outside production)
    return res.status(200).json({
      success: true,
      orderNumber,
      verifiedTotal: finalAmount,
      testMode: true,
      message: "Order authorized in local development mode (STRIPE_SECRET_KEY not set)."
    });
  } catch (error) {
    console.error("[CHECKOUT PROCESS ERROR]", error);
    return res.status(500).json({
      success: false,
      stayOnPage: true,
      error: "An unexpected error occurred while securing your payment. Please try again."
    });
  }
}
