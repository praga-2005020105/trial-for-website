/**
 * MY STICKERZ ENSEIGNE — Production Admin Authentication Serverless Handler
 * Endpoint: POST /api/auth/login
 * Features:
 * - Reads admin credentials strictly from environment variables (zero hardcoded secrets)
 * - Issues HMAC-SHA256 signed HttpOnly session cookies
 * - Rate-limited via shared Redis/KV store
 */

import crypto from "crypto";
import {
  applyProductionCors,
  enforceRateLimit,
  createSignedAdminToken,
  setAdminSessionCookie
} from "../_lib/route-guard.js";

const AUTHORIZED_ADMIN_EMAILS = new Set(
  [
    "pragadeeshp63@gmail.com",
    "mystickerz75@gmail.com",
    "admin@mystickerzenseigne.com",
    process.env.ADMIN_EMAIL || ""
  ]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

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
    return null; // Not configured
  }

  const inputHash = crypto.createHash("sha256").update(inputPassword, "utf8").digest();
  const targetHash = crypto.createHash("sha256").update(envPassword, "utf8").digest();
  return crypto.timingSafeEqual(inputHash, targetHash);
}

export default async function handler(req, res) {
  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, error: "Method not allowed. Use POST." });
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "auth_login",
    max: 10,
    windowSeconds: 900,
    message: "Too many login attempts. Please wait before trying again."
  });
  if (!rate.allowed) return;

  try {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPassword = String(password || "");

    if (!cleanEmail || !cleanPassword) {
      return res.status(400).json({ success: false, error: "Email and password are required." });
    }

    const passwordCheck = verifyAdminPassword(cleanPassword);
    if (passwordCheck === null) {
      return res.status(503).json({
        success: false,
        error: "Admin authentication is not configured. Set ADMIN_PASSWORD in environment variables."
      });
    }

    if (!AUTHORIZED_ADMIN_EMAILS.has(cleanEmail) || !passwordCheck) {
      return res.status(401).json({ success: false, error: "Invalid admin email or password." });
    }

    const user = {
      email: cleanEmail,
      name: "Master Workshop Admin",
      role: "admin"
    };

    const token = createSignedAdminToken(user, 86400);
    setAdminSessionCookie(res, token, 86400);

    return res.status(200).json({
      success: true,
      user
    });
  } catch (err) {
    console.error("[ADMIN AUTH ERROR]:", err.message);
    return res.status(500).json({ success: false, error: "Internal server error during authentication." });
  }
}
