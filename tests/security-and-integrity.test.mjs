import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "crypto";
import { fileURLToPath } from "node:url";

import {
  createSignedAdminToken,
  verifySignedAdminToken,
  createSignedUserToken,
  revokeSignedToken,
  verifyTotpCode,
  verifyCsrfRequest,
  isAllowedRequestOrigin,
  enforceRateLimit
} from "../api/_lib/route-guard.js";
import checkoutHandler from "../api/checkout/process.js";
import webhookHandler from "../api/checkout/webhook.js";
import ordersHandler from "../api/orders/index.js";
import adminOrdersHandler from "../api/admin/orders.js";
import authMeHandler from "../api/auth/me.js";
import {
  computeAuthoritativePricing,
  setStockLevelForTest,
  getStockLevel,
  claimWebhookEvent,
  getFulfillmentCount,
  getOrderRecord,
  canTransitionPaymentStatus,
  canTransitionOrderStatus,
  saveOrderRecord
} from "../api/_lib/commerce.js";
import { redactPII } from "../api/_lib/http.js";
import {
  hashPassword,
  verifyPassword,
  isStrongPassword,
  detectSqlInjection,
  detectXss,
  sanitizePayload,
  isExposedFile
} from "../src/security.js";
import { auditCheckoutIntegrity } from "../scripts/verify-checkout-integrity.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

test("Admin session tokens sign, verify, and reject tampering", () => {
  const token = createSignedAdminToken({ email: "admin@mystickerzenseigne.com", name: "Admin" }, 300);
  const verified = verifySignedAdminToken(token);
  assert.ok(verified);
  assert.equal(verified.email, "admin@mystickerzenseigne.com");
  assert.equal(verified.role, "admin");

  const tampered = token.slice(0, -4) + "AAAA";
  assert.equal(verifySignedAdminToken(tampered), null);
  assert.equal(verifySignedAdminToken("invalid.token"), null);
});

test("CORS origin guard allows production/localhost and blocks arbitrary vercel.app", () => {
  assert.equal(
    isAllowedRequestOrigin({ headers: { origin: "https://mystickerzenseigne.com", host: "mystickerzenseigne.com" } }),
    true
  );
  assert.equal(
    isAllowedRequestOrigin({ headers: { origin: "http://localhost:3000", host: "localhost:3000" } }),
    true
  );
  assert.equal(
    isAllowedRequestOrigin({ headers: { origin: "https://evil-attacker.vercel.app", host: "mystickerzenseigne.com" } }),
    false
  );
});

test("Rate limiter enforces max threshold and returns 429 with Retry-After", async () => {
  const headers = {};
  const res = {
    setHeader(k, v) { headers[k] = v; },
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  const req = { headers: { "x-forwarded-for": "198.51.100.42" } };
  const r1 = await enforceRateLimit(req, res, { prefix: "unit_test", max: 1, windowSeconds: 60 });
  assert.equal(r1.allowed, true);
  const r2 = await enforceRateLimit(req, res, { prefix: "unit_test", max: 1, windowSeconds: 60 });
  assert.equal(r2.allowed, false);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(headers["Retry-After"]) >= 1);
});

test("Checkout handler blocks custom-item catalog price-floor tampering", async () => {
  let status = 200;
  let body = null;
  await checkoutHandler(
    {
      method: "POST",
      headers: { origin: "https://mystickerzenseigne.com", host: "mystickerzenseigne.com", "x-forwarded-for": "198.51.100.99" },
      body: {
        customer: { email: "buyer@example.com" },
        items: [{ id: "enseigne-drapeau", price: 10, quantity: 1, customSize: true }],
        total: 24,
        payment: "paypal"
      }
    },
    {
      setHeader() {},
      status(code) { status = code; return this; },
      json(payload) { body = payload; return this; }
    }
  );
  assert.equal(status, 400);
  assert.equal(body.success, false);
});

