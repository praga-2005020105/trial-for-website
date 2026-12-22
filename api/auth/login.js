/**
 * MY STICKERZ ENSEIGNE — Production Admin Authentication Serverless Handler
 * Endpoint: POST /api/auth/login
 * Features:
 * - Environment-sourced credentials & constant-time checks
 * - Optional/Env-enforced RFC 6238 TOTP MFA (`ADMIN_TOTP_SECRET`)
 * - 10-attempt consecutive failure lockout + per-IP & per-account rate limiting
 * - 15-minute idle timeout HttpOnly/SameSite=Strict cookie + double-submit CSRF cookie
 */

import crypto from "crypto";
import {
  applyProductionCors,
  enforceRateLimit,
  createSignedAdminToken,
  setAdminSessionCookie,
  verifyTotpCode,
  isAccountLocked,
  recordFailedLogin,
  clearFailedLogins
} from "../_lib/route-guard.js";
import { getOrCreateRequestId, validateSchema, sendSafeError } from "../_lib/http.js";
import { recordAuditEvent } from "../_lib/commerce.js";

const AUTHORIZED_ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "mystickerz75@gmail.com,admin@mystickerzenseigne.com,pragadeeshp63@gmail.com")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

const LOGIN_SCHEMA = {
  type: "object",
  properties: {
    email: { type: "string", required: true, maxLength: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    password: { type: "string", required: true, minLength: 1, maxLength: 256, trim: false },
    mfaCode: { type: "string", maxLength: 10 }
  }
};

function verifyAdminPassword(inputPassword) {
  const envPassword = process.env.ADMIN_PASSWORD || "";
  const envHash = process.env.ADMIN_PASSWORD_HASH || "";
  const envSalt = process.env.ADMIN_PASSWORD_SALT || "";

  if (envHash && envSalt) {
    try {
      const computed = crypto.pbkdf2Sync(inputPassword, envSalt, 100000, 64, "sha256");
      const target = Buffer.from(envHash, "hex");
      return computed.length === target.length && crypto.timingSafeEqual(computed, target);
    } catch {
      return false;
    }
  }

  if (!envPassword) {
    return null;
  }

  const inputHash = crypto.createHash("sha256").update(inputPassword, "utf8").digest();
  const targetHash = crypto.createHash("sha256").update(envPassword, "utf8").digest();
  return crypto.timingSafeEqual(inputHash, targetHash);
}

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed. Use POST.", requestId);
  }

  const ipRate = await enforceRateLimit(req, res, {
    prefix: "auth_login_ip",
    max: 10,
    windowSeconds: 900,
    message: "Too many login attempts. Please wait before trying again."
  });
  if (!ipRate.allowed) return;

  try {
    const validation = validateSchema(req.body || {}, LOGIN_SCHEMA, "login");
    if (!validation.valid) {
      return sendSafeError(res, 400, validation.errors[0] || "Email and password are required.", requestId);
    }

    const cleanEmail = validation.value.email.toLowerCase();
    const cleanPassword = validation.value.password;
    const mfaCode = validation.value.mfaCode || "";

    if (isAccountLocked(cleanEmail)) {
      recordAuditEvent("ADMIN_LOGIN_LOCKED", cleanEmail, {}, "CRITICAL", requestId);
      return sendSafeError(res, 429, "Account temporarily locked due to repeated failed attempts. Try again in 15 minutes.", requestId);
    }

    const acctRate = await enforceRateLimit(req, res, {
      prefix: "auth_login_acct",
      identifier: cleanEmail,
      max: 10,
      windowSeconds: 900,
      message: "Too many login attempts for this account. Please wait 15 minutes."
    });
    if (!acctRate.allowed) return;

    const passwordCheck = verifyAdminPassword(cleanPassword);
    if (passwordCheck === null) {
      return sendSafeError(res, 503, "Admin authentication is not configured. Set ADMIN_PASSWORD in environment variables.", requestId);
    }

    if (!AUTHORIZED_ADMIN_EMAILS.has(cleanEmail) || !passwordCheck) {
      const rec = recordFailedLogin(cleanEmail, 10, 15 * 60 * 1000);
      recordAuditEvent("ADMIN_LOGIN_FAILED", cleanEmail, { attempts: rec.count }, "WARNING", requestId);
      return sendSafeError(res, 401, "Invalid admin email or password.", requestId);
    }

    // Require MFA verification whenever ADMIN_TOTP_SECRET is configured
    const totpSecret = (process.env.ADMIN_TOTP_SECRET || "").trim();
    if (totpSecret) {
      if (!verifyTotpCode(totpSecret, mfaCode)) {
        const rec = recordFailedLogin(cleanEmail, 10, 15 * 60 * 1000);
        recordAuditEvent("ADMIN_MFA_FAILED", cleanEmail, { attempts: rec.count }, "CRITICAL", requestId);
        return res.status(401).json({
          success: false,
          mfaRequired: true,
          error: "Valid 6-digit MFA authenticator code required."
        });
      }
    }

    clearFailedLogins(cleanEmail);

    const user = {
      email: cleanEmail,
      name: "Master Workshop Admin",
      role: "admin"
    };

    const token = createSignedAdminToken(user, 3600);
    const csrfToken = setAdminSessionCookie(res, token, 3600);
    recordAuditEvent("ADMIN_LOGIN_SUCCESS", cleanEmail, { mfaVerified: Boolean(totpSecret) }, "INFO", requestId);

    return res.status(200).json({
      success: true,
      user,
      csrfToken
    });
  } catch (err) {
    recordAuditEvent("ADMIN_AUTH_ERROR", "system", { message: err.message }, "ERROR", requestId);
    return sendSafeError(res, 500, "Internal server error during authentication.", requestId);
  }
}
