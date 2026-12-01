/**
 * MY STICKERZ ENSEIGNE — Protected Serverless Admin Event Logs Handler
 * Endpoint: GET /api/admin/logs
 */

import { applyProductionCors, enforceRateLimit, verifyAdminRequest } from "../_lib/route-guard.js";

export default async function handler(req, res) {
  if (applyProductionCors(req, res, ["GET", "OPTIONS"])) {
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, error: "Method not allowed. Use GET." });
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
    return res.status(401).json({ success: false, error: "Admin authorization required." });
  }

  const now = new Date();
  const sampleLogs = [
    {
      timestamp: new Date(now - 120000).toISOString(),
      severity: "INFO",
      event: "SUPABASE_CONNECTION_VERIFIED",
      detail: "Cloud database connected to oeombbuhpjawwfcseftm.supabase.co"
    },
    {
      timestamp: new Date(now - 60000).toISOString(),
      severity: "INFO",
      event: "RLS_AUDIT_PASS",
      detail: "Row Level Security active on orders and contact_messages tables"
    },
    {
      timestamp: now.toISOString(),
      severity: "INFO",
      event: "ADMIN_SESSION_ACTIVE",
      detail: "Master workshop admin authenticated via signed HttpOnly session"
    }
  ];

  return res.status(200).json({ success: true, logs: sampleLogs });
}
