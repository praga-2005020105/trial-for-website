/**
 * MY STICKERZ ENSEIGNE — Session verification endpoint
 * Endpoint: GET /api/auth/me
 */

import { applyProductionCors, enforceRateLimit, verifyAdminRequest } from "../_lib/route-guard.js";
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

  const rate = await enforceRateLimit(req, res, {
    prefix: "auth_me",
    max: 60,
    windowSeconds: 60,
    message: "Too many session verification requests. Please slow down."
  });
  if (!rate.allowed) return;

  const session = verifyAdminRequest(req);
  if (!session) {
    return res.status(401).json({ authenticated: false, error: "Unauthenticated." });
  }

  return res.status(200).json({
    authenticated: true,
    session: {
      email: session.email,
      name: session.name,
      role: session.role
    }
  });
}
