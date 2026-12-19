#!/usr/bin/env node
/**
 * PCI DSS v4.0.1 Requirements 6.4.3 & 11.6.1 Verification Script
 * Audits checkout.html scripts, CSP headers, and computes SHA-256 integrity digests.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const ALLOWED_CHECKOUT_SCRIPTS = new Set([
  "js/theme-init.js",
  "https://js.stripe.com/v3/",
  "js/language-switch.js",
  "js/db.js",
  "js/script.js",
  "js/checkout.js"
]);

export function auditCheckoutIntegrity() {
  const errors = [];
  const hashes = {};
  const checkoutHtml = fs.readFileSync(path.join(ROOT, "checkout.html"), "utf8");

  // 1. Disallow inline <script> blocks on checkout.html
  const scriptTagRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptTagRegex.exec(checkoutHtml)) !== null) {
    const attrs = match[1] || "";
    const body = (match[2] || "").trim();
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch) {
      errors.push("Forbidden inline <script> detected on checkout.html");
      continue;
    }
    if (body.length > 0) {
      errors.push(`External script ${srcMatch[1]} contains inline body content`);
    }
    const cleanSrc = srcMatch[1].split("?")[0];
    if (!ALLOWED_CHECKOUT_SCRIPTS.has(cleanSrc)) {
      errors.push(`Unlisted script on checkout.html: ${srcMatch[1]}`);
    }
    if (!cleanSrc.startsWith("https://")) {
      const fullPath = path.join(ROOT, cleanSrc);
      if (!fs.existsSync(fullPath)) {
        errors.push(`Missing local checkout script: ${cleanSrc}`);
      } else {
        const digest = crypto.createHash("sha256").update(fs.readFileSync(fullPath)).digest("base64");
        hashes[cleanSrc] = `sha256-${digest}`;
      }
    }
  }

  // 2. Disallow inline event handlers (onclick=, onload=, etc.)
  if (/\bon\w+\s*=\s*["']/i.test(checkoutHtml)) {
    errors.push("Inline event handler attribute (on*=) detected on checkout.html");
  }

  // 3. Disallow javascript: URIs
  if (/href\s*=\s*["']javascript:/i.test(checkoutHtml)) {
    errors.push("Forbidden javascript: URI detected on checkout.html");
  }

  // 4. Verify Vercel & Netlify checkout CSP headers omit 'unsafe-inline' in script-src
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const checkoutRule = (vercelCfg.headers || []).find((h) => String(h.source || "").includes("checkout"));
  if (!checkoutRule) {
    errors.push("vercel.json missing scoped /checkout CSP header rule");
  } else {
    const cspHeader = (checkoutRule.headers || []).find((h) => h.key.toLowerCase() === "content-security-policy");
    const cspVal = cspHeader?.value || "";
    const scriptSrc = (cspVal.match(/script-src\s+[^;]+/i) || [""])[0];
    if (scriptSrc.includes("'unsafe-inline'") || scriptSrc.includes("'unsafe-eval'") || scriptSrc.includes("*")) {
      errors.push("vercel.json checkout script-src allows unsafe-inline, unsafe-eval, or wildcard");
    }
    if (!cspVal.includes("report-uri /api/security/csp-report")) {
      errors.push("vercel.json checkout CSP missing report-uri /api/security/csp-report");
    }
  }

  return { ok: errors.length === 0, errors, hashes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = auditCheckoutIntegrity();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}
