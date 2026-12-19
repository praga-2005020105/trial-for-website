/**
 * @license
 * MY STICKERZ ENSEIGNE — Express API Router
 * Delegates core auth, checkout, webhook, orders, account, and admin endpoints
 * to the single hardened serverless modules in /api/.
 */

import crypto from "crypto";
import {
  customerUsers,
  hashPassword,
  verifyPassword,
  isStrongPassword,
  strictFormRateLimiter,
  sanitizePayload,
  detectSqlInjection,
  detectXss,
  applySecurityHeaders,
  isExposedFile,
  logSecurityEvent,
  runSecurityAudit,
  getAuthToken
} from "./security.js";
import {
  createSignedUserToken,
  revokeSignedToken,
  extractCookieToken,
  verifyCsrfRequest,
  issueCsrfCookie
} from "../api/_lib/route-guard.js";
import { getOrCreateRequestId, validateSchema, sendSafeError } from "../api/_lib/http.js";
import { recordAuditEvent } from "../api/_lib/commerce.js";

import checkoutProcessHandler from "../api/checkout/process.js";
import checkoutWebhookHandler from "../api/checkout/webhook.js";
import authLoginHandler from "../api/auth/login.js";
import authLogoutHandler from "../api/auth/logout.js";
import authMeHandler from "../api/auth/me.js";
import authCsrfHandler from "../api/auth/csrf.js";
import adminOrdersHandler from "../api/admin/orders.js";
import adminLogsHandler from "../api/admin/logs.js";
import ordersHandler from "../api/orders/index.js";
import accountHandler from "../api/account/index.js";
import cspReportHandler from "../api/security/csp-report.js";

function readRawRequestBody(req) {
  return new Promise((resolve) => {
    if (Buffer.isBuffer(req.body)) return resolve(req.body);
    if (typeof req.body === "string") return resolve(Buffer.from(req.body, "utf8"));
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes > 2 * 1024 * 1024) {
        req.destroy();
        return resolve(null);
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => resolve(null));
  });
}

async function parseJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const raw = await readRawRequestBody(req);
  if (!raw || raw.length === 0) return {};
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    return {};
  }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  applySecurityHeaders(res);
  res.end(JSON.stringify(payload));
}

function adaptExpressResponse(res) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res;
  }
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

function setCustomerSessionCookie(res, token, maxAgeSeconds = 3600) {
  const isHttps = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const secureFlag = isHttps ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `mse_user_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureFlag}`
  );
}

function clearCustomerSessionCookie(res) {
  const isHttps = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const secureFlag = isHttps ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `mse_user_token=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`
  );
}

const CONTACT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", required: true, minLength: 2, maxLength: 100 },
    email: { type: "string", required: true, maxLength: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    phone: { type: "string", maxLength: 40 },
    subject: { type: "string", maxLength: 140 },
    message: { type: "string", required: true, minLength: 5, maxLength: 3000 }
  }
};

