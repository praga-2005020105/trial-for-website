/**
 * @license
 * MY STICKERZ ENSEIGNE — Shared Serverless Route Guard
 * Provides:
 * - Exact-production-domain CORS enforcement (never wildcard "*")
 * - Shared-store rate limiting backed by Upstash Redis / Vercel KV REST API
 *   with automatic in-memory fallback when KV env vars are not configured
 * - Standard 429 responses with `Retry-After` header
 */

import crypto from "crypto";

export const PRODUCTION_ORIGIN =
  process.env.PRODUCTION_ORIGIN || "https://www.enseigne95.fr";

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
const revokedJtis = new Map(); // jti -> expiresAtMs
const adminLastActivity = new Map(); // jti -> lastActivityMs
const failedLoginTracker = new Map(); // subject -> { count, lockedUntilMs }
const ADMIN_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15-minute admin idle timeout

function getSigningSecret() {
  const configured =
    process.env.AUTH_SESSION_SECRET ||
    process.env.JWT_SECRET ||
    process.env.SESSION_SECRET ||
    "";
  const isProd = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  if (isProd && !configured) {
    throw new Error("CRITICAL: AUTH_SESSION_SECRET (or JWT_SECRET/SESSION_SECRET) must be configured in production.");
  }
  const baseSecret = configured || EPHEMERAL_FALLBACK_SECRET;
  return crypto
    .createHmac("sha256", "mse-admin-session-key-v2")
    .update(String(baseSecret))
    .digest();
}

function signPayload(payloadObj) {
  const encodedPayload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `mse_v2.${encodedPayload}.${signature}`;
}

