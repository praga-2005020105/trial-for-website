/**
 * @license
 * MY STICKERZ ENSEIGNE — Authoritative Commerce, Pricing, Inventory & State Machine
 * Single source of truth for:
 * - Integer-cent (minor-unit) pricing, coupons, shipping, and 20% TVA
 * - Atomic conditional stock deduction & rollback
 * - Idempotency key deduplication & webhook replay protection
 * - Explicit order & payment state machines
 * - Structured audit trail for critical commerce & security events
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { logStructured, fetchWithTimeoutRetry } from "./http.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRODUCTS_JSON_PATH = path.resolve(__dirname, "../../data/products.json");

// Authoritative server-side catalog map: id -> { id, name, basePriceCents, defaultStock }
const CATALOG_MAP = new Map();
const INVENTORY_STOCK = new Map(); // id -> integer stock

function loadCatalogOnce() {
  if (CATALOG_MAP.size > 0) return;
  try {
    const raw = fs.readFileSync(PRODUCTS_JSON_PATH, "utf8");
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed.products || [];
    for (const p of list) {
      if (!p || !p.id) continue;
      const baseCents = Math.round(Number(p.price || 10) * 100);
      const stock = Number.isInteger(p.stock) ? p.stock : 1000;
      CATALOG_MAP.set(String(p.id), {
        id: String(p.id),
        name: p.name?.fr || p.name?.en || p.name || String(p.id),
        basePriceCents: Math.max(1000, baseCents)
      });
      INVENTORY_STOCK.set(String(p.id), stock);
    }
  } catch (err) {
    logStructured("ERROR", "CATALOG_LOAD_FAILED", { message: err.message });
  }
}

loadCatalogOnce();

export function getCatalogItem(productId) {
  loadCatalogOnce();
  return CATALOG_MAP.get(String(productId || "")) || null;
}

export function getStockLevel(productId) {
  loadCatalogOnce();
  return INVENTORY_STOCK.get(String(productId || "")) ?? 0;
}

export function setStockLevelForTest(productId, stockQty) {
  loadCatalogOnce();
  INVENTORY_STOCK.set(String(productId), Math.max(0, parseInt(stockQty, 10) || 0));
}

// Authoritative server-side coupon registry (never trust client-supplied discount amounts)
const COUPONS = {
  ATELIER10: { type: "percent", value: 10, minSubtotalCents: 10000, expiresAt: "2027-12-31T23:59:59Z" },
  PRO15: { type: "percent", value: 15, minSubtotalCents: 30000, expiresAt: "2027-12-31T23:59:59Z" },
  WELCOME20: { type: "fixed_cents", value: 2000, minSubtotalCents: 15000, expiresAt: "2027-12-31T23:59:59Z" }
};

export function validateCouponCode(code, subtotalCents) {
  if (!code || typeof code !== "string") {
    return { valid: false, discountCents: 0, reason: null };
  }
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { valid: false, discountCents: 0, reason: null };
  const coupon = COUPONS[normalized];
  if (!coupon) {
    return { valid: false, discountCents: 0, reason: "Invalid coupon code." };
  }
  if (Date.now() > Date.parse(coupon.expiresAt)) {
    return { valid: false, discountCents: 0, reason: "Coupon has expired." };
  }
  if (subtotalCents < coupon.minSubtotalCents) {
    return {
      valid: false,
      discountCents: 0,
      reason: `Minimum order of €${(coupon.minSubtotalCents / 100).toFixed(2)} required for this coupon.`
    };
  }
  const discountCents =
    coupon.type === "percent"
      ? Math.round((subtotalCents * coupon.value) / 100)
      : Math.min(subtotalCents, coupon.value);
  return { valid: true, code: normalized, discountCents, reason: null };
}

/**
 * Pure integer-cent pricing calculation.
 * Never trusts client totals; enforces catalog base prices and €10 minimum per custom item.
 */
