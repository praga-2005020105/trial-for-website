/**
 * MY STICKERZ ENSEIGNE — Protected Serverless Admin Orders Endpoint
 * Endpoint: GET / PATCH /api/admin/orders
 * Returns or updates workshop orders only for cryptographically verified admins.
 */

import { applyProductionCors, enforceRateLimit, verifyAdminRequest } from "../_lib/route-guard.js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "https://oeombbuhpjawwfcseftm.supabase.co";
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_vh7pw-l0HCPpiM18kdNvIg_GijEkR_d";

const VALID_ORDER_STATUSES = new Set([
  "Pending BAT",
  "BAT Validated",
  "Production",
  "Shipped",
  "Delivered"
]);

async function getAdminSupabaseBearer() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
  const adminEmail = process.env.ADMIN_EMAIL || "mystickerz75@gmail.com";
  const adminPassword = process.env.ADMIN_PASSWORD || "";
  if (adminEmail && adminPassword) {
    try {
      const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: adminEmail,
          password: adminPassword
        })
      });
      if (authRes.ok) {
        const data = await authRes.json();
        if (data && data.access_token) return data.access_token;
      }
    } catch (e) {
      console.warn("[ADMIN ORDERS] Supabase admin auth warning:", e.message);
    }
  }
  return SUPABASE_KEY;
}

export default async function handler(req, res) {
  if (applyProductionCors(req, res, ["GET", "PATCH", "OPTIONS"])) {
    return;
  }

  if (req.method !== "GET" && req.method !== "PATCH") {
    res.setHeader("Allow", "GET, PATCH");
    return res.status(405).json({ success: false, error: "Method not allowed. Use GET or PATCH." });
  }

  const rate = await enforceRateLimit(req, res, {
    prefix: "admin_orders",
    max: 60,
    windowSeconds: 60,
    message: "Too many admin order requests. Please retry shortly."
  });
  if (!rate.allowed) return;

  const adminSession = verifyAdminRequest(req);
  if (!adminSession) {
    return res.status(401).json({ success: false, error: "Admin authorization required." });
  }

  try {
    const bearerToken = await getAdminSupabaseBearer();

    if (req.method === "PATCH") {
      const { orderNumber, status } = req.body || {};
      const cleanOrderNumber = String(orderNumber || "").trim();
      const cleanStatus = String(status || "").trim();

      if (!cleanOrderNumber || !VALID_ORDER_STATUSES.has(cleanStatus)) {
        return res.status(400).json({ success: false, error: "Invalid orderNumber or status value." });
      }

      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/orders?order_number=eq.${encodeURIComponent(cleanOrderNumber)}`,
        {
          method: "PATCH",
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${bearerToken}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal"
          },
          body: JSON.stringify({ status: cleanStatus })
        }
      );

      if (!patchRes.ok) {
        return res.status(patchRes.status).json({
          success: false,
          error: "Could not update order status in cloud database."
        });
      }

      return res.status(200).json({ success: true, orderNumber: cleanOrderNumber, status: cleanStatus });
    }

    const sbRes = await fetch(`${SUPABASE_URL}/rest/v1/orders?select=*&order=created_at.desc`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${bearerToken}`
      }
    });

    if (sbRes.ok) {
      const orders = await sbRes.json();
      return res.status(200).json({ success: true, orders: Array.isArray(orders) ? orders : [] });
    }

    const errText = await sbRes.text();
    console.error("[ADMIN ORDERS FETCH ERROR]", sbRes.status, errText);
    return res.status(200).json({ success: true, orders: [] });
  } catch (err) {
    console.error("[ADMIN ORDERS API ERROR]:", err.message);
    return res.status(500).json({ success: false, error: "Internal error processing admin orders." });
  }
}