function verifyTokenRaw(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "mse_v2") return null;

  const [, encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  try {
    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded || !decoded.sub || !decoded.exp || decoded.exp <= nowSec) {
      return null;
    }
    if (decoded.jti && revokedJtis.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function revokeSignedToken(token) {
  const decoded = verifyTokenRaw(token);
  if (decoded?.jti) {
    revokedJtis.set(decoded.jti, (decoded.exp || 0) * 1000);
  }
}

/**
 * Creates a short-lived stateless HMAC-SHA256 signed admin session token.
 */
export function createSignedAdminToken(user, ttlSeconds = 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  const jti = crypto.randomUUID();
  adminLastActivity.set(jti, Date.now());
  return signPayload({
    jti,
    sub: String(user.email || "").toLowerCase(),
    name: user.name || "Workshop Admin",
    role: "admin",
    iat: nowSec,
    exp: nowSec + ttlSeconds
  });
}

/**
 * Creates a short-lived stateless HMAC-SHA256 signed customer session token.
 */
export function createSignedUserToken(user, ttlSeconds = 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  return signPayload({
    jti: crypto.randomUUID(),
    uid: String(user.id || ""),
    sub: String(user.email || "").toLowerCase(),
    name: user.name || "Client",
    role: user.role === "admin" ? "admin" : "customer",
    iat: nowSec,
    exp: nowSec + ttlSeconds
  });
}

/**
 * Verifies an HMAC-SHA256 admin session token from Cookie or Authorization Bearer.
 */
export function verifySignedAdminToken(token) {
  const decoded = verifyTokenRaw(token);
  if (!decoded || decoded.role !== "admin") return null;
  if (decoded.jti) {
    const last = adminLastActivity.get(decoded.jti);
    if (last && Date.now() - last > ADMIN_IDLE_TIMEOUT_MS) {
      revokedJtis.set(decoded.jti, (decoded.exp || 0) * 1000);
      adminLastActivity.delete(decoded.jti);
      return null;
    }
    adminLastActivity.set(decoded.jti, Date.now());
  }
  return {
    email: decoded.sub,
    name: decoded.name || "Workshop Admin",
    role: "admin"
  };
}

export function verifySignedUserToken(token) {
  const decoded = verifyTokenRaw(token);
  if (!decoded) return null;
  return {
    id: decoded.uid || decoded.sub,
    email: decoded.sub,
    name: decoded.name || "Client",
    role: decoded.role || "customer"
  };
}

export function extractCookieToken(req, cookieName) {
  const cookieHeader = req.headers?.cookie || "";
  if (cookieHeader) {
    const cookies = cookieHeader.split(";");
    for (const entry of cookies) {
      const idx = entry.indexOf("=");
      if (idx === -1) continue;
      const k = entry.slice(0, idx).trim();
      if (k === cookieName) {
        return decodeURIComponent(entry.slice(idx + 1).trim());
      }
    }
  }
  const authHeader = req.headers?.authorization || req.headers?.Authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function extractAdminToken(req) {
  return extractCookieToken(req, "mse_admin_token");
}

export function verifyAdminRequest(req) {
  const token = extractAdminToken(req);
  return verifySignedAdminToken(token);
}

export function verifyUserRequest(req) {
  const userToken = extractCookieToken(req, "mse_user_token");
  const user = verifySignedUserToken(userToken);
  if (user) return user;
  return verifyAdminRequest(req);
}

export function setAdminSessionCookie(res, token, maxAgeSeconds = 900) {
  if (!res.setHeader) return;
  const isHttps = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const secureFlag = isHttps ? "; Secure" : "";
  const csrfToken = crypto.randomBytes(24).toString("hex");
  res.setHeader("Set-Cookie", [
    `mse_admin_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureFlag}`,
    `mse_csrf_token=${csrfToken}; Path=/; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureFlag}`
  ]);
  return csrfToken;
}

export function clearAdminSessionCookie(res) {
  if (!res.setHeader) return;
  const isHttps = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const secureFlag = isHttps ? "; Secure" : "";
  res.setHeader("Set-Cookie", [
    `mse_admin_token=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`,
    `mse_csrf_token=; Path=/; SameSite=Strict; Max-Age=0${secureFlag}`
  ]);
}

export function issueCsrfCookie(res) {
  const csrfToken = crypto.randomBytes(24).toString("hex");
  if (res?.setHeader) {
    const isHttps = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
    const secureFlag = isHttps ? "; Secure" : "";
    res.setHeader("Set-Cookie", `mse_csrf_token=${csrfToken}; Path=/; SameSite=Strict; Max-Age=3600${secureFlag}`);
  }
  return csrfToken;
}

/**
 * Verifies double-submit CSRF token when cookie authentication is carried on state-changing requests.
 */
export function verifyCsrfRequest(req) {
  const cookieHeader = req.headers?.cookie || "";
  const hasAuthCookie = cookieHeader.includes("mse_admin_token=") || cookieHeader.includes("mse_user_token=");
  if (!hasAuthCookie) return true; // Bearer/non-cookie API clients aren't vulnerable to browser CSRF

  let cookieCsrf = "";
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === "mse_csrf_token") {
      cookieCsrf = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  const headerCsrf = String(req.headers?.["x-csrf-token"] || req.headers?.["X-CSRF-Token"] || "").trim();
  if (!cookieCsrf || !headerCsrf) return false;
  const b1 = Buffer.from(cookieCsrf, "utf8");
  const b2 = Buffer.from(headerCsrf, "utf8");
  return b1.length === b2.length && crypto.timingSafeEqual(b1, b2);
}

/**
 * RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s step, ±1 window) using Base32 secret.
 */
export function verifyTotpCode(base32Secret, code) {
  if (!base32Secret || !code) return false;
  const cleanCode = String(code).trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleanSecret = String(base32Secret).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const ch of cleanSecret) {
    const idx = alphabet.indexOf(ch);
    if (idx !== -1) bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const key = Buffer.from(bytes);
  if (key.length === 0) return false;

  const counter = Math.floor(Date.now() / 1000 / 30);
  for (const offset of [-1, 0, 1]) {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter + offset));
    const hmac = crypto.createHmac("sha1", key).update(buf).digest();
    const pos = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[pos] & 0x7f) << 24) |
      ((hmac[pos + 1] & 0xff) << 16) |
      ((hmac[pos + 2] & 0xff) << 8) |
      (hmac[pos + 3] & 0xff);
    const otp = String(binary % 1000000).padStart(6, "0");
    if (crypto.timingSafeEqual(Buffer.from(otp, "utf8"), Buffer.from(cleanCode, "utf8"))) {
      return true;
    }
  }
  return false;
}

export function isAccountLocked(subject) {
  const key = String(subject || "").trim().toLowerCase();
  const rec = failedLoginTracker.get(key);
  if (!rec) return false;
  if (rec.lockedUntilMs && Date.now() < rec.lockedUntilMs) return true;
  if (rec.lockedUntilMs && Date.now() >= rec.lockedUntilMs) {
    failedLoginTracker.delete(key);
  }
  return false;
}

export function recordFailedLogin(subject, maxAttempts = 10, lockDurationMs = 15 * 60 * 1000) {
  const key = String(subject || "").trim().toLowerCase();
  const rec = failedLoginTracker.get(key) || { count: 0, lockedUntilMs: 0 };
  rec.count += 1;
  if (rec.count >= maxAttempts) {
    rec.lockedUntilMs = Date.now() + lockDurationMs;
  }
  failedLoginTracker.set(key, rec);
  return rec;
}

export function clearFailedLogins(subject) {
  failedLoginTracker.delete(String(subject || "").trim().toLowerCase());
}

const ALLOWED_CORS_ORIGINS = new Set([
  PRODUCTION_ORIGIN,
  "https://enseigne95.fr",
  "https://www.enseigne95.fr",
  "https://mystickerzenseigne.com",
  "https://www.mystickerzenseigne.com"
]);

// Process-local fallback store used only when Redis/KV env vars are absent or unreachable
const memoryRateStore = new Map();