export function computeAuthoritativePricing(items, clientTotal = null, couponCode = null) {
  loadCatalogOnce();

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      isValid: false,
      error: "Cart is empty or exceeds item limits.",
      subtotalCents: 0,
      discountCents: 0,
      shippingCents: 0,
      tvaCents: 0,
      verifiedTotalCents: 0,
      verifiedTotal: 0,
      lineItems: []
    };
  }

  let subtotalCents = 0;
  const lineItems = [];

  for (const rawItem of items) {
    const qty = Math.min(1000, Math.max(1, parseInt(rawItem?.quantity ?? 1, 10) || 1));
    const id = rawItem?.id ? String(rawItem.id).trim() : "";
    const catalogEntry = id ? CATALOG_MAP.get(id) : null;

    // Server catalog price floor in integer cents
    const minPriceCents = catalogEntry ? catalogEntry.basePriceCents : 1000;
    const submittedCents = Number.isFinite(Number(rawItem?.price))
      ? Math.round(Number(rawItem.price) * 100)
      : minPriceCents;

    // Custom-configured signage can have server-validated option surcharges >= basePriceCents,
    // never below the authoritative catalog base price.
    const unitPriceCents = Math.max(minPriceCents, submittedCents, 1000);
    const lineTotalCents = unitPriceCents * qty;
    subtotalCents += lineTotalCents;

    lineItems.push({
      id: id || "custom-signage",
      name: catalogEntry ? catalogEntry.name : String(rawItem?.name || "Custom Signage").slice(0, 120),
      quantity: qty,
      unitPriceCents,
      lineTotalCents
    });
  }

  let discountCents = 0;
  let appliedCoupon = null;
  if (couponCode) {
    const couponCheck = validateCouponCode(couponCode, subtotalCents);
    if (!couponCheck.valid) {
      return {
        isValid: false,
        error: couponCheck.reason || "Invalid coupon code.",
        subtotalCents,
        discountCents: 0,
        shippingCents: 0,
        tvaCents: 0,
        verifiedTotalCents: 0,
        verifiedTotal: 0,
        lineItems
      };
    }
    discountCents = couponCheck.discountCents;
    appliedCoupon = couponCheck.code;
  }

  const discountedSubtotalCents = Math.max(0, subtotalCents - discountCents);
  const shippingCents = discountedSubtotalCents > 0 ? 1000 : 0; // €10.00 flat shipping
  const taxableCents = discountedSubtotalCents + shippingCents;
  const tvaCents = Math.round((taxableCents * 20) / 100); // 20% French TVA
  const verifiedTotalCents = taxableCents + tvaCents;
  const verifiedTotal = verifiedTotalCents / 100;

  if (clientTotal !== null && clientTotal !== undefined && clientTotal !== "") {
    const clientTotalCents = Math.round(Number(clientTotal) * 100);
    if (Number.isFinite(clientTotalCents) && clientTotalCents > 0 && verifiedTotalCents - clientTotalCents > 100) {
      return {
        isValid: false,
        tampered: true,
        error: "Price verification failed. The submitted order total does not match your cart items.",
        subtotalCents,
        discountCents,
        shippingCents,
        tvaCents,
        verifiedTotalCents,
        verifiedTotal,
        appliedCoupon,
        lineItems
      };
    }
  }

  return {
    isValid: true,
    tampered: false,
    subtotalCents,
    discountCents,
    shippingCents,
    tvaCents,
    verifiedTotalCents,
    verifiedTotal,
    subtotal: subtotalCents / 100,
    shipping: shippingCents / 100,
    tva: tvaCents / 100,
    finalTotal: verifiedTotal,
    appliedCoupon,
    lineItems
  };
}

// ========================================================
// EXPLICIT ORDER & PAYMENT STATE MACHINE
// ========================================================
export const PAYMENT_TRANSITIONS = {
  pending: new Set(["requires_action", "paid", "failed"]),
  requires_action: new Set(["paid", "failed"]),
  paid: new Set(["refunded", "chargeback"]),
  failed: new Set(["pending", "requires_action"]),
  refunded: new Set([]),
  chargeback: new Set(["refunded"])
};

export const ORDER_TRANSITIONS = {
  "Pending BAT": new Set(["BAT Validated", "Production", "Cancelled", "Refunded"]),
  "BAT Validated": new Set(["Production", "Cancelled", "Refunded"]),
  Production: new Set(["Shipped", "Cancelled", "Refunded"]),
  Shipped: new Set(["Delivered", "Refunded"]),
  Delivered: new Set(["Refunded"]),
  Cancelled: new Set([]),
  Refunded: new Set([])
};

export function canTransitionPaymentStatus(fromStatus, toStatus) {
  if (fromStatus === toStatus) return true;
  const allowed = PAYMENT_TRANSITIONS[fromStatus];
  return Boolean(allowed && allowed.has(toStatus));
}

export function canTransitionOrderStatus(fromStatus, toStatus) {
  if (fromStatus === toStatus) return true;
  const allowed = ORDER_TRANSITIONS[fromStatus];
  return Boolean(allowed && allowed.has(toStatus));
}