test("PBKDF2 password hashing, SQLi/XSS detection, sanitization, and exposed file blocking", () => {
  const { hash, salt } = hashPassword("AtelierSecure2026!");
  assert.equal(verifyPassword("AtelierSecure2026!", hash, salt), true);
  assert.equal(verifyPassword("WrongPassword", hash, salt), false);

  assert.equal(detectSqlInjection("admin' OR '1'='1"), true);
  assert.equal(detectSqlInjection("client@example.com"), false);
  assert.equal(detectXss("<script>alert(1)</script>"), true);
  assert.equal(sanitizePayload({ note: "<b>hello</b>" }).note, "&lt;b&gt;hello&lt;&#x2F;b&gt;");

  assert.equal(isExposedFile("/.env"), true);
  assert.equal(isExposedFile("/package.json"), true);
  assert.equal(isExposedFile("/.git/config"), true);
  assert.equal(isExposedFile("/index.html"), false);
});

test("Catalog products.json and HTML defaults (French + Dark Mode) are valid", () => {
  const parsed = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "products.json"), "utf8"));
  const products = Array.isArray(parsed) ? parsed : parsed.products;
  assert.equal(Array.isArray(products), true);
  assert.ok(products.length >= 18);
  for (const p of products) {
    assert.ok(p.id && (p.name?.fr || p.name));
    assert.ok(Number(p.price) > 0);
  }

  const htmlFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
  assert.equal(htmlFiles.length, 20);
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.match(html, /<html\s+lang="fr">/i, `${file} missing lang="fr"`);
    assert.ok(html.includes('t!=="light"') || html.includes('js/theme-init.js'), `${file} missing default Dark Mode head script`);
  }
});

function createMockRes() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(k, v) { headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end(payload) { this.body = payload ? JSON.parse(payload) : null; return this; }
  };
}

test("(a) Integer-cent pricing & coupon validation reject tampered totals", () => {
  const belowMin = computeAuthoritativePricing([{ id: "adhesive-stickers", quantity: 2, price: 29 }], null, "ATELIER10");
  assert.equal(belowMin.isValid, false);
  const validCoupon = computeAuthoritativePricing([{ id: "business-signs", quantity: 1, price: 100 }], null, "ATELIER10");
  assert.equal(validCoupon.isValid, true);
  assert.equal(validCoupon.subtotalCents, 10000);
  assert.equal(validCoupon.discountCents, 1000);
  assert.equal(validCoupon.shippingCents, 1000);
  assert.equal(validCoupon.tvaCents, 2000); // 20% of (9000 + 1000)
  assert.equal(validCoupon.verifiedTotalCents, 12000);

  const tampered = computeAuthoritativePricing([{ id: "business-signs", quantity: 1, price: 100 }], 15);
  assert.equal(tampered.isValid, false);
  assert.equal(tampered.tampered, true);
});

test("(b) Idempotency key deduplicates checkout & webhook event ID prevents duplicate processing", async () => {
  setStockLevelForTest("wall-stickers", 10);
  const reqPayload = {
    method: "POST",
    headers: {
      origin: "https://mystickerzenseigne.com",
      host: "mystickerzenseigne.com",
      "x-forwarded-for": "198.51.100.71",
      "idempotency-key": "idem-test-key-001"
    },
    body: {
      customer: { email: "idem-buyer@example.com" },
      items: [{ id: "wall-stickers", quantity: 2, price: 49 }],
      payment: "whatsapp"
    }
  };

  const res1 = createMockRes();
  await checkoutHandler(reqPayload, res1);
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.body.success, true);
  assert.equal(getStockLevel("wall-stickers"), 8);

  // Replay with same idempotency key must NOT deduct stock again
  const res2 = createMockRes();
  await checkoutHandler(reqPayload, res2);
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.body.idempotentReplay, true);
  assert.equal(res2.body.orderNumber, res1.body.orderNumber);
  assert.equal(getStockLevel("wall-stickers"), 8);

  // Webhook event deduplication
  const firstClaim = claimWebhookEvent("evt_unique_12345", Math.floor(Date.now() / 1000));
  assert.equal(firstClaim.accepted, true);
  const dupClaim = claimWebhookEvent("evt_unique_12345", Math.floor(Date.now() / 1000));
  assert.equal(dupClaim.accepted, false);
  assert.equal(dupClaim.duplicate, true);
});