export function getClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"] || "";
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || "unknown-ip";
}

/**
 * Checks whether an incoming request Origin is authorized (same host, production domain,
 * configured Vercel deployment, or localhost dev).
 */
export function isAllowedRequestOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;

  const host = req.headers?.host || "";
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
    const hostname = parsed.hostname.toLowerCase();
    const vercelHost = (process.env.VERCEL_URL || "").trim().toLowerCase();
    if (
      ALLOWED_CORS_ORIGINS.has(origin) ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "enseigne95.fr" ||
      hostname.endsWith(".enseigne95.fr") ||
      hostname === "mystickerzenseigne.com" ||
      hostname.endsWith(".mystickerzenseigne.com") ||
      (vercelHost && hostname === vercelHost)
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Sets strict single-domain CORS headers (never "*") and handles OPTIONS preflight.
 * Returns true if the request was already answered (preflight or forbidden origin).
 */
export function applyProductionCors(req, res, methods = ["GET", "POST", "OPTIONS"]) {
  const incomingOrigin = req.headers?.origin;
  const allowOrigin =
    incomingOrigin && ALLOWED_CORS_ORIGINS.has(incomingOrigin)
      ? incomingOrigin
      : PRODUCTION_ORIGIN;

  if (res.setHeader) {
    res.setHeader("Access-Control-Allow-Origin", allowOrigin);
    res.setHeader("Access-Control-Allow-Methods", methods.join(", "));
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token, X-Device-Id, Idempotency-Key, X-Request-Id");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }

  if (incomingOrigin && !isAllowedRequestOrigin(req)) {
    res.status(403).json({
      success: false,
      stayOnPage: true,
      error: "CORS policy: Origin not allowed."
    });
    return true;
  }

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return true;
  }

  return false;
}

async function incrementSharedKvStore(key, windowSeconds) {
  const kvUrl = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ""
  ).replace(/\/+$/, "");
  const kvToken =
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    "";

  if (!kvUrl || !kvToken) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);

  try {
    const response = await fetch(`${kvUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${kvToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        ["INCR", key],
        ["TTL", key]
      ]),
      signal: controller.signal
    });

    if (!response.ok) {
      return null;
    }

    const results = await response.json();
    const count = Number(results?.[0]?.result);
    let ttl = Number(results?.[1]?.result);

    if (!Number.isFinite(count)) {
      return null;
    }

    if (ttl < 0) {
      ttl = windowSeconds;
      await fetch(`${kvUrl}/expire/${encodeURIComponent(key)}/${windowSeconds}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${kvToken}` },
        signal: controller.signal
      }).catch(() => {});
    }

    return {
      count,
      retryAfter: ttl > 0 ? ttl : windowSeconds,
      store: "redis-kv"
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function incrementMemoryStore(key, windowSeconds) {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  let record = memoryRateStore.get(key);

  if (!record || now >= record.resetAt) {
    record = { count: 1, resetAt: now + windowMs };
    memoryRateStore.set(key, record);
    if (memoryRateStore.size > 3000) {
      for (const [k, v] of memoryRateStore.entries()) {
        if (now >= v.resetAt) memoryRateStore.delete(k);
      }
    }
  } else {
    record.count += 1;
  }

  return {
    count: record.count,
    retryAfter: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
    store: "memory"
  };
}

/**
 * Shared-store rate limiter for auth, admin, and checkout serverless routes.
 * Sends HTTP 429 with `Retry-After` when exceeded.
 * Returns { allowed: boolean }.
 */
export async function enforceRateLimit(req, res, options = {}) {
  const prefix = options.prefix || "api";
  const max = options.max || 20;
  const windowSeconds = options.windowSeconds || 900; // 15 minutes default
  const message =
    options.message || "Too many requests. Please try again later.";

  const subject = options.identifier
    ? `acct:${String(options.identifier).trim().toLowerCase()}`
    : getClientIp(req);
  const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
  const key = `rl:${prefix}:${subject}:${bucket}`;

  const result =
    (await incrementSharedKvStore(key, windowSeconds)) ||
    incrementMemoryStore(key, windowSeconds);

  const remaining = Math.max(0, max - result.count);

  if (res.setHeader) {
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(result.retryAfter));
    res.setHeader("X-RateLimit-Store", result.store);
  }

  if (result.count > max) {
    if (res.setHeader) {
      res.setHeader("Retry-After", String(result.retryAfter));
    }
    const body = {
      success: false,
      stayOnPage: true,
      error: message,
      status: 429,
      retryAfter: result.retryAfter
    };
    if (typeof res.status === "function") {
      res.status(429).json(body);
    } else {
      res.statusCode = 429;
      res.setHeader?.("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    }
    return { allowed: false, retryAfter: result.retryAfter, store: result.store };
  }

  return { allowed: true, remaining, retryAfter: result.retryAfter, store: result.store };
}