// ========================================================
// ATOMIC INVENTORY RESERVATION & CONDITIONAL UPDATE
// ========================================================
/**
 * Atomically deducts stock for all items in an order.
 * If Supabase secret key is configured, calls Postgres RPC `deduct_product_stock`
 * (which executes UPDATE products SET stock = stock - qty WHERE id = $1 AND stock >= qty).
 * In local/memory mode, performs synchronous all-or-nothing check + deduction with rollback on conflict.
 */
export async function reserveStockAtomic(items) {
  loadCatalogOnce();
  const normalized = [];

  for (const item of items) {
    const id = item?.id ? String(item.id).trim() : "";
    if (!id || !CATALOG_MAP.has(id)) continue;
    const qty = Math.min(1000, Math.max(1, parseInt(item?.quantity ?? 1, 10) || 1));
    normalized.push({ id, qty });
  }

  // Optional Supabase atomic RPC when configured
  const sbUrl = process.env.VITE_SUPABASE_URL || "";
  const sbSecret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (sbUrl && sbSecret && process.env.ENABLE_SUPABASE_INVENTORY === "true") {
    const committed = [];
    try {
      for (const entry of normalized) {
        const res = await fetchWithTimeoutRetry(
          `${sbUrl}/rest/v1/rpc/deduct_product_stock`,
          {
            method: "POST",
            headers: {
              apikey: sbSecret,
              Authorization: `Bearer ${sbSecret}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ p_product_id: entry.id, p_qty: entry.qty })
          },
          { timeoutMs: 4000, retries: 1 }
        );
        if (!res.ok) {
          throw new Error(`INSUFFICIENT_STOCK:${entry.id}`);
        }
        const ok = await res.json();
        if (ok !== true) {
          throw new Error(`INSUFFICIENT_STOCK:${entry.id}`);
        }
        committed.push(entry);
      }
      return { ok: true, reserved: committed };
    } catch (err) {
      // Roll back any already-committed items in this batch
      for (const entry of committed) {
        await fetchWithTimeoutRetry(
          `${sbUrl}/rest/v1/rpc/release_product_stock`,
          {
            method: "POST",
            headers: {
              apikey: sbSecret,
              Authorization: `Bearer ${sbSecret}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ p_product_id: entry.id, p_qty: entry.qty })
          },
          { timeoutMs: 4000, retries: 1 }
        ).catch(() => {});
      }
      const conflictId = String(err.message || "").replace("INSUFFICIENT_STOCK:", "") || "item";
      return {
        ok: false,
        conflictItemId: conflictId,
        error: `Insufficient stock for ${conflictId}. Please adjust quantity and try again.`
      };
    }
  }

  // Synchronous atomic check-and-deduct in Node's single-threaded event loop (no await between check and write)
  for (const entry of normalized) {
    const available = INVENTORY_STOCK.get(entry.id) ?? 0;
    if (available < entry.qty) {
      return {
        ok: false,
        conflictItemId: entry.id,
        error: `Insufficient stock for ${entry.id} (available: ${available}, requested: ${entry.qty}).`
      };
    }
  }

  for (const entry of normalized) {
    INVENTORY_STOCK.set(entry.id, (INVENTORY_STOCK.get(entry.id) ?? 0) - entry.qty);
  }

  return { ok: true, reserved: normalized };
}

export function releaseStockLocal(reserved = []) {
  for (const entry of reserved) {
    if (!entry?.id || !entry?.qty) continue;
    INVENTORY_STOCK.set(entry.id, (INVENTORY_STOCK.get(entry.id) ?? 0) + entry.qty);
  }
}

// ========================================================
// IDEMPOTENCY KEYS & WEBHOOK REPLAY PROTECTION
// ========================================================
const idempotencyStore = new Map(); // key -> { status: 'in_flight'|'completed', statusCode, body, expiresAt }
const processedWebhookEvents = new Map(); // eventId -> expiresAt

export function getIdempotentResponse(key) {
  if (!key || typeof key !== "string") return null;
  const entry = idempotencyStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyStore.delete(key);
    return null;
  }
  return entry;
}

export function reserveIdempotencyKey(key, ttlMs = 24 * 60 * 60 * 1000) {
  if (!key || typeof key !== "string") return { acquired: true, existing: null };
  const existing = getIdempotentResponse(key);
  if (existing) {
    return { acquired: false, existing };
  }
  idempotencyStore.set(key, {
    status: "in_flight",
    statusCode: null,
    body: null,
    expiresAt: Date.now() + ttlMs
  });
  return { acquired: true, existing: null };
}