test("(c) Concurrent checkout race condition on last unit of stock allows only one winner", async () => {
  setStockLevelForTest("neon-signs", 1);

  const makeReq = (email, ip, key) => ({
    method: "POST",
    headers: {
      origin: "https://mystickerzenseigne.com",
      host: "mystickerzenseigne.com",
      "x-forwarded-for": ip,
      "idempotency-key": key
    },
    body: {
      customer: { email },
      items: [{ id: "neon-signs", quantity: 1, price: 350 }],
      payment: "whatsapp"
    }
  });

  const r1 = createMockRes();
  const r2 = createMockRes();
  await Promise.all([
    checkoutHandler(makeReq("race1@example.com", "198.51.100.81", "race-key-1"), r1),
    checkoutHandler(makeReq("race2@example.com", "198.51.100.82", "race-key-2"), r2)
  ]);

  const statuses = [r1.statusCode, r2.statusCode].sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal(getStockLevel("neon-signs"), 0);
});

test("(d) BOLA protection denies cross-user order access (403) and enforces token revocation on logout", async () => {
  saveOrderRecord({
    orderNumber: "ORD-BOLA-1",
    customer: { email: "alice@example.com", firstName: "Alice" },
    items: [{ id: "wall-stickers", quantity: 1 }],
    total: 58.8,
    paymentStatus: "pending",
    status: "Pending BAT"
  });

  const aliceToken = createSignedUserToken({ id: "u-alice", email: "alice@example.com", role: "customer" }, 300);
  const bobToken = createSignedUserToken({ id: "u-bob", email: "bob@example.com", role: "customer" }, 300);

  // Bob tries to read Alice's order -> 403
  const resBob = createMockRes();
  await ordersHandler(
    {
      method: "GET",
      url: "/api/orders?orderNumber=ORD-BOLA-1",
      headers: { origin: "https://mystickerzenseigne.com", host: "mystickerzenseigne.com", authorization: `Bearer ${bobToken}` }
    },
    resBob
  );
  assert.equal(resBob.statusCode, 403);

  // Alice reads her own order -> 200
  const resAlice = createMockRes();
  await ordersHandler(
    {
      method: "GET",
      url: "/api/orders?orderNumber=ORD-BOLA-1",
      headers: { origin: "https://mystickerzenseigne.com", host: "mystickerzenseigne.com", authorization: `Bearer ${aliceToken}` }
    },
    resAlice
  );
  assert.equal(resAlice.statusCode, 200);
  assert.equal(resAlice.body.order.orderNumber, "ORD-BOLA-1");

  // Revoked token -> 401
  revokeSignedToken(aliceToken);
  const resRevoked = createMockRes();
  await ordersHandler(
    {
      method: "GET",
      url: "/api/orders?orderNumber=ORD-BOLA-1",
      headers: { origin: "https://mystickerzenseigne.com", host: "mystickerzenseigne.com", authorization: `Bearer ${aliceToken}` }
    },
    resRevoked
  );
  assert.equal(resRevoked.statusCode, 401);
});

test("(e) Invalid Stripe webhook signature is rejected with 400", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevWh = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy_key_for_unit_test";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret_for_unit_test";

  try {
    const res = createMockRes();
    await webhookHandler(
      {
        method: "POST",
        headers: { "stripe-signature": "t=1700000000,v1=invalid_hmac_signature", "x-forwarded-for": "198.51.100.90" },
        body: Buffer.from(JSON.stringify({ id: "evt_fake", type: "payment_intent.succeeded", data: { object: {} } }), "utf8")
      },
      res
    );
    assert.equal(res.statusCode, 400);
  } finally {
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevWh === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWh;
  }
});

test("Order/payment state machine & PII log redaction behave strictly", () => {
  assert.equal(canTransitionPaymentStatus("pending", "paid"), true);
  assert.equal(canTransitionPaymentStatus("refunded", "paid"), false);
  assert.equal(canTransitionOrderStatus("Pending BAT", "Production"), true);
  assert.equal(canTransitionOrderStatus("Delivered", "Pending BAT"), false);

  const redacted = redactPII({
    password: "secret",
    email: "client@example.com",
    token: "sk_live_12345678901234567890",
    panNote: "card 4242 4242 4242 4242 used"
  });
  assert.equal(redacted.password, "[REDACTED]");
  assert.equal(redacted.token, "[REDACTED]");
  assert.equal(redacted.email, "cl***@example.com");
  assert.equal(redacted.panNote.includes("4242 4242"), false);
});

