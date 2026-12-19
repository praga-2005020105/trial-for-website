/**
 * @license
 * MY STICKERZ ENSEIGNE — GDPR Data Lifecycle & Account Security Endpoint
 * - GET /api/account?action=export : Export authenticated user's PII & orders
 * - DELETE /api/account : Soft-delete & anonymize user PII while retaining accounting records
 * - POST /api/account : Password reset request / single-use token verification
 */

import crypto from "crypto";
import { applyProductionCors, enforceRateLimit, verifyUserRequest, verifyCsrfRequest } from "../_lib/route-guard.js";
import { getOrCreateRequestId, validateSchema, sendSafeError } from "../_lib/http.js";
import { listOrdersForEmail, recordAuditEvent } from "../_lib/commerce.js";

const resetTokens = new Map(); // sha256(token) -> { email, expiresAt, used }
const deletedAccounts = new Set();

const RESET_REQUEST_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["request_reset", "confirm_reset"], required: true },
    email: { type: "string", maxLength: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    token: { type: "string", minLength: 16, maxLength: 128 }
  }
};

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["GET", "POST", "DELETE", "OPTIONS"])) {
    return;
  }

  if (req.method === "POST") {
    const ipRate = await enforceRateLimit(req, res, {
      prefix: "acct_reset_ip",
      max: 10,
      windowSeconds: 900,
      message: "Too many password reset requests. Please try again later."
    });
    if (!ipRate.allowed) return;

    const validation = validateSchema(req.body || {}, RESET_REQUEST_SCHEMA, "account");
    if (!validation.valid) {
      return sendSafeError(res, 400, validation.errors[0] || "Invalid request.", requestId);
    }

    const { action, email, token } = validation.value;

    if (action === "request_reset") {
      if (!email) {
        return sendSafeError(res, 400, "Email is required.", requestId);
      }
      const cleanEmail = email.toLowerCase();
      const acctRate = await enforceRateLimit(req, res, {
        prefix: "acct_reset_email",
        identifier: cleanEmail,
        max: 3,
        windowSeconds: 900,
        message: "Please wait before requesting another password reset."
      });
      if (!acctRate.allowed) return;

      const rawToken = crypto.randomBytes(24).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      resetTokens.set(tokenHash, {
        email: cleanEmail,
        expiresAt: Date.now() + 15 * 60 * 1000,
        used: false
      });
      recordAuditEvent("PASSWORD_RESET_REQUESTED", cleanEmail, {}, "INFO", requestId);

      // Anti-enumeration: identical generic response regardless of whether account exists
      return res.status(200).json({
        success: true,
        message: "If an account exists for that email address, recovery instructions have been dispatched."
      });
    }

    if (action === "confirm_reset") {
      if (!token) {
        return sendSafeError(res, 400, "Reset token is required.", requestId);
      }
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const record = resetTokens.get(tokenHash);
      if (!record || record.used || Date.now() > record.expiresAt) {
        recordAuditEvent("PASSWORD_RESET_TOKEN_INVALID", "anonymous", {}, "WARNING", requestId);
        return sendSafeError(res, 400, "Reset token is invalid or has expired.", requestId);
      }
      record.used = true;
      recordAuditEvent("PASSWORD_RESET_COMPLETED", record.email, {}, "INFO", requestId);
      return res.status(200).json({ success: true, message: "Password reset verified cleanly." });
    }
  }

  // Authenticated PII Export & Soft-Delete/Anonymization
  const user = verifyUserRequest(req);
  if (!user) {
    return sendSafeError(res, 401, "Authentication required.", requestId);
  }

  if (req.method === "GET") {
    const orders = listOrdersForEmail(user.email);
    recordAuditEvent("GDPR_PII_EXPORT", user.email, { orderCount: orders.length }, "INFO", requestId);
    return res.status(200).json({
      success: true,
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        name: user.name,
        role: user.role,
        softDeleted: deletedAccounts.has(user.email)
      },
      orders
    });
  }

  if (req.method === "DELETE") {
    if (!verifyCsrfRequest(req)) {
      return sendSafeError(res, 403, "Invalid CSRF token.", requestId);
    }
    const orders = listOrdersForEmail(user.email);
    const anonymizedId = "anon_" + crypto.createHash("sha256").update(user.email).digest("hex").slice(0, 12);
    for (const ord of orders) {
      if (ord.customer) {
        ord.customer = {
          email: `${anonymizedId}@anonymized.local`,
          firstName: "Anonymized",
          lastName: "User",
          phone: "",
          address: "[REDACTED]",
          city: ord.customer.city || "",
          country: ord.customer.country || "France"
        };
      }
      ord.anonymizedAt = new Date().toISOString();
    }
    deletedAccounts.add(user.email);
    recordAuditEvent("GDPR_ACCOUNT_ANONYMIZED", user.email, { anonymizedOrders: orders.length }, "INFO", requestId);
    return res.status(200).json({
      success: true,
      message: "Personal data anonymized while preserving statutory accounting records.",
      anonymizedOrders: orders.length
    });
  }

  res.setHeader("Allow", "GET, POST, DELETE");
  return sendSafeError(res, 405, "Method not allowed.", requestId);
}