export async function handleApiRequest(req, res) {
  const requestId = getOrCreateRequestId(req, res);
  applySecurityHeaders(res);
  adaptExpressResponse(res);

  const url = new URL(req.url, "http://localhost");
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  // 1. Block exposed system files
  if (isExposedFile(pathname)) {
    logSecurityEvent("EXPOSED_FILE_ACCESS_BLOCKED", `Blocked direct request to ${pathname}`, "WARNING");
    res.statusCode = 403;
    res.setHeader("Content-Type", "text/plain");
    return res.end("403 Forbidden: Access to system configuration files is denied.");
  }

  // 2. Stripe Webhook MUST receive raw body before JSON parsing
  if (pathname === "/api/checkout/webhook") {
    req.body = await readRawRequestBody(req);
    return checkoutWebhookHandler(req, res);
  }

  // Parse JSON body for mutation routes
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    req.body = await parseJsonBody(req);
  }

  // 3. Health & Audit
  if (pathname === "/api/health" && (method === "GET" || method === "HEAD")) {
    return sendJson(res, 200, {
      status: "healthy",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      security: "PROTECTED_ACTIVE"
    });
  }

  if (pathname === "/api/security/audit" && (method === "GET" || method === "HEAD")) {
    return sendJson(res, 200, runSecurityAudit());
  }

  // 4. Unified delegation to hardened serverless handlers
  if (pathname === "/api/checkout/process") return checkoutProcessHandler(req, res);
  if (pathname === "/api/auth/login") return authLoginHandler(req, res);
  if (pathname === "/api/auth/logout") return authLogoutHandler(req, res);
  if (pathname === "/api/auth/me") return authMeHandler(req, res);
  if (pathname === "/api/auth/csrf") return authCsrfHandler(req, res);
  if (pathname === "/api/admin/orders") return adminOrdersHandler(req, res);
  if (pathname === "/api/admin/logs") return adminLogsHandler(req, res);
  if (pathname === "/api/orders" || pathname.startsWith("/api/orders/")) return ordersHandler(req, res);
  if (pathname === "/api/account") return accountHandler(req, res);
  if (pathname === "/api/security/csp-report") return cspReportHandler(req, res);

  // 5. Customer Auth (Signup / Login / Logout / Forgot Password)
  if (pathname === "/api/auth/customer/signup" && method === "POST") {
    return strictFormRateLimiter(req, res, async () => {
      const body = req.body || {};
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const fullName = String(body.fullName || "").trim();
      const phone = String(body.phone || "").trim();

      if (!fullName || fullName.length < 2) {
        return sendSafeError(res, 400, "Full name must be at least 2 characters.", requestId);
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || detectSqlInjection(email)) {
        return sendSafeError(res, 400, "Please provide a valid email address.", requestId);
      }
      if (!isStrongPassword(password, email)) {
        return sendSafeError(res, 400, "Password must be at least 12 characters, include uppercase, lowercase, number, special symbol, and avoid common breached passwords.", requestId);
      }

      if (customerUsers.find((u) => u.email === email)) {
        return sendSafeError(res, 409, "Unable to create account with those credentials.", requestId);
      }

      const { hash, salt } = hashPassword(password);
      const newCustomer = {
        id: "cust-" + crypto.randomUUID().slice(0, 12),
        email,
        name: fullName,
        phone,
        role: "customer",
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString()
      };
      customerUsers.push(newCustomer);

      const token = createSignedUserToken(newCustomer, 3600);
      setCustomerSessionCookie(res, token, 3600);
      issueCsrfCookie(res);
      recordAuditEvent("CUSTOMER_SIGNUP", email, {}, "INFO", requestId);

      return sendJson(res, 201, {
        success: true,
        message: "Account created successfully!",
        user: { id: newCustomer.id, email: newCustomer.email, fullName: newCustomer.name, phone: newCustomer.phone, role: newCustomer.role }
      });
    });
  }

  if (pathname === "/api/auth/customer/login" && method === "POST") {
    return strictFormRateLimiter(req, res, async () => {
      const body = req.body || {};
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (detectSqlInjection(email)) {
        recordAuditEvent("SQL_INJECTION_BLOCKED", email, { route: "/api/auth/customer/login" }, "CRITICAL", requestId);
        return sendSafeError(res, 400, "Invalid credentials format.", requestId);
      }

      const customer = customerUsers.find((u) => u.email === email);
      if (!customer || !verifyPassword(password, customer.passwordHash, customer.passwordSalt)) {
        recordAuditEvent("CUSTOMER_AUTH_FAIL", email, {}, "WARNING", requestId);
        return sendSafeError(res, 401, "Invalid email or password.", requestId);
      }

      const token = createSignedUserToken(customer, 3600);
      setCustomerSessionCookie(res, token, 3600);
      issueCsrfCookie(res);
      recordAuditEvent("CUSTOMER_AUTH_SUCCESS", email, {}, "INFO", requestId);

      return sendJson(res, 200, {
        success: true,
        user: { id: customer.id, email: customer.email, fullName: customer.name, phone: customer.phone, role: customer.role }
      });
    });
  }

  if (pathname === "/api/auth/customer/logout" && method === "POST") {
    if (!verifyCsrfRequest(req)) {
      return sendSafeError(res, 403, "Invalid CSRF token.", requestId);
    }
    const token = extractCookieToken(req, "mse_user_token") || getAuthToken(req);
    if (token) revokeSignedToken(token);
    clearCustomerSessionCookie(res);
    recordAuditEvent("CUSTOMER_LOGOUT", "customer", {}, "INFO", requestId);
    return sendJson(res, 200, { success: true, message: "Logged out successfully" });
  }

  if (pathname === "/api/auth/customer/forgot-password" && method === "POST") {
    req.body = { ...(req.body || {}), action: "request_reset" };
    return accountHandler(req, res);
  }

  // 6. Contact Form with Schema Validation & Anti-Injection
  if (pathname === "/api/contact" && method === "POST") {
    return strictFormRateLimiter(req, res, async () => {
      const rawBody = req.body || {};
      if (detectSqlInjection(JSON.stringify(rawBody)) || detectXss(JSON.stringify(rawBody))) {
        recordAuditEvent("MALICIOUS_INPUT_BLOCKED", "anonymous", { route: "/api/contact" }, "CRITICAL", requestId);
        return sendSafeError(res, 400, "Security Alert: Form contains potentially malicious characters.", requestId);
      }
      const validation = validateSchema(rawBody, CONTACT_SCHEMA, "contact");
      if (!validation.valid) {
        return sendSafeError(res, 400, validation.errors[0] || "Invalid contact submission.", requestId);
      }
      const cleanBody = sanitizePayload(validation.value);
      recordAuditEvent("CONTACT_RECEIVED", cleanBody.email, {}, "INFO", requestId);
      return sendJson(res, 200, {
        success: true,
        message: "Your message has been securely submitted. Our workshop will reply shortly."
      });
    });
  }

  // 7. Newsletter Subscription
  if (pathname === "/api/newsletter" && method === "POST") {
    return strictFormRateLimiter(req, res, async () => {
      const email = String(req.body?.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendSafeError(res, 400, "Invalid email address", requestId);
      }
      recordAuditEvent("NEWSLETTER_SUBSCRIPTION", email, {}, "INFO", requestId);
      return sendJson(res, 200, { success: true, message: "Subscribed successfully!" });
    });
  }

  return sendSafeError(res, 404, "API endpoint not found", requestId);
}
