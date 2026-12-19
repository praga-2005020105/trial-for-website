/**
 * MY STICKERZ ENSEIGNE — CSRF Token Issuance Endpoint
 * Endpoint: GET /api/auth/csrf
 */

import { applyProductionCors, issueCsrfCookie } from "../_lib/route-guard.js";
import { getOrCreateRequestId, sendSafeError } from "../_lib/http.js";

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (applyProductionCors(req, res, ["GET", "OPTIONS"])) {
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendSafeError(res, 405, "Method not allowed. Use GET.", requestId);
  }

  const csrfToken = issueCsrfCookie(res);
  return res.status(200).json({ success: true, csrfToken });
}
