# Checkout Page Script Inventory & Integrity Policy (PCI DSS v4.0.1 Req. 6.4.3 & 11.6.1)

This document inventories, authorizes, and justifies every browser script executed on the payment page (`/checkout` / [checkout.html](file:///d:/Desktop/before%20final/checkout.html)).

No third-party marketing pixels, chat widgets, session recorders, A/B testing scripts, or inline `<script>` blocks are permitted on the checkout page. Content Security Policy (`vercel.json`, `netlify.toml`, and `server.js`) strictly restricts `/checkout` to:

```text
default-src 'self'; script-src 'self' https://js.stripe.com; frame-src 'self' https://js.stripe.com https://hooks.stripe.com; form-action 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; report-uri /api/security/csp-report;
```

## Authorized Checkout Scripts

| Script Path / URL | Origin / Host | Owner | Protection Mechanism | Written Business & Security Justification | Source SHA-256 Baseline |
|---|---|---|---|---|---|
| `js/theme-init.js` | `'self'` | MY STICKERZ ENSEIGNE | Strict CSP `'self'` + Repo integrity script | Prevents Flash of Unstyled Content (FOUC) by applying user's Dark/Light theme preference before paint without needing `'unsafe-inline'`. | `sha256-/Vivamflt4Sut2zZXQyP2paQydnpgo9z9PlI5nX3Kbk=` |
| `https://js.stripe.com/v3/` | `js.stripe.com` | Stripe, Inc. (PCI Level 1) | CSP allowlist (`https://js.stripe.com`) + `crossorigin="anonymous"` | Required to render Stripe Elements tokenized iframe (`#stripeCardElement`) and handle 3D Secure (SCA) challenges so raw PAN/CVV never touches merchant DOM or servers. Static SRI is omitted per Stripe PCI guidance because Stripe updates v3 dynamically with security patches. | Stripe Managed (Live v3) |
| `js/language-switch.js` | `'self'` | MY STICKERZ ENSEIGNE | Strict CSP `'self'` + Repo integrity script | Translates checkout summary labels and customer notices between French (`FR`) and English (`EN`). | `sha256-9gT3PlL+E+RcLhQJq3ccbKYGeDTmoMEjAyFcGwip5xg=` |
| `js/db.js` | `'self'` | MY STICKERZ ENSEIGNE | Strict CSP `'self'` + Repo integrity script | Reads authenticated customer session state from Supabase/portal to bind the checkout order to the logged-in customer record. | `sha256-K3Py4NwNdraCrJjERezGkFLNWwaBBBiiadKoYKmDZys=` |
| `js/script.js` | `'self'` | MY STICKERZ ENSEIGNE | Strict CSP `'self'` + Repo integrity script | Shared site navigation bar, mobile drawer, theme switch handler, and cart badge synchronization. | `sha256-+KOVUhA37c2AYF2uUvXXNO0Yn4yH44ShH5yGx6fJd+E=` |
| `js/checkout.js` | `'self'` | MY STICKERZ ENSEIGNE | Strict CSP `'self'` + Repo integrity script | Orchestrates checkout validation, generates deterministic `Idempotency-Key` headers, invokes Stripe `createPaymentMethod` & `handleNextAction`, and submits order payload to `/api/checkout/process`. | `sha256-5YJgXRTOm8mUHfuJ2rA7OZhTtUj4Y20pTGol+5G9QkA=` |

## Change Detection & Monitoring (PCI DSS Req. 11.6.1 Readiness)
1. **Automated Pre-Deploy / CI Integrity Verification**: Run `npm run verify:pci` ([scripts/verify-checkout-integrity.mjs](file:///d:/Desktop/before%20final/scripts/verify-checkout-integrity.mjs)), which fails non-zero if any unauthorized script URL, inline `<script>`, inline `on*=` handler, `javascript:` link, or permissive CSP (`'unsafe-inline'` in `script-src`) appears on checkout.
2. **Real-Time Browser Violation Reporting**: Both global and scoped checkout CSP headers include `report-uri /api/security/csp-report`, logging unexpected script/header violations to structured security logs (`CSP_VIOLATION_REPORTED`).
