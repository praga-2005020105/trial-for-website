/**
 * @license
 * MY STICKERZ ENSEIGNE — Shared HTTP, Structured Logging, Validation & Resilience Utilities
 */

import crypto from "crypto";

const SENSITIVE_KEYS = new Set([
  "password",
  "newpassword",
  "currentpassword",
  "token",
  "accesstoken",
  "refreshtoken",
  "secret",
  "apikey",
  "authorization",
  "cookie",
  "setcookie",
  "xcsrftoken",
  "stripesignature",
  "cardnumber",
  "pan",
  "cvv",
  "cvc",
  "stripetoken",
  "paymentmethodid",
  "clientsecret",
  "mfacode",
  "totp"
]);

/**
 * Constant-time string comparison using crypto.timingSafeEqual on equal-length Buffers.
 */
export function timingSafeCompare(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Redacts sensitive fields, PAN-like sequences, emails (partially), and payment tokens before logging.
 */
export function redactPII(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (value.length > 20 && /^(sk_|pk_|whsec_|sb_secret_|eyJ|mse_v2\.|Bearer\s)/i.test(value.trim())) {
      return "[REDACTED_SECRET]";
    }
    let out = value.replace(/([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "$1***@$2");
    out = out.replace(/\b(?:\d[ -]?){13,19}\b/g, "[REDACTED_PAN]");
    return out;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactPII(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const lower = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (SENSITIVE_KEYS.has(lower)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactPII(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function getOrCreateRequestId(req, res) {
  const incoming = req?.headers?.["x-request-id"] || req?.headers?.["x-correlation-id"];
  const requestId =
    typeof incoming === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID();
  if (res?.setHeader) {
    res.setHeader("X-Request-Id", requestId);
  }
  return requestId;
}

export function logStructured(level, event, details = {}, requestId = null) {
  const entry = {
    ts: new Date().toISOString(),
    level: String(level || "INFO").toUpperCase(),
    event,
    requestId: requestId || undefined,
    ...redactPII(details)
  };
  const line = JSON.stringify(entry);
  if (entry.level === "ERROR" || entry.level === "CRITICAL") {
    console.error(line);
  } else if (entry.level === "WARN" || entry.level === "WARNING") {
    console.warn(line);
  } else {
    console.log(line);
  }
  return entry;
}

/**
 * Schema-based input validator.
 */
export function validateSchema(data, schema, path = "body") {
  const errors = [];

  function check(val, rule, fieldPath) {
    if (val === undefined || val === null || val === "") {
      if (rule.required) {
        errors.push(`${fieldPath} is required`);
      }
      return rule.default !== undefined ? rule.default : val;
    }

    if (rule.type === "string") {
      if (typeof val !== "string") {
        errors.push(`${fieldPath} must be a string`);
        return val;
      }
      const trimmed = rule.trim === false ? val : val.trim();
      if (rule.minLength !== undefined && trimmed.length < rule.minLength) {
        errors.push(`${fieldPath} must be at least ${rule.minLength} characters`);
      }
      if (rule.maxLength !== undefined && trimmed.length > rule.maxLength) {
        errors.push(`${fieldPath} must be at most ${rule.maxLength} characters`);
      }
      if (rule.pattern && !rule.pattern.test(trimmed)) {
        errors.push(`${fieldPath} format is invalid`);
      }
      if (rule.enum && !rule.enum.includes(trimmed)) {
        errors.push(`${fieldPath} must be one of: ${rule.enum.join(", ")}`);
      }
      return trimmed;
    }

    if (rule.type === "number" || rule.type === "integer") {
      const num = typeof val === "number" ? val : Number(val);
      if (!Number.isFinite(num) || (rule.type === "integer" && !Number.isInteger(num))) {
        errors.push(`${fieldPath} must be a valid ${rule.type}`);
        return val;
      }
      if (rule.min !== undefined && num < rule.min) {
        errors.push(`${fieldPath} must be >= ${rule.min}`);
      }
      if (rule.max !== undefined && num > rule.max) {
        errors.push(`${fieldPath} must be <= ${rule.max}`);
      }
      return num;
    }

    if (rule.type === "boolean") {
      if (typeof val !== "boolean") {
        errors.push(`${fieldPath} must be a boolean`);
        return val;
      }
      return val;
    }

    if (rule.type === "array") {
      if (!Array.isArray(val)) {
        errors.push(`${fieldPath} must be an array`);
        return val;
      }
      if (rule.minLength !== undefined && val.length < rule.minLength) {
        errors.push(`${fieldPath} must contain at least ${rule.minLength} item(s)`);
      }
      if (rule.maxLength !== undefined && val.length > rule.maxLength) {
        errors.push(`${fieldPath} must contain at most ${rule.maxLength} item(s)`);
      }
      if (rule.items) {
        return val.map((item, idx) => check(item, rule.items, `${fieldPath}[${idx}]`));
      }
      return val;
    }

    if (rule.type === "object") {
      if (typeof val !== "object" || Array.isArray(val)) {
        errors.push(`${fieldPath} must be an object`);
        return val;
      }
      const out = {};
      if (rule.properties) {
        for (const [key, propRule] of Object.entries(rule.properties)) {
          const parsed = check(val[key], propRule, `${fieldPath}.${key}`);
          if (parsed !== undefined) {
            out[key] = parsed;
          }
        }
      }
      return out;
    }

    return val;
  }

  const value = check(data, schema, path);
  return {
    valid: errors.length === 0,
    errors,
    value
  };
}

/**
 * Fetch wrapper with AbortController timeout budget and bounded exponential backoff on transient 5xx/network errors.
 */
export async function fetchWithTimeoutRetry(url, options = {}, config = {}) {
  const timeoutMs = config.timeoutMs ?? 6000;
  const maxRetries = config.retries ?? 2;
  const baseDelayMs = config.baseDelayMs ?? 150;

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(timer);
      if (response.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
        continue;
      }
      return response;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
        continue;
      }
    }
  }
  throw lastErr || new Error("External request failed after retries");
}

/**
 * Safely parses JSON request body across Express and Vercel Serverless environments.
 */
export function parseJsonBodySafe(rawBody) {
  if (!rawBody) return {};
  if (Buffer.isBuffer(rawBody)) {
    try {
      const parsed = JSON.parse(rawBody.toString("utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof rawBody === "string") {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof rawBody === "object" ? rawBody : {};
}

/**
 * Safe production error response: never leaks stack traces, SQL errors, or internal paths.
 */
export function sendSafeError(res, statusCode, publicMessage, requestId = null) {
  const payload = {
    success: false,
    error: publicMessage,
    ...(requestId ? { requestId } : {})
  };
  if (typeof res.status === "function") {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify(payload));
}
