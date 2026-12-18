/**
 * MY STICKERZ ENSEIGNE — Protected Serverless Admin Event Logs Handler
 * Endpoint: GET /api/admin/logs
 */

import { applyProductionCors, enforceRateLimit, verifyAdminRequest } from "../_lib/route-guard.js";
import { getOrCreateRequestId, sendSafeError } from "../_lib/http.js";
import { getAuditEvents, recordAuditEvent } from "../_lib/commerce.js";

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
    prefix: "admin_logs",
    max: 60,
    windowSeconds: 60,
    message: "Too many admin log requests. Please retry shortly."
  });
  if (!rate.allowed) return;

  const adminSession = verifyAdminRequest(req);
  if (!adminSession) {
    return sendSafeError(res, 401, "Admin authorization required.", requestId);
  }

  const logs = getAuditEvents(100);
  if (logs.length === 0) {
    recordAuditEvent("ADMIN_LOGS_VIEWED", adminSession.email, {}, "INFO", requestId);
  }

  return res.status(200).json({ success: true, logs: getAuditEvents(100) });
}
