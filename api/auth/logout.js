/**
 * MY STICKERZ ENSEIGNE — Admin Logout Serverless Handler
 * Endpoint: POST /api/auth/logout
 */

import {
  applyProductionCors,
  enforceRateLimit,
  extractAdminToken,
  revokeSignedToken,
  clearAdminSessionCookie,
  verifyCsrfRequest
} from "../_lib/route-guard.js";
import { getOrCreateRequestId, sendSafeError } from "../_lib/http.js";
import { recordAuditEvent } from "../_lib/commerce.js";

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendSafeError(res, 405, "Method not allowed. Use POST.", requestId);
  }

  if (!verifyCsrfRequest(req)) {
    return sendSafeError(res, 403, "Invalid CSRF token.", requestId);
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "auth_logout",
    max: 30,
    windowSeconds: 60,
    message: "Too many logout requests."
  });
  if (!rate.allowed) return;

  const token = extractAdminToken(req);
  if (token) {
    revokeSignedToken(token);
  }
  clearAdminSessionCookie(res);
  recordAuditEvent("ADMIN_LOGOUT", "admin", {}, "INFO", requestId);
  return res.status(200).json({ success: true, message: "Logged out successfully." });
}
