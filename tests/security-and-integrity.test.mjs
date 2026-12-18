import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createSignedAdminToken,
  verifySignedAdminToken,
  createSignedUserToken,
  revokeSignedToken,
  isAllowedRequestOrigin,
  enforceRateLimit
} from "../api/_lib/route-guard.js";
import checkoutHandler from "../api/checkout/process.js";
import webhookHandler from "../api/checkout/webhook.js";
import ordersHandler from "../api/orders/index.js";
import {
  computeAuthoritativePricing,
  setStockLevelForTest,
  getStockLevel,
  claimWebhookEvent,
  canTransitionPaymentStatus,
  canTransitionOrderStatus,
  saveOrderRecord
} from "../api/_lib/commerce.js";
import { redactPII } from "../api/_lib/http.js";
import {
  hashPassword,
  verifyPassword,
  detectSqlInjection,
  detectXss,
  sanitizePayload,
  isExposedFile
} from "../src/security.js";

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
    assert.ok(html.includes('t!=="light"'), `${file} missing default Dark Mode head script`);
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

  const redacted = redactPII({ password: "secret", email: "client@example.com", token: "sk_live_12345678901234567890" });
  assert.equal(redacted.password, "[REDACTED]");
  assert.equal(redacted.token, "[REDACTED]");
  assert.equal(redacted.email, "cl***@example.com");
});
