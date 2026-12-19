/**
 * MY STICKERZ ENSEIGNE — Content Security Policy (CSP) Violation Report Collector
 * Endpoint: POST /api/security/csp-report
 */

import { enforceRateLimit } from "../_lib/route-guard.js";
import { getOrCreateRequestId, logStructured } from "../_lib/http.js";
import { recordAuditEvent } from "../_lib/commerce.js";

export default async function handler(req, res) {
  const requestId = getOrCreateRequestId(req, res);

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "csp_report",
    max: 60,
    windowSeconds: 60,
    message: "Too many CSP reports."
  });
  if (!rate.allowed) return;

  const raw = req.body || {};
  const report = raw["csp-report"] || raw.body || raw;
  const sanitized = {
    documentUri: String(report["document-uri"] || report.documentURL || "").slice(0, 120),
    violatedDirective: String(report["violated-directive"] || report.effectiveDirective || "").slice(0, 80),
    blockedUri: String(report["blocked-uri"] || report.blockedURL || "").slice(0, 160)
  };

  logStructured("WARNING", "CSP_VIOLATION_REPORTED", sanitized, requestId);
  recordAuditEvent("CSP_VIOLATION_REPORTED", "browser", sanitized, "WARNING", requestId);
  return res.status(204).end();
}
