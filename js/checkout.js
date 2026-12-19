/**
 * @license
 * MY STICKERZ ENSEIGNE — Externalized PCI-DSS v4.0.1 Checkout Controller
 * Zero inline scripts; uses Stripe Elements tokenization & Idempotency-Key headers.
 */
document.addEventListener("DOMContentLoaded", function () {
    const enBtn = document.getElementById("btn-lang-en");
    const frBtn = document.getElementById("btn-lang-fr");
    if (enBtn && typeof window.setLang === "function") {
        enBtn.addEventListener("click", () => window.setLang("en"));
    }
    if (frBtn && typeof window.setLang === "function") {
        frBtn.addEventListener("click", () => window.setLang("fr"));
    }

    const form = document.getElementById("checkoutForm");
    const itemsContainer = document.getElementById("checkoutItems");
    const subtotalEl = document.getElementById("checkoutSubtotal");
    const shippingEl = document.getElementById("checkoutShipping");
    const tvaEl = document.getElementById("checkoutTva");
    const totalEl = document.getElementById("checkoutTotal");
    const cardFields = document.getElementById("cardFields");
    const placeOrderBtn = document.getElementById("placeOrderButton");
    const errorMsg = document.getElementById("checkoutErrorMsg");

    function getCart() {
        try { return JSON.parse(localStorage.getItem("veloraCart")) || []; } catch (e) { return []; }
    }

    function calculateTotals(cart) {
        const subtotalCents = cart.reduce((s, i) => s + Math.round((Number(i.price) || 0) * 100) * (parseInt(i.quantity, 10) || 1), 0);
        const shippingCents = subtotalCents > 0 ? 1000 : 0;
        const taxableCents = subtotalCents + shippingCents;
        const tvaCents = Math.round((taxableCents * 20) / 100);
        return {
            subtotal: subtotalCents / 100,
            shipping: shippingCents / 100,
            tva: tvaCents / 100,
            total: (taxableCents + tvaCents) / 100
        };
    }

    function getOrCreateCheckoutIdempotencyKey(cart, email, paymentMethod) {
        const fingerprint = JSON.stringify({
            email: String(email || "").toLowerCase(),
            paymentMethod,
            items: cart.map((i) => ({ id: i.id, qty: i.quantity, p: i.price, text: i.customText || "" }))
        });
        const storageKey = "mse_checkout_idem";
        try {
            const existing = JSON.parse(sessionStorage.getItem(storageKey) || "null");
            if (existing && existing.fingerprint === fingerprint && existing.key) {
                return existing.key;
            }
        } catch (e) {}
        const newKey = (window.crypto && typeof window.crypto.randomUUID === "function")
            ? "idem_" + window.crypto.randomUUID()
            : "idem_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint, key: newKey }));
        } catch (e) {}
        return newKey;
    }

    function clearCheckoutIdempotencyKey() {
        try { sessionStorage.removeItem("mse_checkout_idem"); } catch (e) {}
    }

    function getItemSpecificationLines(it, isHtml = false) {
        const lines = [];
        const opt = Array.isArray(it.options) ? (it.options[0] && typeof it.options[0] === "object" ? it.options[0] : {}) : (it.options || {});

        if (it.customText) lines.push({ label: "Texte / Text", value: `"${it.customText}"` });
        const fontVal = it.font || opt.font;
        if (fontVal) lines.push({ label: "Police / Font", value: fontVal });
        const sizeVal = it.dimensions || it.estimatedDimensions || it.size || opt.dimensions || (opt.widthCm && opt.heightCm ? `${opt.widthCm} × ${opt.heightCm} cm` : opt.sizeTier);
        if (sizeVal) lines.push({ label: "Dimensions / Size", value: sizeVal });
        const colorVal = it.color || it.colorName || opt.colorName || opt.colorHex;
        if (colorVal) lines.push({ label: "Couleur / Color", value: colorVal });
        const thicknessVal = it.thickness || opt.thickness;
        if (thicknessVal) lines.push({ label: "Épaisseur / Relief", value: thicknessVal });
        const materialVal = it.material || opt.substrate || opt.stickerSubstrate;
        if (materialVal) lines.push({ label: "Matériau / Material", value: materialVal });
        const cutVal = it.acrylicCut || opt.cutStyle || opt.cut;
        if (cutVal) lines.push({ label: "Découpe support / Cut", value: cutVal });
        const backingColor = it.acrylicColor || opt.finishStyle || opt.sheen;
        if (backingColor) lines.push({ label: "Finition support / Backing", value: backingColor });
        const envVal = it.environment || (opt.waterproof === "outdoor" ? "Outdoor (IP67 Étanche)" : (opt.waterproof === "indoor" ? "Indoor (IP20)" : opt.waterproof));
        if (envVal) lines.push({ label: "Usage / Environment", value: envVal });
        const dimmerVal = it.dimmer || opt.dimmer;
        if (dimmerVal) lines.push({ label: "Variateur / Dimmer", value: dimmerVal });
        if (opt.plugType) lines.push({ label: "Prise / Power Plug", value: opt.plugType });
        if (opt.cableStyle) lines.push({ label: "Câble / Lead Cable", value: opt.cableStyle });
        if (opt.ledKelvin) lines.push({ label: "Température LED / Kelvin", value: opt.ledKelvin });
        if (opt.transformerIncluded) lines.push({ label: "Transformateur / PSU", value: "Inclus (12V/24V IP67)" });
        const mountVal = it.mounting || opt.mounting || opt.fixing;
        if (mountVal) lines.push({ label: "Fixation / Mounting", value: mountVal });
        if (opt.standoffOffset && (!mountVal || !String(mountVal).includes(opt.standoffOffset))) lines.push({ label: "Déport / Standoff Offset", value: opt.standoffOffset });
        if (opt.acrylicPreset) lines.push({ label: "Format Plaque / Preset", value: opt.acrylicPreset });
        if (opt.acrylicMarking) lines.push({ label: "Procédé Marquage / Method", value: opt.acrylicMarking });
        if (opt.acrylicPreDrill) lines.push({ label: "Perçage Plaque / Holes", value: "Pre-drilled + Standoff Caps" });
        if (opt.ralCode && (!it.finish || !String(it.finish).includes(opt.ralCode))) lines.push({ label: "Code RAL", value: opt.ralCode });
        const finishVal = it.finish || opt.lighting;
        if (finishVal) lines.push({ label: "Finition & Éclairage", value: finishVal });
        if (opt.faces) lines.push({ label: "Faces", value: opt.faces });
        if (opt.shape) lines.push({ label: "Forme / Shape", value: opt.shape });
        if (opt.profileDepth) lines.push({ label: "Épaisseur Caisson / Depth", value: opt.profileDepth });
        if (opt.frameColor) lines.push({ label: "Cadre RAL / Frame", value: opt.frameColor });
        if (opt.lamination && (!finishVal || !String(finishVal).includes(opt.lamination))) lines.push({ label: "Pelliculage / Lamination", value: opt.lamination });
        if (opt.drilling) lines.push({ label: "Coins & Perçage / Drilling", value: opt.drilling });
        if (opt.awningCoffre) lines.push({ label: "Coffre / Cassette", value: opt.awningCoffre });
        if (opt.awningProjection) lines.push({ label: "Avancée / Projection", value: opt.awningProjection });
        if (opt.awningValance) lines.push({ label: "Lambrequin / Valance", value: "Custom Printed (+€65)" });
        if (opt.awningLedArms) lines.push({ label: "LED Bras / Arm LEDs", value: "Integrated LEDs (+€110)" });
        if (opt.awningSensor) lines.push({ label: "Capteur / Sensor", value: "Somfy Eolis Wind & Sun (+€95)" });
        if (opt.ceilingSystem) lines.push({ label: "Système Plafond / Ceiling", value: opt.ceilingSystem });
        if (opt.ceilingPerimeterLed) lines.push({ label: "Gorge LED Périphérique", value: "Incluse (+€140)" });
        if (opt.makeModel) lines.push({ label: "Véhicule / Modèle", value: opt.year ? `${opt.makeModel} (${opt.year})` : opt.makeModel });
        if (opt.coverage) lines.push({ label: "Couverture / Coverage", value: opt.coverage });
        if (opt.vinylGrade) lines.push({ label: "Gamme Vinyle / Film", value: opt.vinylGrade });
        if (opt.squeegeeKit) lines.push({ label: "Kit Pose / Tools", value: "DIY Felt Squeegee Kit (+€15)" });
        if (opt.stickerShape) lines.push({ label: "Forme Sticker / Shape", value: opt.stickerShape });
        if (opt.stickerFormat) lines.push({ label: "Conditionnement / Format", value: opt.stickerFormat });
        if (opt.rollDirection) lines.push({ label: "Sens Rouleau / Roll Winding", value: opt.rollDirection });
        if (opt.prepress) lines.push({ label: "BAT Studio / Prepress", value: "Relecture & Vectorisation incluse" });
        if (opt.installation) lines.push({ label: "Pose / Installation", value: opt.installation });
        const extraServices = [
            opt.electricalAddon ? "Raccordement électrique (+€180)" : "",
            opt.surveyAddon ? "Relevé sur site (+€120)" : "",
            opt.frameAddon ? "Cadre alu plié (+€80/ml)" : "",
            opt.diffuserAddon ? "Face PMMA (+€50/m²)" : ""
        ].filter(Boolean);
        if (extraServices.length) lines.push({ label: "Services Atelier", value: extraServices.join(" · ") });
        const fileVal = it.fileName || opt.fileName;
        if (fileVal) lines.push({ label: "Fichier maquette / Artwork", value: fileVal });
        const notesVal = it.designNotes || opt.designNotes;
        if (notesVal) lines.push({ label: "Instructions atelier / Notes", value: notesVal });

        if (isHtml) {
            return lines.map(l => {
                const isDim = l.label.includes("Dimensions");
                const isCustom = isDim && (/custom|sur-mesure/i.test(l.value));
                const bg = isCustom ? "background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;font-weight:600;" : "background:#f3f4f6;color:#374151;";
                return `<span style="display:inline-block;margin-right:8px;margin-bottom:3px;${bg}padding:2px 7px;border-radius:4px;font-size:11px;"><strong>${escapeHtml(l.label)}:</strong> ${escapeHtml(l.value)}</span>`;
            }).join("");
        }
        return lines.map(l => `   • ${l.label}: ${l.value}`).join("\n");
    }

    function escapeHtml(str) {
        if (!str) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function renderCheckoutItems() {
        const cart = getCart();
        if (!cart.length) {
            itemsContainer.innerHTML = "<p style='color:#777;font-size:13px;'>Your cart is empty. <a href='products.html' style='text-decoration:underline;'>Browse products</a></p>";
            subtotalEl.textContent = "0,00 € HT";
            shippingEl.textContent = "0,00 € HT";
            if (tvaEl) tvaEl.textContent = "0,00 €";
            totalEl.textContent = "0,00 € TTC";
            return;
        }

        const { subtotal, shipping, tva, total } = calculateTotals(cart);

        itemsContainer.innerHTML = cart.map(item => {
            const itemTotal = ((Math.round((Number(item.price) || 0) * 100) * (parseInt(item.quantity, 10) || 1)) / 100);
            const specsHtml = getItemSpecificationLines(item, true);

            return `
                <div style="display:flex;justify-content:space-between;padding:12px 0;border-bottom:1px solid #eee;font-size:13px;">
                    <div style="flex:1;padding-right:15px;">
                        <strong>${escapeHtml(item.name)}</strong> × ${parseInt(item.quantity, 10) || 1}
                        ${specsHtml ? `<div style='margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;'>${specsHtml}</div>` : ""}
                    </div>
                    <strong style="white-space:nowrap;">${itemTotal.toFixed(2)} € HT</strong>
                </div>
            `;
        }).join("");

        subtotalEl.textContent = `${subtotal.toFixed(2)} € HT`;
        shippingEl.textContent = `${shipping.toFixed(2)} € HT`;
        if (tvaEl) tvaEl.textContent = `${tva.toFixed(2)} €`;
        totalEl.textContent = `${total.toFixed(2)} € TTC`;
    }

    renderCheckoutItems();

    function getActiveCustomer() {
        if (window.DB && typeof window.DB.getCurrentCustomer === "function") {
            const c = window.DB.getCurrentCustomer();
            if (c && c.email) return c;
        }
        try {
            const raw = localStorage.getItem("mse_customer_session");
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.email) return parsed;
                if (parsed && parsed.user && parsed.user.email) return parsed.user;
            }
        } catch (e) {}
        return null;
    }

    const activeCustomer = getActiveCustomer();
    const authBanner = document.getElementById("checkoutAuthBanner");
    const isFrench = (window.getCurrentLanguage && window.getCurrentLanguage() === "fr") || document.documentElement.lang === "fr";

    if (activeCustomer) {
        if (authBanner) {
            const custName = activeCustomer.name || activeCustomer.fullName || (activeCustomer.email ? activeCustomer.email.split("@")[0] : "Client");
            authBanner.innerHTML = `
                <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 18px;margin-bottom:24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;box-shadow:0 1px 4px rgba(0,0,0,0.02);">
                    <div style="display:flex;align-items:center;gap:12px;">
                        <span style="font-size:22px;color:#16a34a;line-height:1;">✓</span>
                        <div>
                            <span style="font-size:13px;color:#166534;font-weight:700;">
                                ${isFrench ? "Connecté en tant que" : "Signed in as"} ${escapeHtml(custName)}
                            </span>
                            <div style="font-size:12px;color:#15803d;margin-top:2px;">
                                ${escapeHtml(activeCustomer.email)} · ${isFrench ? "Votre commande sera automatiquement liée à votre espace client" : "Order will be linked to your account"}
                            </div>
                        </div>
                    </div>
                    <a href="login.html?redirect=checkout.html" style="font-size:12px;color:#15803d;font-weight:700;text-decoration:underline;">
                        ${isFrench ? "Changer de compte" : "Switch Account"}
                    </a>
                </div>
            `;
        }

        if (activeCustomer.name && document.getElementById("firstName")) {
            const parts = activeCustomer.name.trim().split(" ");
            document.getElementById("firstName").value = parts[0] || "";
            if (parts.length > 1 && document.getElementById("lastName")) {
                document.getElementById("lastName").value = parts.slice(1).join(" ");
            }
        }
        if (activeCustomer.email && document.getElementById("email")) {
            document.getElementById("email").value = activeCustomer.email;
            document.getElementById("email").readOnly = true;
            document.getElementById("email").style.background = "#f9fafb";
            document.getElementById("email").title = isFrench ? "Lié à votre compte connecté" : "Linked to your signed-in account";
        }
        if (activeCustomer.phone && document.getElementById("phone")) {
            document.getElementById("phone").value = activeCustomer.phone;
        }
    } else {
        if (authBanner) {
            authBanner.innerHTML = `
                <div style="background:#fffbeb;border:2px solid #f59e0b;border-radius:10px;padding:20px 22px;margin-bottom:26px;box-shadow:0 4px 18px rgba(245, 158, 11, 0.1);">
                    <div style="display:flex;align-items:flex-start;gap:14px;">
                        <span style="font-size:26px;line-height:1;color:#111;"><i class="fa-solid fa-user-lock"></i></span>
                        <div style="flex:1;">
                            <h3 style="font-size:16px;font-weight:700;color:#92400e;margin:0 0 6px;">
                                ${isFrench ? "Connexion requise pour passer commande" : "Sign In Required to Place an Order"}
                            </h3>
                            <p style="font-size:13px;color:#78350f;margin:0 0 16px;line-height:1.5;">
                                ${isFrench
                                    ? "Pour valider votre commande et assurer le suivi de production de votre Bon à Tirer (BAT) en atelier, vous devez être connecté à votre compte client."
                                    : "To place your custom signage order and track workshop fabrication and digital proofs (BAT), you must sign in or create an account."}
                            </p>
                            <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
                                <a href="login.html?redirect=checkout.html" class="btn btn-dark" style="padding:10px 22px;font-size:13px;font-weight:700;text-decoration:none;">
                                    ${isFrench ? "Se connecter →" : "Sign In →"}
                                </a>
                                <a href="signup.html?redirect=checkout.html" class="btn" style="border:1px solid #d97706;color:#92400e;background:#ffffff;padding:10px 20px;font-size:13px;font-weight:700;text-decoration:none;">
                                    ${isFrench ? "Créer un compte client" : "Create Customer Account"}
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        if (placeOrderBtn) {
            placeOrderBtn.textContent = isFrench ? "Se connecter pour commander" : "Sign In to Place Order";
            placeOrderBtn.style.background = "#d97706";
        }
    }

    // Stripe Elements PCI-DSS Tokenized Card Mounting
    const STRIPE_PUBLISHABLE_KEY = window.STRIPE_PUBLISHABLE_KEY || "pk_test_TYooMQauvdEDq54NiTphI7jx";
    let stripeInstance = null;
    let stripeCard = null;

    try {
        if (window.Stripe) {
            stripeInstance = window.Stripe(STRIPE_PUBLISHABLE_KEY);
            const elements = stripeInstance.elements();
            stripeCard = elements.create("card", {
                style: {
                    base: {
                        color: "#111827",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSmoothing: "antialiased",
                        fontSize: "14px",
                        "::placeholder": { color: "#9ca3af" }
                    },
                    invalid: { color: "#dc2626", iconColor: "#dc2626" }
                }
            });
            const cardMount = document.getElementById("stripeCardElement");
            if (cardMount) {
                stripeCard.mount("#stripeCardElement");
                stripeCard.on("change", function (event) {
                    const displayError = document.getElementById("stripeCardErrors");
                    if (displayError) {
                        if (event.error) {
                            displayError.textContent = event.error.message;
                            displayError.style.display = "block";
                        } else {
                            displayError.textContent = "";
                            displayError.style.display = "none";
                        }
                    }
                });
            }
        }
    } catch (e) {
        console.warn("[Stripe] Elements initialization:", e);
    }

    document.querySelectorAll('input[name="payment"]').forEach(radio => {
        radio.addEventListener("change", function () {
            const val = this.value;
            cardFields.style.display = (val === "card") ? "block" : "none";
            if (val === "whatsapp") {
                placeOrderBtn.textContent = "Send Order Directly via WhatsApp";
                placeOrderBtn.style.background = "#25d366";
            } else if (val === "paypal") {
                placeOrderBtn.textContent = "Confirm PayPal Test Order";
                placeOrderBtn.style.background = "#003087";
            } else {
                placeOrderBtn.textContent = "Confirm & Place Order";
                placeOrderBtn.style.background = "#111111";
            }
        });
    });

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (placeOrderBtn.disabled) return;
        errorMsg.style.display = "none";

        const currentCust = getActiveCustomer();
        if (!currentCust) {
            const isFr = (window.getCurrentLanguage && window.getCurrentLanguage() === "fr") || document.documentElement.lang === "fr";
            errorMsg.innerHTML = isFr
                ? `<strong>Connexion obligatoire :</strong> Vous devez être connecté pour finaliser votre commande. Redirection en cours vers la page de connexion...`
                : `<strong>Sign In Required:</strong> You must be signed in to complete your order. Redirecting to login...`;
            errorMsg.style.display = "block";
            errorMsg.scrollIntoView({ behavior: "smooth", block: "center" });
            setTimeout(() => { window.location.href = "login.html?redirect=checkout.html"; }, 800);
            return;
        }

        const cart = getCart();
        if (!cart.length) {
            errorMsg.textContent = "Your cart is empty. Please add a product first.";
            errorMsg.style.display = "block";
            return;
        }

        const required = form.querySelectorAll("[required]");
        let valid = true;
        required.forEach(input => {
            if (!input.value.trim()) {
                input.style.borderColor = "#e00";
                valid = false;
            } else {
                input.style.borderColor = "#ccc";
            }
        });

        if (!valid) {
            errorMsg.textContent = "Please fill in all required shipping and contact fields.";
            errorMsg.style.display = "block";
            return;
        }

        const { subtotal, shipping, total } = calculateTotals(cart);
        const paymentMethod = form.querySelector('input[name="payment"]:checked')?.value || "card";

        const customer = {
            firstName: document.getElementById("firstName").value.trim(),
            lastName: document.getElementById("lastName").value.trim(),
            company: document.getElementById("company").value.trim(),
            email: document.getElementById("email").value.trim().toLowerCase(),
            address: document.getElementById("address").value.trim(),
            city: document.getElementById("city").value.trim(),
            state: document.getElementById("state").value.trim(),
            postcode: document.getElementById("postcode").value.trim(),
            country: document.getElementById("country").value,
            phone: document.getElementById("phone").value.trim()
        };

        let stripePaymentMethodId = null;
        if (paymentMethod === "card") {
            if (!stripeInstance || !stripeCard) {
                errorMsg.textContent = "Secure card module could not load. Please refresh the page or use Direct Workshop Order (WhatsApp).";
                errorMsg.style.display = "block";
                return;
            }

            placeOrderBtn.disabled = true;
            placeOrderBtn.textContent = "Securing card with Stripe...";
            const { paymentMethod: stripePm, error } = await stripeInstance.createPaymentMethod({
                type: "card",
                card: stripeCard,
                billing_details: {
                    name: `${customer.firstName} ${customer.lastName}`.trim(),
                    email: customer.email,
                    phone: customer.phone,
                    address: {
                        line1: customer.address,
                        city: customer.city,
                        postal_code: customer.postcode,
                        country: customer.country
                    }
                }
            });

            if (error) {
                placeOrderBtn.disabled = false;
                placeOrderBtn.textContent = "Confirm & Place Order";
                const displayError = document.getElementById("stripeCardErrors");
                if (displayError) {
                    displayError.textContent = error.message;
                    displayError.style.display = "block";
                }
                return;
            }
            stripePaymentMethodId = stripePm ? stripePm.id : null;
        }

        const idempotencyKey = getOrCreateCheckoutIdempotencyKey(cart, customer.email, paymentMethod);
        const orderPayload = {
            customer,
            items: cart,
            payment: paymentMethod,
            paymentMethodId: stripePaymentMethodId,
            policyAccepted: true,
            policyVersion: "CGV-2026-12-v1",
            billingCountry: customer.country,
            idempotencyKey
        };

        try {
            placeOrderBtn.disabled = true;
            placeOrderBtn.textContent = "Securing transaction...";

            let res = await fetch("/api/checkout/process", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Idempotency-Key": idempotencyKey
                },
                body: JSON.stringify(orderPayload)
            });
            let result = await res.json();

            if (result.requiresAction && result.clientSecret && stripeInstance) {
                placeOrderBtn.textContent = "Verifying 3D Secure with your bank...";
                const nextAction = await stripeInstance.handleNextAction({ clientSecret: result.clientSecret });

                if (nextAction.error) {
                    placeOrderBtn.disabled = false;
                    placeOrderBtn.textContent = "Confirm & Place Order";
                    const displayError = document.getElementById("stripeCardErrors");
                    if (displayError) {
                        displayError.textContent = nextAction.error.message || "3D Secure authentication failed.";
                        displayError.style.display = "block";
                    }
                    return;
                }

                res = await fetch("/api/checkout/process", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        action: "verify_intent",
                        customer,
                        orderNumber: result.orderNumber,
                        paymentIntentId: result.paymentIntentId
                    })
                });
                result = await res.json();
            }

            if (!res.ok || result.success === false) {
                if (result.stayOnPage) {
                    placeOrderBtn.disabled = false;
                    placeOrderBtn.textContent = paymentMethod === "whatsapp"
                        ? "Send Order Directly via WhatsApp"
                        : (paymentMethod === "paypal" ? "Confirm PayPal Test Order" : "Confirm & Place Order");
                    errorMsg.textContent = result.error || "Unable to process checkout. Please try another option.";
                    errorMsg.style.display = "block";
                    errorMsg.scrollIntoView({ behavior: "smooth", block: "center" });
                    return;
                }

                localStorage.setItem("veloraFailedOrder", JSON.stringify({
                    customer: { email: customer.email, firstName: customer.firstName, lastName: customer.lastName },
                    items: cart,
                    error: "Payment declined",
                    date: new Date().toISOString()
                }));
                window.location.href = result.redirectUrl || "payment-failed.html";
                return;
            }

            clearCheckoutIdempotencyKey();
            const finalOrderTotal = Number(result.verifiedTotal) || total;
            const orderData = {
                orderNumber: result.orderNumber,
                items: cart,
                subtotal,
                shipping,
                total: finalOrderTotal,
                payment: paymentMethod,
                paymentStatus: result.paymentStatus || "pending",
                customer,
                date: new Date().toISOString()
            };

            localStorage.setItem("veloraLastOrder", JSON.stringify(orderData));
            localStorage.removeItem("veloraCart");

            if (window.DB && window.DB.saveOrder) {
                await window.DB.saveOrder(orderData);
            }

            await sendOrderDispatchNotification(orderData);
            await sendCustomerReceiptNotification(orderData);

            if (paymentMethod === "whatsapp") {
                let msg = `Bonjour MY STICKERZ ENSEIGNE,\n\nJe confirme ma commande *#${orderData.orderNumber}* :\n`;
                cart.forEach((it, idx) => {
                    msg += `\n${idx + 1}. *${it.name}* (x${it.quantity}) - €${(it.price * it.quantity).toFixed(2)}`;
                    const specs = getItemSpecificationLines(it, false);
                    if (specs) msg += `\n${specs}`;
                });
                msg += `\n\n*Total:* €${finalOrderTotal.toFixed(2)}`;
                msg += `\n*Client:* ${customer.firstName} ${customer.lastName} (${customer.phone})`;

                window.open(`https://wa.me/33698710050?text=${encodeURIComponent(msg)}`, "_blank");
            }
            window.location.href = "success.html";
        } catch (err) {
            if (paymentMethod !== "whatsapp" && paymentMethod !== "paypal") {
                placeOrderBtn.disabled = false;
                placeOrderBtn.textContent = "Confirm & Place Order";
                errorMsg.textContent = "Connection error while securing card payment. No charge was made — please retry or choose Direct Workshop Order (WhatsApp).";
                errorMsg.style.display = "block";
                errorMsg.scrollIntoView({ behavior: "smooth", block: "center" });
                return;
            }

            const fallbackOrderNumber = "ORD-" + Date.now().toString(36).toUpperCase();
            const orderData = {
                orderNumber: fallbackOrderNumber,
                items: cart,
                subtotal,
                shipping,
                total,
                payment: paymentMethod,
                paymentStatus: "pending",
                customer,
                date: new Date().toISOString()
            };
            localStorage.setItem("veloraLastOrder", JSON.stringify(orderData));
            localStorage.removeItem("veloraCart");

            if (window.DB && window.DB.saveOrder) {
                await window.DB.saveOrder(orderData);
            }
            await sendOrderDispatchNotification(orderData);
            await sendCustomerReceiptNotification(orderData);

            if (paymentMethod === "whatsapp") {
                let msg = `Bonjour MY STICKERZ ENSEIGNE,\n\nJe confirme ma commande *#${fallbackOrderNumber}* :\n`;
                cart.forEach((it, idx) => {
                    msg += `\n${idx + 1}. *${it.name}* (x${it.quantity}) - ${(it.price * it.quantity).toFixed(2)} € HT`;
                    const specs = getItemSpecificationLines(it, false);
                    if (specs) msg += `\n${specs}`;
                });
                msg += `\n\n*Total TTC:* ${total.toFixed(2)} €`;
                msg += `\n*Client:* ${customer.firstName} ${customer.lastName} (${customer.phone})`;
                window.open(`https://wa.me/33698710050?text=${encodeURIComponent(msg)}`, "_blank");
            }
            window.location.href = "success.html";
        }
    });

    async function sendOrderDispatchNotification(orderData) {
        try {
            const targetAdminEmail = "pragadeeshp63@gmail.com";
            let orderSummary = `NOUVELLE COMMANDE REÇUE / NEW ORDER NOTIFICATION: #${orderData.orderNumber}\n`;
            orderSummary += `==================================================\n`;
            orderSummary += `Admin Recipient: ${targetAdminEmail}\n\n`;
            orderSummary += `CLIENT DETAILS:\n`;
            orderSummary += `Name: ${orderData.customer.firstName} ${orderData.customer.lastName}\n`;
            if (orderData.customer.company) orderSummary += `Company: ${orderData.customer.company}\n`;
            orderSummary += `Email: ${orderData.customer.email}\n`;
            orderSummary += `Phone: ${orderData.customer.phone}\n`;
            orderSummary += `Shipping Address:\n`;
            orderSummary += `${orderData.customer.address}, ${orderData.customer.city} ${orderData.customer.postcode}, ${orderData.customer.country}\n\n`;
            orderSummary += `PAYMENT & TOTALS:\n`;
            orderSummary += `Payment Method: ${String(orderData.payment).toUpperCase()}\n`;
            orderSummary += `Subtotal: €${Number(orderData.subtotal).toFixed(2)}\n`;
            orderSummary += `Shipping: €${Number(orderData.shipping).toFixed(2)}\n`;
            orderSummary += `TOTAL: €${Number(orderData.total).toFixed(2)}\n\n`;
            orderSummary += `ARTICLES COMMANDÉS / ORDERED ITEMS & COMPLETE SPECIFICATIONS:\n`;
            (orderData.items || []).forEach((it, idx) => {
                orderSummary += `\n${idx + 1}. ${it.name} (Qté: ${it.quantity}) — €${(Number(it.price) * Number(it.quantity)).toFixed(2)} HT\n`;
                const specs = getItemSpecificationLines(it, false);
                if (specs) orderSummary += specs + "\n";
            });
            orderSummary += `\n==================================================\n`;
            orderSummary += `Ordered at: ${new Date(orderData.date || Date.now()).toLocaleString("fr-FR")}\n`;
            orderSummary += `Store: MY STICKERZ ENSEIGNE (www.enseigne95.fr)\n`;

            await fetch("https://api.web3forms.com/submit", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Accept": "application/json" },
                body: JSON.stringify({
                    access_key: "3509eeff-f80f-4989-8d2d-fe5f6ddcf417",
                    from_name: "MY STICKERZ ENSEIGNE Checkout",
                    subject: `[NEW ORDER #${orderData.orderNumber}] €${Number(orderData.total).toFixed(2)} - ${orderData.customer.firstName} ${orderData.customer.lastName}`,
                    name: `${orderData.customer.firstName} ${orderData.customer.lastName}`,
                    email: orderData.customer.email,
                    phone: orderData.customer.phone,
                    replyto: orderData.customer.email,
                    to: targetAdminEmail,
                    target_admin_email: targetAdminEmail,
                    recipient_email: targetAdminEmail,
                    message: orderSummary
                })
            });
        } catch (notifyErr) {
            console.warn("[Checkout] Order notification dispatch warning:", notifyErr);
        }
    }

    async function sendCustomerReceiptNotification(orderData) {
        try {
            if (!orderData || !orderData.customer || !orderData.customer.email) return;
            const cust = orderData.customer;

            let receiptMsg = `Bonjour ${cust.firstName} ${cust.lastName},\n\n`;
            receiptMsg += `Nous avons le plaisir de vous confirmer la réception de votre commande #${orderData.orderNumber} auprès de l'Atelier MY STICKERZ ENSEIGNE.\n\n`;
            receiptMsg += `==================================================\n`;
            receiptMsg += `RÉCAPITULATIF DE VOTRE COMMANDE / ORDER RECEIPT\n`;
            receiptMsg += `==================================================\n`;
            receiptMsg += `Référence Commande : #${orderData.orderNumber}\n`;
            receiptMsg += `Date d'enregistrement : ${new Date(orderData.date || Date.now()).toLocaleString("fr-FR")}\n`;
            receiptMsg += `Mode de règlement : ${String(orderData.payment).toUpperCase()}\n`;
            receiptMsg += `Délai de fabrication : 5 à 8 jours ouvrés (fabrication sur-mesure en France)\n\n`;
            receiptMsg += `ARTICLES COMMANDÉS & SPÉCIFICATIONS ATELIER :\n`;
            (orderData.items || []).forEach((it, idx) => {
                receiptMsg += `\n${idx + 1}. ${it.name} (Quantité: ${it.quantity}) — €${(Number(it.price) * Number(it.quantity)).toFixed(2)} HT\n`;
                const specs = getItemSpecificationLines(it, false);
                if (specs) receiptMsg += specs + "\n";
            });
            receiptMsg += `\nSous-total : €${Number(orderData.subtotal).toFixed(2)}\n`;
            receiptMsg += `Frais d'expédition & emballage renforcé : €${Number(orderData.shipping).toFixed(2)}\n`;
            receiptMsg += `TOTAL RÉGLÉ : €${Number(orderData.total).toFixed(2)}\n\n`;
            receiptMsg += `ADRESSE DE LIVRAISON CONFIRMÉE :\n`;
            receiptMsg += `${cust.firstName} ${cust.lastName}${cust.company ? " (" + cust.company + ")" : ""}\n`;
            receiptMsg += `${cust.address}\n`;
            receiptMsg += `${cust.city} ${cust.postcode}, ${cust.country}\n`;
            receiptMsg += `Téléphone client : ${cust.phone}\n\n`;
            receiptMsg += `--------------------------------------------------\n`;
            receiptMsg += `Merci pour votre confiance,\nL'Équipe MY STICKERZ ENSEIGNE`;

            await fetch("https://api.web3forms.com/submit", {
                method: "POST",
                headers: { "Content-Type": "application/json", "Accept": "application/json" },
                body: JSON.stringify({
                    access_key: "3509eeff-f80f-4989-8d2d-fe5f6ddcf417",
                    from_name: "Atelier MY STICKERZ ENSEIGNE",
                    subject: `Confirmation de votre commande #${orderData.orderNumber} — MY STICKERZ ENSEIGNE`,
                    name: `${cust.firstName} ${cust.lastName}`,
                    email: cust.email,
                    phone: cust.phone,
                    replyto: "mystickerz75@gmail.com",
                    to: cust.email,
                    recipient_email: cust.email,
                    message: receiptMsg
                })
            });
        } catch (receiptErr) {
            console.warn("[Checkout] Customer transactional receipt notice:", receiptErr);
        }
    }
});
