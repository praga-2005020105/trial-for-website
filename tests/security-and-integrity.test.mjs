import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createSignedAdminToken,
  verifySignedAdminToken,
  isAllowedRequestOrigin,
  enforceRateLimit
} from "../api/_lib/route-guard.js";
import checkoutHandler from "../api/checkout/process.js";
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
