/**
 * MY STICKERZ ENSEIGNE — Admin Logout Serverless Handler
 * Endpoint: POST /api/auth/logout
 */

import { applyProductionCors, clearAdminSessionCookie } from "../_lib/route-guard.js";

export default async function handler(req, res) {
  if (applyProductionCors(req, res, ["POST", "OPTIONS"])) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, error: "Method not allowed. Use POST." });
  }

  clearAdminSessionCookie(res);
  return res.status(200).json({ success: true, message: "Logged out successfully." });
}