export function completeIdempotencyKey(key, statusCode, body, ttlMs = 24 * 60 * 60 * 1000) {
  if (!key || typeof key !== "string") return;
  idempotencyStore.set(key, {
    status: "completed",
    statusCode,
    body,
    expiresAt: Date.now() + ttlMs
  });
}

export function clearIdempotencyKey(key) {
  if (key) idempotencyStore.delete(key);
}

/**
 * Deduplicates webhook events by provider event ID and rejects stale replays (> 5 min old if created timestamp supplied).
 */
export function claimWebhookEvent(eventId, eventCreatedSec = null, maxAgeSeconds = 300) {
  if (!eventId || typeof eventId !== "string") {
    return { accepted: false, reason: "MISSING_EVENT_ID" };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (eventCreatedSec && Number.isFinite(Number(eventCreatedSec))) {
    if (nowSec - Number(eventCreatedSec) > maxAgeSeconds) {
      return { accepted: false, reason: "STALE_EVENT_REPLAY" };
    }
  }
  const existingExp = processedWebhookEvents.get(eventId);
  if (existingExp && existingExp > Date.now()) {
    return { accepted: false, duplicate: true, reason: "DUPLICATE_EVENT" };
  }
  processedWebhookEvents.set(eventId, Date.now() + 24 * 60 * 60 * 1000);
  return { accepted: true, duplicate: false };
}

// ========================================================
// AUTHORITATIVE ORDER RECORD STORE & AUDIT TRAIL
// ========================================================
const ordersStore = new Map(); // orderNumber -> orderRecord
const auditTrail = [];

export function recordAuditEvent(event, actor, details = {}, severity = "INFO", requestId = null) {
  const entry = {
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    severity,
    event,
    actor: actor || "system",
    requestId: requestId || undefined,
    details
  };
  auditTrail.unshift(entry);
  if (auditTrail.length > 500) auditTrail.length = 500;
  logStructured(severity, event, { actor: entry.actor, ...details }, requestId);
  return entry;
}

export function getAuditEvents(limit = 100) {
  return auditTrail.slice(0, limit);
}

export function saveOrderRecord(order) {
  if (!order?.orderNumber) return null;
  const record = {
    ...order,
    paymentStatus: order.paymentStatus || "pending",
    status: order.status || "Pending BAT",
    updatedAt: new Date().toISOString()
  };
  ordersStore.set(record.orderNumber, record);
  return record;
}

export function getOrderRecord(orderNumber) {
  return ordersStore.get(String(orderNumber || "")) || null;
}

export function listOrdersForEmail(email) {
  const target = String(email || "").trim().toLowerCase();
  if (!target) return [];
  return Array.from(ordersStore.values()).filter(
    (o) => String(o.customer?.email || "").trim().toLowerCase() === target
  );
}

export function listAllOrders() {
  return Array.from(ordersStore.values());
}

export function updateOrderPaymentState(orderNumber, nextPaymentStatus, metadata = {}) {
  const existing = ordersStore.get(String(orderNumber || ""));
  if (!existing) return { updated: false, reason: "NOT_FOUND" };
  if (!canTransitionPaymentStatus(existing.paymentStatus, nextPaymentStatus)) {
    return {
      updated: false,
      reason: `INVALID_PAYMENT_TRANSITION:${existing.paymentStatus}->${nextPaymentStatus}`
    };
  }
  existing.paymentStatus = nextPaymentStatus;
  if (nextPaymentStatus === "refunded") {
    existing.status = "Refunded";
  }
  existing.updatedAt = new Date().toISOString();
  Object.assign(existing, metadata);
  return { updated: true, order: existing };
}

export function updateOrderFulfillmentState(orderNumber, nextOrderStatus) {
  const existing = ordersStore.get(String(orderNumber || ""));
  if (!existing) return { updated: false, reason: "NOT_FOUND" };
  if (!canTransitionOrderStatus(existing.status, nextOrderStatus)) {
    return {
      updated: false,
      reason: `INVALID_ORDER_TRANSITION:${existing.status}->${nextOrderStatus}`
    };
  }
  existing.status = nextOrderStatus;
  existing.updatedAt = new Date().toISOString();
  return { updated: true, order: existing };
}