function buildStripeSignature(rawPayload, secret, timestampSec = Math.floor(Date.now() / 1000)) {
  const hmac = crypto.createHmac("sha256", secret).update(`${timestampSec}.${rawPayload}`, "utf8").digest("hex");
  return `t=${timestampSec},v1=${hmac}`;
}

test("(f) 1-byte webhook tamper, wrong secret, missing signature, and expired timestamp are rejected before DB mutation", async () => {
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const secret = "whsec_pci_rotation_primary_secret";
  process.env.STRIPE_WEBHOOK_SECRET = secret;

  saveOrderRecord({
    orderNumber: "ORD-WH-1BYTE",
    customer: { email: "buyer@example.com" },
    items: [],
    totalCents: 10000,
    total: 100,
    paymentStatus: "pending",
    status: "Pending BAT"
  });

  try {
    const rawJson = JSON.stringify({
      id: "evt_tamper_test_1",
      type: "payment_intent.succeeded",
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: "pi_tamper_1", amount_received: 10000, metadata: { orderNumber: "ORD-WH-1BYTE" } } }
    });
    const validSig = buildStripeSignature(rawJson, secret);

    // 1. Mutate 1 byte inside payload (10000 -> 10001)
    const tamperedJson = rawJson.replace("10000", "10001");
    const res1 = createMockRes();
    await webhookHandler({ method: "POST", headers: { "stripe-signature": validSig }, body: Buffer.from(tamperedJson, "utf8") }, res1);
    assert.equal(res1.statusCode, 400);
    assert.equal(getOrderRecord("ORD-WH-1BYTE").paymentStatus, "pending");

    // 2. Missing signature
    const res2 = createMockRes();
    await webhookHandler({ method: "POST", headers: {}, body: Buffer.from(rawJson, "utf8") }, res2);
    assert.equal(res2.statusCode, 400);

    // 3. Wrong secret
    const wrongSig = buildStripeSignature(rawJson, "whsec_wrong_secret");
    const res3 = createMockRes();
    await webhookHandler({ method: "POST", headers: { "stripe-signature": wrongSig }, body: Buffer.from(rawJson, "utf8") }, res3);
    assert.equal(res3.statusCode, 400);

    // 4. Expired timestamp (> 300s ago)
    const oldTs = Math.floor(Date.now() / 1000) - 600;
    const oldSig = buildStripeSignature(rawJson, secret, oldTs);
    const res4 = createMockRes();
    await webhookHandler({ method: "POST", headers: { "stripe-signature": oldSig }, body: Buffer.from(rawJson, "utf8") }, res4);
    assert.equal(res4.statusCode, 400);
  } finally {
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("(g) Replay of valid signed webhook runs fulfillment once & webhook-before-redirect stays paid", async () => {
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const secret = "whsec_replay_guard_secret";
  process.env.STRIPE_WEBHOOK_SECRET = secret;

  saveOrderRecord({
    orderNumber: "ORD-WH-REPLAY",
    customer: { email: "buyer-replay@example.com" },
    items: [],
    totalCents: 12000,
    total: 120,
    paymentMethod: "card",
    paymentStatus: "pending",
    status: "Pending BAT"
  });

  try {
    const payload = JSON.stringify({
      id: "evt_replay_once_99",
      type: "payment_intent.succeeded",
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: "pi_replay_99", amount_received: 12000, metadata: { orderNumber: "ORD-WH-REPLAY" } } }
    });
    const sig = buildStripeSignature(payload, secret);

    const r1 = createMockRes();
    await webhookHandler({ method: "POST", headers: { "stripe-signature": sig }, body: Buffer.from(payload, "utf8") }, r1);
    assert.equal(r1.statusCode, 200);
    assert.equal(getOrderRecord("ORD-WH-REPLAY").paymentStatus, "paid");
    assert.equal(getFulfillmentCount("ORD-WH-REPLAY"), 1);

    // Second delivery of identical signed webhook must be idempotently skipped
    const r2 = createMockRes();
    await webhookHandler({ method: "POST", headers: { "stripe-signature": sig }, body: Buffer.from(payload, "utf8") }, r2);
    assert.equal(r2.statusCode, 200);
    assert.equal(r2.body.duplicate, true);
    assert.equal(getFulfillmentCount("ORD-WH-REPLAY"), 1);

    // Simulated browser redirect calling verify_intent after webhook already marked paid
    const rVerify = createMockRes();
    await checkoutHandler(
      {
        method: "POST",
        headers: { origin: "https://www.enseigne95.fr", host: "www.enseigne95.fr" },
        body: { action: "verify_intent", orderNumber: "ORD-WH-REPLAY", paymentIntentId: "pi_replay_99" }
      },
      rVerify
    );
    assert.equal(rVerify.statusCode, 200);
    assert.equal(rVerify.body.paymentStatus, "paid");
  } finally {
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("(h) Single-use coupon reuse, non-admin/unauth admin & refund access, and over-refund are blocked", async () => {
  setStockLevelForTest("business-signs", 10);

  // First use of ATELIER10 succeeds
  const resCoupon1 = createMockRes();
  await checkoutHandler(
    {
      method: "POST",
      headers: { origin: "https://www.enseigne95.fr", host: "www.enseigne95.fr", "x-forwarded-for": "198.51.100.120" },
      body: {
        customer: { email: "coupon-user@example.com" },
        items: [{ id: "business-signs", quantity: 1, price: 100 }],
        couponCode: "ATELIER10",
        payment: "whatsapp"
      }
    },
    resCoupon1
  );
  assert.equal(resCoupon1.statusCode, 200);

  // Reuse of same single-use coupon by same account rejected (409)
  const resCoupon2 = createMockRes();
  await checkoutHandler(
    {
      method: "POST",
      headers: { origin: "https://www.enseigne95.fr", host: "www.enseigne95.fr", "x-forwarded-for": "198.51.100.120" },
      body: {
        customer: { email: "coupon-user@example.com" },
        items: [{ id: "business-signs", quantity: 1, price: 100 }],
        couponCode: "ATELIER10",
        payment: "whatsapp"
      }
    },
    resCoupon2
  );
  assert.equal(resCoupon2.statusCode, 409);

  // Non-admin user blocked from /api/admin/orders
  const custToken = createSignedUserToken({ id: "u-cust", email: "cust@example.com", role: "customer" }, 300);
  const resUnauthAdmin = createMockRes();
  await adminOrdersHandler(
    {
      method: "POST",
      headers: { origin: "https://www.enseigne95.fr", host: "www.enseigne95.fr", authorization: `Bearer ${custToken}` },
      body: { action: "refund", orderNumber: "ORD-WH-REPLAY", refundAmountCents: 1000 }
    },
    resUnauthAdmin
  );
  assert.equal(resUnauthAdmin.statusCode, 401);

  // Admin cannot refund more than captured amount (12000 cents)
  const adminToken = createSignedAdminToken({ email: "mystickerz75@gmail.com", role: "admin" }, 300);
  const resOverRefund = createMockRes();
  await adminOrdersHandler(
    {
      method: "POST",
      headers: { origin: "https://www.enseigne95.fr", host: "www.enseigne95.fr", authorization: `Bearer ${adminToken}` },
      body: { action: "refund", orderNumber: "ORD-WH-REPLAY", refundAmountCents: 999999 }
    },
    resOverRefund
  );
  assert.equal(resOverRefund.statusCode, 400);
});

test("(i) Password policy (12+ chars & breach check), TOTP MFA, CSRF double-submit & PCI checkout integrity pass", () => {
  assert.equal(isStrongPassword("Short1!"), false);
  assert.equal(isStrongPassword("Password123!"), false); // common breached pattern
  assert.equal(isStrongPassword("AliceCustom2026!", "alice@example.com"), false); // contains email local part
  assert.equal(isStrongPassword("Enseigne#Studio95!", "client@example.com"), true);

  // Scrypt hash format verification
  const scryptObj = hashPassword("Enseigne#Studio95!");
  assert.ok(scryptObj.hash.startsWith("scrypt$"));
  assert.equal(verifyPassword("Enseigne#Studio95!", scryptObj.hash, scryptObj.salt), true);

  // TOTP MFA RFC 6238 check with known Base32 secret
  const base32Secret = "JBSWY3DPEHPK3PXP";
  const keyBuf = Buffer.from("Hello!\xde\xad\xbe\xef", "binary");
  const counter = Math.floor(Date.now() / 1000 / 30);
  const cBuf = Buffer.alloc(8);
  cBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", keyBuf).update(cBuf).digest();
  const pos = hmac[hmac.length - 1] & 0x0f;
  const code = String(
    (((hmac[pos] & 0x7f) << 24) | ((hmac[pos + 1] & 0xff) << 16) | ((hmac[pos + 2] & 0xff) << 8) | (hmac[pos + 3] & 0xff)) % 1000000
  ).padStart(6, "0");
  assert.equal(verifyTotpCode(base32Secret, code), true);
  assert.equal(verifyTotpCode(base32Secret, "000000"), false);

  // CSRF check blocks missing header when cookie auth present
  assert.equal(verifyCsrfRequest({ headers: { cookie: "mse_admin_token=abc; mse_csrf_token=tok123" } }), false);
  assert.equal(verifyCsrfRequest({ headers: { cookie: "mse_admin_token=abc; mse_csrf_token=tok123", "x-csrf-token": "tok123" } }), true);

  // PCI DSS 4.0.1 checkout integrity check
  const pci = auditCheckoutIntegrity();
  assert.equal(pci.ok, true, `PCI audit errors: ${pci.errors.join("; ")}`);
});

test("(j) Admin PATCH order status enforces CSRF, issues CSRF via /api/auth/me, and supports valid status updates", async () => {
  saveOrderRecord({
    orderNumber: "ORD-ADMIN-STATUS-1",
    customer: { email: "buyer@example.com" },
    items: [],
    totalCents: 25200,
    total: 252,
    paymentMethod: "whatsapp",
    paymentStatus: "pending",
    status: "Pending BAT"
  });

  const adminToken = createSignedAdminToken({ email: "mystickerz75@gmail.com", role: "admin" }, 300);

  // /api/auth/me issues a fresh CSRF token when mse_csrf_token cookie is absent
  const resMe = createMockRes();
  await authMeHandler(
    {
      method: "GET",
      headers: {
        origin: "https://www.enseigne95.fr",
        host: "www.enseigne95.fr",
        cookie: `mse_admin_token=${encodeURIComponent(adminToken)}`
      }
    },
    resMe
  );
  assert.equal(resMe.statusCode, 200);
  assert.equal(resMe.body.authenticated, true);
  assert.ok(resMe.body.csrfToken);

  // Cookie-authenticated PATCH without CSRF header is blocked (403)
  const resNoCsrf = createMockRes();
  await adminOrdersHandler(
    {
      method: "PATCH",
      headers: {
        origin: "https://www.enseigne95.fr",
        host: "www.enseigne95.fr",
        cookie: `mse_admin_token=${encodeURIComponent(adminToken)}; mse_csrf_token=${resMe.body.csrfToken}`
      },
      body: { orderNumber: "ORD-ADMIN-STATUS-1", status: "Production" }
    },
    resNoCsrf
  );
  assert.equal(resNoCsrf.statusCode, 403);

  // Valid PATCH with CSRF header succeeds (even when advancing directly to Shipped)
  const resPatch = createMockRes();
  await adminOrdersHandler(
    {
      method: "PATCH",
      headers: {
        origin: "https://www.enseigne95.fr",
        host: "www.enseigne95.fr",
        cookie: `mse_admin_token=${encodeURIComponent(adminToken)}; mse_csrf_token=${resMe.body.csrfToken}`,
        "x-csrf-token": resMe.body.csrfToken
      },
      body: { orderNumber: "ORD-ADMIN-STATUS-1", status: "Shipped" }
    },
    resPatch
  );
  assert.equal(resPatch.statusCode, 200);
  assert.equal(resPatch.body.status, "Shipped");
  assert.equal(getOrderRecord("ORD-ADMIN-STATUS-1").status, "Shipped");
});
