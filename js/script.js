function initMainApp() {
    "use strict";

    /* =========================================================
       1. SCROLL REVEAL OBSERVER & NAVBAR STICKY EFFECT
    ========================================================= */

    const autoRevealSelectors = [
        ".section-header",
        ".trust-item",
        ".category-card",
        ".product-card",
        ".shop-product",
        ".about-text",
        ".about-image",
        ".review",
        ".policy-card",
        ".policy-step"
    ];

    autoRevealSelectors.forEach(function (selector) {
        document.querySelectorAll(selector).forEach(function (el, index) {
            if (el && !el.classList.contains("reveal")) {
                el.classList.add("reveal");
                if (index % 4 === 1) el.classList.add("delay-100");
                if (index % 4 === 2) el.classList.add("delay-200");
                if (index % 4 === 3) el.classList.add("delay-300");
            }
        });
    });

    if ("IntersectionObserver" in window) {
        const revealObserver = new IntersectionObserver(function (entries, observer) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting && entry.target) {
                    entry.target.classList.add("active");
                    observer.unobserve(entry.target);
                }
            });
        }, { root: null, rootMargin: "0px 0px -50px 0px", threshold: 0.12 });

        document.querySelectorAll(".reveal").forEach(function (el) {
            if (el) revealObserver.observe(el);
        });
    } else {
        document.querySelectorAll(".reveal").forEach(function (el) {
            if (el) el.classList.add("active");
        });
    }

    const navbar = document.querySelector(".navbar");
    if (navbar) {
        let isNavbarScrolled = window.scrollY > 30;
        navbar.classList.toggle("scrolled", isNavbarScrolled);
        window.addEventListener("scroll", function () {
            const nextScrolled = window.scrollY > 30;
            if (nextScrolled !== isNavbarScrolled) {
                isNavbarScrolled = nextScrolled;
                navbar.classList.toggle("scrolled", isNavbarScrolled);
            }
        }, { passive: true });
    }

    /* =========================================================
       1B. ACCESSIBLE DARK / LIGHT MODE THEME SWITCHER
    ========================================================= */
    function initThemeSwitcher() {
        function getSavedTheme() {
            try {
                const stored = localStorage.getItem("mseTheme");
                if (stored === "dark" || stored === "light") return stored;
            } catch (e) {}
            return null;
        }

        function applyTheme(theme) {
            const isDark = theme === "dark";
            if (isDark) {
                document.documentElement.setAttribute("data-theme", "dark");
            } else {
                document.documentElement.removeAttribute("data-theme");
            }
            const btn = document.getElementById("themeToggleBtn");
            if (btn) {
                btn.setAttribute("aria-pressed", isDark ? "true" : "false");
                btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
                const labelEl = btn.querySelector(".theme-switch-label");
                if (labelEl) {
                    labelEl.textContent = isDark ? "Light" : "Dark";
                }
            }
        }

        const topBarInner = document.querySelector(".top-bar-inner");
        if (topBarInner && !document.getElementById("themeToggleBtn")) {
            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.id = "themeToggleBtn";
            toggleBtn.className = "theme-toggle-btn";
            toggleBtn.setAttribute("aria-pressed", "false");
            toggleBtn.innerHTML = `
                <span class="theme-switch-track" aria-hidden="true">
                    <span class="theme-switch-thumb">
                        <i class="fa-solid fa-moon theme-icon-moon"></i>
                        <i class="fa-solid fa-sun theme-icon-sun"></i>
                    </span>
                </span>
                <span class="theme-switch-label">Dark</span>
            `;

            const langSwitch = topBarInner.querySelector(".lang-switch");
            let controlsWrap = topBarInner.querySelector(".top-bar-controls");
            if (!controlsWrap) {
                controlsWrap = document.createElement("div");
                controlsWrap.className = "top-bar-controls";
                if (langSwitch && langSwitch.parentNode === topBarInner) {
                    topBarInner.insertBefore(controlsWrap, langSwitch);
                    controlsWrap.appendChild(toggleBtn);
                    controlsWrap.appendChild(langSwitch);
                } else {
                    controlsWrap.appendChild(toggleBtn);
                    topBarInner.appendChild(controlsWrap);
                }
            } else {
                controlsWrap.prepend(toggleBtn);
            }

            let activeThemeTransition = null;
            toggleBtn.addEventListener("click", function () {
                const currentlyDark = document.documentElement.getAttribute("data-theme") === "dark";
                const nextTheme = currentlyDark ? "light" : "dark";
                try { localStorage.setItem("mseTheme", nextTheme); } catch (e) {}

                const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                if (!prefersReduced && typeof document.startViewTransition === "function") {
                    if (activeThemeTransition && typeof activeThemeTransition.skipTransition === "function") {
                        try { activeThemeTransition.skipTransition(); } catch (e) {}
                    }
                    const rect = toggleBtn.getBoundingClientRect();
                    const x = Math.round(rect.left + rect.width / 2);
                    const y = Math.round(rect.top + rect.height / 2);
                    const endRadius = Math.ceil(Math.hypot(
                        Math.max(x, window.innerWidth - x),
                        Math.max(y, window.innerHeight - y)
                    ));
                    document.documentElement.style.setProperty("--vt-x", `${x}px`);
                    document.documentElement.style.setProperty("--vt-y", `${y}px`);
                    document.documentElement.style.setProperty("--vt-r", `${endRadius}px`);
                    activeThemeTransition = document.startViewTransition(() => applyTheme(nextTheme));
                    if (activeThemeTransition && activeThemeTransition.finished) {
                        activeThemeTransition.finished.finally(() => { activeThemeTransition = null; });
                    }
                } else {
                    if (!prefersReduced) {
                        document.documentElement.classList.add("theme-transitioning");
                        setTimeout(() => document.documentElement.classList.remove("theme-transitioning"), 340);
                    }
                    applyTheme(nextTheme);
                }
            });
        }

        applyTheme(getSavedTheme() || "dark");
    }
    initThemeSwitcher();

    /* =========================================================
       2. STORAGE & LOCAL DATA MANAGEMENT
    ========================================================= */

    let cart = [];
    let wishlist = [];

    try {
        const storedCart = JSON.parse(localStorage.getItem("veloraCart"));
        if (Array.isArray(storedCart)) cart = storedCart;
    } catch (e) {
        cart = [];
    }

    try {
        const storedWishlist = JSON.parse(localStorage.getItem("veloraWishlist"));
        if (Array.isArray(storedWishlist)) wishlist = storedWishlist;
    } catch (e) {
        wishlist = [];
    }

    function saveCart() {
        localStorage.setItem("veloraCart", JSON.stringify(cart));
    }

    function saveWishlist() {
        localStorage.setItem("veloraWishlist", JSON.stringify(wishlist));
    }

    /* =========================================================
       3. STRING, SANITIZATION & CURRENCY HELPERS
    ========================================================= */

    function escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function sanitizeInput(str) {
        if (typeof str !== "string") return str;
        return str
            .replace(/<[^>]*>/g, "")
            .replace(/javascript\s*:/gi, "")
            .replace(/on\w+\s*=/gi, "")
            .trim();
    }

    function slugify(value) {
        return String(value || "")
            .trim()
            .toLowerCase()
            .replace(/&/g, "and")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
    }

    function formatPrice(value) {
        const num = Math.max(0, Number(value) || 0);
        const formatted = new Intl.NumberFormat("fr-FR", {
            style: "currency",
            currency: "EUR"
        }).format(num);
        return `${formatted} HT`;
    }

    function getUrlProductId() {
        const params = new URLSearchParams(window.location.search);
        let id = params.get("id") || params.get("product") || "";
        id = String(id).trim().toLowerCase();
        if (id && productDatabase && productDatabase[id]) {
            try { localStorage.setItem("last_viewed_product", id); } catch (e) {}
            return id;
        }
        try {
            const saved = localStorage.getItem("last_viewed_product");
            if (saved && productDatabase && productDatabase[saved]) return saved;
        } catch (e) {}
        return "neon-signs";
    }

    /* =========================================================
       4. PRODUCT CATALOG
    ========================================================= */

    const productDatabase = {
        "neon-signs": {
            id: "neon-signs",
            name: { en: "Custom LED Neon Signs", fr: "Enseignes Néon LED" },
            price: 350,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/neon-signs.jpg",
            description: {
                en: "Custom neon signs designed for shops, businesses, events and interior spaces. High-output silicone LED flex on contour acrylic backboard.",
                fr: "Enseignes néon LED sur-mesure haute intensité pour commerces, événements et espaces intérieurs. Choisissez votre texte, vos couleurs et finitions pour un rendu lumineux unique."
            }
        },
        "adhesive-stickers": {
            id: "adhesive-stickers",
            name: { en: "Adhesive Stickers", fr: "Stickers Adhésifs" },
            price: 29,
            category: { en: "Print & Graphics", fr: "Impression & Stickers" },
            image: "images/adhesive-stickers.jpg",
            description: {
                en: "High-quality adhesive stickers for branding, promotions, windows, packaging and everyday business use.",
                fr: "Stickers adhésifs haute qualité pour vitrines, emballages, promotions et communication visuelle."
            }
        },
        "business-signs": {
            id: "business-signs",
            name: { en: "2D Flat Sign (PVC / Alu)", fr: "Enseigne 2D Plate (PVC / Alu)" },
            price: 100,
            category: { en: "Business Signage", fr: "Enseignes Magasin" },
            image: "images/business-signs.jpg",
            description: {
                en: "Professional 2D flat panel storefront signs made from durable PVC or composite aluminium with UV-resistant print or vinyl graphics.",
                fr: "Enseignes planes 2D économiques et durables pour magasins et commerces, usinées en panneau composite aluminium ou PVC expansé."
            }
        },
        "retractable-awnings": {
            id: "retractable-awnings",
            name: { en: "Retractable Awnings", fr: "Stores Bannes Rétractables" },
            price: 299,
            category: { en: "Outdoor Solutions", fr: "Solutions Extérieures" },
            image: "images/retractable-awnings.jpg",
            description: {
                en: "Retractable awnings designed for storefronts, terraces and outdoor commercial spaces.",
                fr: "Stores bannes rétractables pour vitrines de boutiques, terrasses et espaces professionnels extérieurs."
            }
        },
        "vehicle-wrapping": {
            id: "vehicle-wrapping",
            name: { en: "Vehicle Semi & Total Wrap", fr: "Covering Véhicule (Semi & Total)" },
            price: 750,
            category: { en: "Vehicle Graphics", fr: "Covering Véhicule" },
            image: "images/vehicle-wrapping.jpg",
            description: {
                en: "High-durability cast wrapping film for partial (50%) or complete (100%) commercial fleet vehicle branding and bodywork protection.",
                fr: "Habillage et covering professionnel pour flottes utilitaires et véhicules de société (semi-covering 50% ou total covering 100%)."
            }
        },
        "vehicle-lettering-graphics": {
            id: "vehicle-lettering-graphics",
            name: { en: "Commercial Vehicle Lettering", fr: "Marquage & Lettrage Véhicule" },
            price: 350,
            category: { en: "Vehicle Graphics", fr: "Covering Véhicule" },
            image: "images/vehicle-lettering.jpg",
            description: {
                en: "Custom precision computer-cut vinyl lettering, company logos and mandatory regulatory text (SIRET/phone) for utility vehicles.",
                fr: "Lettrage découpé et marquages graphiques sur-mesure pour camionnettes et véhicules professionnels."
            }
        },
        "suspended-ceilings": {
            id: "suspended-ceilings",
            name: { en: "Suspended Ceilings", fr: "Faux Plafonds Suspendus" },
            price: 399,
            category: { en: "Interior Solutions", fr: "Solutions Intérieures" },
            image: "images/suspended-ceilings.jpg",
            description: {
                en: "Suspended ceiling solutions for commercial and professional interiors.",
                fr: "Solutions de faux plafonds suspendus décoratifs et acoustiques pour commerces et bureaux."
            }
        },
        "acrylic-signs-displays": {
            id: "acrylic-signs-displays",
            name: { en: "Acrylic Signs & Displays", fr: "Plaques & Enseignes Plexiglas" },
            price: 129,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/acrylic-signs.jpg",
            description: {
                en: "Elegant acrylic signs and displays for reception areas, shops, offices and commercial spaces.",
                fr: "Plaques professionnelles et présentoirs en plexiglas élégants pour entrées et bureaux."
            }
        },
        "3d-raised-letters": {
            id: "3d-raised-letters",
            name: { en: "3D Raised Letters (Raw Relief)", fr: "Lettres Relief 3D (Brut)" },
            price: 180,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/3d-raised-letters.jpg",
            description: {
                en: "Premium three-dimensional raised lettering for professional storefronts and business interiors.",
                fr: "Lettres en relief 3D premium pour façades de magasins et décors d'entreprise."
            }
        },
        "lettres-3d-lumineuses": {
            id: "lettres-3d-lumineuses",
            name: { en: "Front-Lit 3D Channel Letters", fr: "Lettres 3D éclairées en façade" },
            price: 365,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/3d-raised-letters.jpg",
            description: {
                en: "Premium individual three-dimensional block letters with direct luminous Plexiglas face illumination and high-efficiency IP67 waterproof LED modules.",
                fr: "Lettres boîtiers individuelles en relief 3D avec face diffusante lumineuse en PMMA plexiglas et modules LED étanches haute luminosité."
            }
        },
        "lettres-3d-retro-halo": {
            id: "lettres-3d-retro-halo",
            name: { en: "Halo Backlit 3D Letters", fr: "Lettres 3D rétroéclairées (Halo)" },
            price: 390,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/3d-raised-letters.jpg",
            description: {
                en: "Prestige 3D letters mounted on offset standoffs projecting a soft, ambient halo glow onto the architectural facade wall.",
                fr: "Lettres relief 3D montées sur entretoises déportées créant un halo lumineux élégant et feutré sur la façade ou le mur d'accueil."
            }
        },
        "lettres-3d-lateral": {
            id: "lettres-3d-lateral",
            name: { en: "Side-Lit 3D Channel Letters", fr: "Lettres 3D éclairage latéral" },
            price: 390,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/3d-raised-letters.jpg",
            description: {
                en: "Contemporary 3D signage featuring side-edge luminous acrylic returns with opaque fronts for a high-contrast luxury architectural look.",
                fr: "Lettres boîtiers modernes avec chant lumineux en acrylique diffusant latéral et face opaque pour un rendu architectural contemporain."
            }
        },
        "lettres-3d-plateau-acp": {
            id: "lettres-3d-plateau-acp",
            name: { en: "3D Letters on ACP Tray", fr: "Lettres 3D sur plateau ACP" },
            price: 600,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/business-signs.jpg",
            description: {
                en: "Turnkey storefront signage combining folded aluminium composite cassette tray with 3D relief or illuminated letters pre-wired for seamless installation.",
                fr: "Enseigne complète prête à poser associant un caisson ou plateau aluminium composite plié et des lettres en relief 3D pré-câblées."
            }
        },
        "caisson-lumineux": {
            id: "caisson-lumineux",
            name: { en: "Illuminated LED Lightbox Sign", fr: "Caisson lumineux (Plexi + LED)" },
            price: 460,
            category: { en: "Business Signage", fr: "Enseignes Magasin" },
            image: "images/business-signs.jpg",
            description: {
                en: "Double or single-sided extruded aluminium lightbox with translucent opal acrylic face and uniform internal LED backlighting.",
                fr: "Caisson d'enseigne lumineux en profilé aluminium extrudé laqué avec face diffusante en plexiglas opale et rétro-éclairage LED homogène."
            }
        },
        "enseigne-drapeau": {
            id: "enseigne-drapeau",
            name: { en: "Double-Sided Projecting Blade Sign", fr: "Enseigne drapeau double face" },
            price: 850,
            category: { en: "Signage", fr: "Enseignes" },
            image: "images/acrylic-signs.jpg",
            description: {
                en: "Perpendicular projecting blade sign for high street visibility, manufactured in rigid aluminum frame with optional internal LED modules.",
                fr: "Enseigne drapeau perpendiculaire double face pour une visibilité piétonne et routière optimale dans les rues commerçantes."
            }
        },
        "aluminium-facades": {
            id: "aluminium-facades",
            name: { en: "ACP / Dibond Cladding & Sign", fr: "Enseigne ACP / Dibond (Façades Alu)" },
            price: 175,
            category: { en: "Building Solutions", fr: "Solutions Bâtiment" },
            image: "images/aluminium-facades.jpg",
            description: {
                en: "Architectural aluminium composite panels (ACP / Dibond) for modern commercial building cladding, storefront revitalization and rigid exterior signs.",
                fr: "Solutions d'habillage de façade et enseignes en panneaux aluminium composite (Dibond / ACP) durables et modernes."
            }
        },
        "wall-stickers": {
            id: "wall-stickers",
            name: { en: "Wall Stickers", fr: "Stickers Muraux" },
            price: 49,
            category: { en: "Print & Graphics", fr: "Impression & Stickers" },
            image: "images/wall-stickers.jpg",
            description: {
                en: "Custom wall stickers for businesses, interiors, branding and decorative applications.",
                fr: "Stickers muraux sur-mesure pour bureaux, espaces commerciaux et décoration intérieure."
            }
        },
        "pvc-cut-letters": {
            id: "pvc-cut-letters",
            name: { en: "Custom PVC / Forex Cut Letters", fr: "Enseigne PVC / Forex (Lettres Découpées)" },
            price: 100,
            category: { en: "Custom PVC Letters", fr: "Lettres PVC Découpées" },
            image: "images/3d-raised-letters.jpg",
            description: {
                en: "High-density CNC-milled PVC Forex cut letters with realistic relief simulation, thickness choices (5mm to 30mm), RAL paint finishes and mounting systems.",
                fr: "Lettres et logos 3D découpés en PVC haute densité sur-mesure avec simulation relief, épaisseurs variées, laquage RAL et fixations."
            },
            customizer: "pvc-letters"
        }
    };

    function getLocalizedProduct(rawProd) {
        if (!rawProd) return null;
        const lang = (window.getCurrentLanguage ? window.getCurrentLanguage() : "en");
        return {
            id: rawProd.id,
            name: typeof rawProd.name === "object" ? (rawProd.name[lang] || rawProd.name.en) : rawProd.name,
            price: rawProd.price,
            category: typeof rawProd.category === "object" ? (rawProd.category[lang] || rawProd.category.en) : rawProd.category,
            image: rawProd.image,
            description: typeof rawProd.description === "object" ? (rawProd.description[lang] || rawProd.description.en) : rawProd.description,
            customizer: rawProd.customizer || ""
        };
    }

    function getCurrentProduct() {
        const id = getUrlProductId();
        const raw = productDatabase[id] || productDatabase["neon-signs"];
        return getLocalizedProduct(raw);
    }

    /* =========================================================
       5. PVC CUSTOMIZER CONFIGURATION & STATE
    ========================================================= */

    const pvcHeightOptions = {
        "10": { label: "10 cm", multiplier: 0.8 },
        "15": { label: "15 cm", multiplier: 1.0 },
        "20": { label: "20 cm", multiplier: 1.3 },
        "30": { label: "30 cm", multiplier: 1.8 },
        "40": { label: "40 cm", multiplier: 2.4 },
        "50": { label: "50 cm", multiplier: 3.0 },
        "custom": { label: "Custom", multiplier: null }
    };

    const pvcThicknessOptions = {
        "5mm": { label: "5 mm", extra: 0 },
        "10mm": { label: "10 mm", extra: 15 },
        "19mm": { label: "19 mm", extra: 30 },
        "30mm": { label: "30 mm", extra: 50 }
    };

    const pvcFinishOptions = {
        "white": { label: "Blanc Brut (Natural White)", extra: 0, color: "#ffffff" },
        "black": { label: "Noir Brut (Black PVC)", extra: 5, color: "#1f2024" },
        "ral-mat": { label: "Peinture Laquée Mat RAL", extra: 30, color: "#383e42" },
        "ral-brillant": { label: "Peinture Laquée Brillant RAL", extra: 35, color: "#c5a059" }
    };

    const pvcFixingOptions = {
        "none": { label: "Sans Fixation", extra: 0 },
        "tape": { label: "Adhésif Double-Face", extra: 15 },
        "standoff": { label: "Entretoises à Clisser", extra: 25 }
    };

    let pvcState = {
        mode: "text",
        heightKey: "20",
        customHeightCm: 20,
        widthCm: 104,
        elementCount: 8,
        thicknessKey: "10mm",
        finishKey: "white",
        hexColor: "#ffffff",
        ralCode: "",
        fixingKey: "none",
        template: false,
        font: "Helvetica",
        customText: "YOUR SIGN",
        fileName: "",
        fileDataUrl: ""
    };

    let pvcInitialized = false;

    function pvcGetHeightCm() {
        if (pvcState.heightKey === "custom") {
            return Math.max(5, Number(pvcState.customHeightCm) || 20);
        }
        return Number(pvcState.heightKey) || 20;
    }

    function pvcGetSizeMultiplier() {
        if (pvcState.heightKey === "custom") {
            return Math.max(0.5, pvcGetHeightCm() / 15);
        }
        return pvcHeightOptions[pvcState.heightKey]?.multiplier || 1.3;
    }

    function pvcEstimateWidth() {
        const heightCm = pvcGetHeightCm();
        const count = Math.max(1, Number(pvcState.elementCount) || 1);
        return Math.round(count * heightCm * 0.65 * 10) / 10;
    }

    function pvcCalculatePrice() {
        const basePrice = 100;
        const mult = pvcGetSizeMultiplier();
        const count = Math.max(1, Number(pvcState.elementCount) || 1);
        const perLetterRate = 10 * mult;
        const letterCharge = count > 1 ? (count - 1) * perLetterRate : 0;
        const thickExtra = pvcThicknessOptions[pvcState.thicknessKey]?.extra || 0;
        const finishExtra = pvcFinishOptions[pvcState.finishKey]?.extra || 0;
        const fixExtra = pvcFixingOptions[pvcState.fixingKey]?.extra || 0;

        let total = basePrice + letterCharge + thickExtra + finishExtra + fixExtra;
        if (pvcState.template) total += 12;

        const qtyInput = document.getElementById("productQuantity");
        const qty = Math.max(1, parseInt(qtyInput ? qtyInput.value : 1, 10) || 1);
        return Math.round(total * qty * 100) / 100;
    }

    function updatePvcLivePreview() {
        const stageText = document.getElementById("pvcRenderedText");
        const stageLogo = document.getElementById("pvcRenderedLogo");
        const pillDims = document.getElementById("pvcPillDimensions");
        const pillCount = document.getElementById("pvcPillCount");
        const stage = document.getElementById("pvcRenderedStage");

        if (!stageText) return;

        if (pvcState.mode === "text") {
            stageText.style.display = "inline-block";
            if (stageLogo) stageLogo.style.display = "none";

            const textToDisplay = (pvcState.customText && pvcState.customText.trim())
                ? pvcState.customText.trim()
                : "YOUR SIGN";

            stageText.textContent = textToDisplay;

            const charLen = textToDisplay.length;
            if (charLen > 25) {
                stageText.style.fontSize = "20px";
            } else if (charLen > 15) {
                stageText.style.fontSize = "28px";
            } else if (charLen > 10) {
                stageText.style.fontSize = "36px";
            } else {
                stageText.style.fontSize = "46px";
            }

            const fontMap = {
                "Helvetica": "font-helvetica",
                "Futura": "font-futura",
                "Playfair Display": "font-playfair",
                "Bebas Neue": "font-bebas",
                "Script": "font-script"
            };
            stageText.className = "pvc-rendered-text " + (fontMap[pvcState.font] || "font-helvetica");
        } else {
            stageText.style.display = "none";
            if (stageLogo) {
                if (pvcState.fileDataUrl) {
                    stageLogo.src = pvcState.fileDataUrl;
                    stageLogo.style.display = "block";
                } else {
                    stageLogo.style.display = "none";
                    stageText.style.display = "inline-block";
                    stageText.textContent = "VECTOR LOGO";
                    stageText.className = "pvc-rendered-text font-helvetica";
                }
            }
        }

        stageText.style.color = pvcState.hexColor || "#ffffff";
        stageText.classList.remove("thickness-5mm", "thickness-10mm", "thickness-19mm", "thickness-30mm");
        stageText.classList.add("thickness-" + pvcState.thicknessKey);

        if (stage) {
            stage.classList.toggle("fixing-standoff", pvcState.fixingKey === "standoff");
        }

        const height = pvcGetHeightCm();
        const width = pvcState.widthCm || pvcEstimateWidth();
        const elements = Math.max(1, Number(pvcState.elementCount) || 1);

        if (pillDims) pillDims.textContent = `${width} × ${height} cm`;
        if (pillCount) pillCount.textContent = `${elements} element${elements > 1 ? "s" : ""}`;
    }

    function pvcUpdatePrice() {
        const priceElement = document.querySelector(".product-price");
        if (!priceElement) return;

        priceElement.textContent = formatPrice(pvcCalculatePrice());

        const breakdown = document.querySelector("#pvcPriceBreakdown");
        if (breakdown) {
            const count = Math.max(1, Number(pvcState.elementCount) || 1);
            const heightLabel = pvcState.heightKey === "custom"
                ? pvcGetHeightCm() + " cm"
                : (pvcHeightOptions[pvcState.heightKey]?.label || "");
            const thicknessLabel = pvcThicknessOptions[pvcState.thicknessKey]?.label || "";
            const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
            breakdown.textContent = isFr
                ? `${count} élément${count > 1 ? "s" : ""} · Hauteur ${heightLabel} · Relief ${thicknessLabel}${pvcState.template ? " · Gabarit 1:1 inclus" : ""}`
                : `${count} element${count > 1 ? "s" : ""} · Height ${heightLabel} · Relief ${thicknessLabel}${pvcState.template ? " · 1:1 mounting template included" : ""}`;
        }

        updatePvcLivePreview();
    }

    function pvcSetActiveCard(groupSelector, key, activeAttr) {
        document.querySelectorAll(groupSelector).forEach(function (card) {
            card.classList.toggle("active", card.getAttribute(activeAttr) === key);
        });
    }

    function pvcUpdateModePanels() {
        document.querySelectorAll(".pvc-mode-btn").forEach(function (button) {
            button.classList.toggle("active", button.getAttribute("data-pvc-mode") === pvcState.mode);
        });

        const textPanel = document.querySelector("#pvcTextPanel");
        const uploadPanel = document.querySelector("#pvcUploadPanel");
        if (textPanel) textPanel.style.display = (pvcState.mode === "text") ? "block" : "none";
        if (uploadPanel) uploadPanel.style.display = (pvcState.mode === "upload") ? "block" : "none";
    }

    function pvcSyncWidthField() {
        const widthInput = document.querySelector("#pvcWidth");
        if (widthInput) widthInput.value = pvcEstimateWidth();
        pvcState.widthCm = pvcEstimateWidth();
    }

    function pvcAutoElementCountFromText() {
        const textInput = document.querySelector("#pvcCustomText");
        const countInput = document.querySelector("#pvcElementCount");
        if (!textInput || !countInput) return;

        const letters = textInput.value.replace(/\s/g, "").length;
        countInput.value = Math.max(1, letters || 1);
        pvcState.elementCount = Math.max(1, letters || 1);
    }

    function initPvcCustomizer() {
        const container = document.querySelector("#pvcCustomizer");
        if (!container) return;

        pvcAutoElementCountFromText();
        pvcSyncWidthField();
        pvcUpdateModePanels();
        pvcUpdatePrice();
        updatePvcLivePreview();

        if (pvcInitialized) return;
        pvcInitialized = true;

        container.querySelectorAll(".pvc-mode-btn").forEach(function (button) {
            button.addEventListener("click", function () {
                pvcState.mode = button.getAttribute("data-pvc-mode");
                pvcUpdateModePanels();
                pvcUpdatePrice();
            });
        });

        const customTextInput = container.querySelector("#pvcCustomText");
        if (customTextInput) {
            customTextInput.addEventListener("input", function () {
                pvcState.customText = sanitizeInput(customTextInput.value);
                pvcAutoElementCountFromText();
                pvcSyncWidthField();
                pvcUpdatePrice();
            });
        }

        const fontSelect = container.querySelector("#pvcFontSelect");
        if (fontSelect) {
            fontSelect.addEventListener("change", function () {
                pvcState.font = fontSelect.value;
                pvcUpdatePrice();
            });
        }

        const vectorUpload = container.querySelector("#pvcVectorUpload");
        const uploadPreview = container.querySelector("#pvcUploadPreview");
        const uploadPreviewImg = container.querySelector("#pvcUploadPreviewImg");
        const uploadFileNameEl = container.querySelector("#pvcUploadFileName");
        const removeUpload = container.querySelector("#pvcRemoveUpload");

        if (vectorUpload) {
            vectorUpload.addEventListener("change", function () {
                const file = vectorUpload.files && vectorUpload.files[0];
                if (!file) return;

                pvcState.fileName = file.name;
                if (uploadFileNameEl) uploadFileNameEl.textContent = file.name;
                if (uploadPreview) uploadPreview.style.display = "flex";

                const isSvg = /\.svg$/i.test(file.name) || file.type === "image/svg+xml";
                if (isSvg) {
                    const reader = new FileReader();
                    reader.onload = function (event) {
                        pvcState.fileDataUrl = event.target.result;
                        if (uploadPreviewImg) {
                            uploadPreviewImg.src = pvcState.fileDataUrl;
                            uploadPreviewImg.style.display = "block";
                        }
                        updatePvcLivePreview();
                    };
                    reader.readAsDataURL(file);
                } else {
                    pvcState.fileDataUrl = "";
                    if (uploadPreviewImg) uploadPreviewImg.style.display = "none";
                    updatePvcLivePreview();
                }

                pvcUpdatePrice();
            });
        }

        if (removeUpload) {
            removeUpload.addEventListener("click", function () {
                pvcState.fileName = "";
                pvcState.fileDataUrl = "";
                if (vectorUpload) vectorUpload.value = "";
                if (uploadPreview) uploadPreview.style.display = "none";
                if (uploadFileNameEl) uploadFileNameEl.textContent = "";
                pvcUpdatePrice();
            });
        }

        container.querySelectorAll(".pvc-height-btn").forEach(function (button) {
            button.addEventListener("click", function () {
                const key = button.getAttribute("data-pvc-height");
                pvcState.heightKey = key;
                pvcSetActiveCard(".pvc-height-btn", key, "data-pvc-height");

                const customWrap = container.querySelector("#pvcCustomHeightWrap");
                if (customWrap) customWrap.style.display = (key === "custom") ? "block" : "none";

                pvcSyncWidthField();
                pvcUpdatePrice();
            });
        });

        const customHeightInput = container.querySelector("#pvcCustomHeight");
        if (customHeightInput) {
            customHeightInput.addEventListener("input", function () {
                pvcState.customHeightCm = Math.max(5, parseFloat(customHeightInput.value) || 20);
                pvcSyncWidthField();
                pvcUpdatePrice();
            });
        }

        const widthInput = container.querySelector("#pvcWidth");
        if (widthInput) {
            widthInput.addEventListener("input", function () {
                pvcState.widthCm = Math.max(0, parseFloat(widthInput.value) || 0);
                updatePvcLivePreview();
            });
        }

        const elementCountInput = container.querySelector("#pvcElementCount");
        if (elementCountInput) {
            elementCountInput.addEventListener("input", function () {
                pvcState.elementCount = Math.max(1, parseInt(elementCountInput.value, 10) || 1);
                pvcSyncWidthField();
                pvcUpdatePrice();
            });
        }

        container.querySelectorAll(".pvc-thickness-btn").forEach(function (button) {
            button.addEventListener("click", function () {
                const key = button.getAttribute("data-pvc-thickness");
                pvcState.thicknessKey = key;
                pvcSetActiveCard(".pvc-thickness-btn", key, "data-pvc-thickness");
                pvcUpdatePrice();
            });
        });

        const swatches = container.querySelectorAll(".pvc-swatch");
        const ralField = container.querySelector("#pvcRalField");
        const finishLabel = container.querySelector("#pvcSelectedFinishLabel");
        const colorPicker = container.querySelector("#pvcColorPicker");
        const ralInput = container.querySelector("#pvcRalCode");

        swatches.forEach(function (swatch) {
            swatch.addEventListener("click", function () {
                swatches.forEach(s => s.classList.remove("active"));
                swatch.classList.add("active");

                const finish = swatch.getAttribute("data-finish");
                const color = swatch.getAttribute("data-color");
                const name = swatch.getAttribute("data-name");
                const ral = swatch.getAttribute("data-ral");

                pvcState.finishKey = finish;
                pvcState.hexColor = color === "custom" ? (colorPicker ? colorPicker.value : "#383e42") : color;
                pvcState.ralCode = ral || "";

                if (finishLabel) finishLabel.textContent = name;
                if (ralField) ralField.style.display = (color === "custom" || ral) ? "block" : "none";
                if (ralInput && ral) ralInput.value = ral;

                pvcUpdatePrice();
            });
        });

        if (colorPicker) {
            colorPicker.addEventListener("input", function () {
                pvcState.hexColor = colorPicker.value;
                updatePvcLivePreview();
            });
        }

        if (ralInput) {
            ralInput.addEventListener("input", function () {
                pvcState.ralCode = sanitizeInput(ralInput.value);
            });
        }

        const wallSurface = document.getElementById("pvcWallSurface");
        document.querySelectorAll(".wall-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".wall-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                if (wallSurface) {
                    wallSurface.className = "pvc-wall-surface " + btn.getAttribute("data-wall");
                }
            });
        });

        container.querySelectorAll(".pvc-fixing-btn").forEach(function (button) {
            button.addEventListener("click", function () {
                const key = button.getAttribute("data-pvc-fixing");
                pvcState.fixingKey = key;
                pvcSetActiveCard(".pvc-fixing-btn", key, "data-pvc-fixing");
                pvcUpdatePrice();
            });
        });

        const templateCheckbox = container.querySelector("#pvcTemplate");
        if (templateCheckbox) {
            templateCheckbox.addEventListener("change", function () {
                pvcState.template = templateCheckbox.checked;
                pvcUpdatePrice();
            });
        }
    }

    function getPvcCustomization() {
        const qtyInput = document.querySelector("#productQuantity");
        const quantity = Math.max(1, Math.min(20, qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1));
        const finish = pvcFinishOptions[pvcState.finishKey];
        const heightLabel = pvcState.heightKey === "custom"
            ? pvcGetHeightCm() + " cm"
            : (pvcHeightOptions[pvcState.heightKey]?.label || "");

        const current = getCurrentProduct();

        return {
            id: current.id,
            name: current.name,
            price: pvcCalculatePrice() / quantity,
            quantity: quantity,
            customType: pvcState.mode,
            customText: pvcState.mode === "text" ? pvcState.customText.trim() : "",
            font: pvcState.mode === "text" ? pvcState.font : "",
            letterHeight: heightLabel,
            width: (pvcState.widthCm || pvcEstimateWidth()) + " cm",
            elementCount: Math.max(1, Number(pvcState.elementCount) || 1),
            thickness: pvcThicknessOptions[pvcState.thicknessKey]?.label || "",
            finish: finish ? finish.label : "",
            ralCode: pvcState.ralCode,
            fixing: pvcFixingOptions[pvcState.fixingKey]?.label || "",
            template: Boolean(pvcState.template),
            fileName: pvcState.mode === "upload" ? pvcState.fileName : "",
            fileDataUrl: pvcState.mode === "upload" ? pvcState.fileDataUrl : "",
            image: pvcState.fileDataUrl || current.image || "",
            size: heightLabel,
            material: "High-density Cellular PVC",
            designService: false
        };
    }

    /* =========================================================
       6. MOBILE MENU TOGGLE
    ========================================================= */

    function setupMobileMenu() {
        document.querySelectorAll(".mobile-menu-btn").forEach(function (button) {
            button.setAttribute("aria-expanded", "false");

            button.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();

                const header = button.closest(".navbar") || document;
                const menu = header.querySelector(".mobile-menu") || document.getElementById("mobileMenu");
                if (!menu) return;

                const isOpen = menu.classList.toggle("show");
                button.setAttribute("aria-expanded", isOpen ? "true" : "false");

                // Toggle icon
                const icon = button.querySelector("i");
                if (icon) {
                    if (isOpen) {
                        icon.classList.remove("fa-bars");
                        icon.classList.add("fa-xmark");
                    } else {
                        icon.classList.remove("fa-xmark");
                        icon.classList.add("fa-bars");
                    }
                }
            });
        });

        // Close when clicking outside
        document.addEventListener("click", function (event) {
            document.querySelectorAll(".mobile-menu.show").forEach(function (menu) {
                const header = menu.closest(".navbar");
                if (header && !header.contains(event.target)) {
                    menu.classList.remove("show");
                    const button = header.querySelector(".mobile-menu-btn");
                    if (button) {
                        button.setAttribute("aria-expanded", "false");
                        const icon = button.querySelector("i");
                        if (icon) {
                            icon.classList.remove("fa-xmark");
                            icon.classList.add("fa-bars");
                        }
                    }
                }
            });
        });

        // Close on escape key
        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                document.querySelectorAll(".mobile-menu.show").forEach(function (menu) {
                    menu.classList.remove("show");
                    const header = menu.closest(".navbar");
                    if (header) {
                        const button = header.querySelector(".mobile-menu-btn");
                        if (button) {
                            button.setAttribute("aria-expanded", "false");
                            const icon = button.querySelector("i");
                            if (icon) {
                                icon.classList.remove("fa-xmark");
                                icon.classList.add("fa-bars");
                            }
                        }
                    }
                });
            }
        });

        // Close when a link inside mobile-menu is clicked
        document.querySelectorAll(".mobile-menu a").forEach(function (link) {
            link.addEventListener("click", function () {
                const menu = link.closest(".mobile-menu");
                if (menu) {
                    menu.classList.remove("show");
                    const header = menu.closest(".navbar");
                    if (header) {
                        const button = header.querySelector(".mobile-menu-btn");
                        if (button) {
                            button.setAttribute("aria-expanded", "false");
                            const icon = button.querySelector("i");
                            if (icon) {
                                icon.classList.remove("fa-xmark");
                                icon.classList.add("fa-bars");
                            }
                        }
                    }
                }
            });
        });

        // Close open mobile drawer automatically when resizing back to desktop
        window.addEventListener("resize", function () {
            if (window.innerWidth > 1024) {
                document.querySelectorAll(".mobile-menu.show").forEach(function (menu) {
                    menu.classList.remove("show");
                    const header = menu.closest(".navbar");
                    if (header) {
                        const button = header.querySelector(".mobile-menu-btn");
                        if (button) {
                            button.setAttribute("aria-expanded", "false");
                            const icon = button.querySelector("i");
                            if (icon) {
                                icon.classList.remove("fa-xmark");
                                icon.classList.add("fa-bars");
                            }
                        }
                    }
                });
            }
        });
    }

    setupMobileMenu();

    /* =========================================================
       7. ADVANCED SEARCH SYSTEM WITH LIVE WORD AUTOCOMPLETE & SUGGESTIONS
    ========================================================= */

    function initSearchSystem() {
        let searchModal = document.querySelector(".search-modal");
        if (!searchModal) {
            searchModal = document.createElement("div");
            searchModal.className = "search-modal";
            searchModal.innerHTML = `
                <div class="search-modal-box">
                    <div class="search-input-wrap">
                        <div class="search-icon-badge"><i class="fa-solid fa-magnifying-glass"></i></div>
                        <input type="text" id="globalSearchInput" placeholder="Search signs, neon, PVC letters, stickers..." autocomplete="off" spellcheck="false">
                        <button type="button" class="search-clear-btn" id="searchClearBtn" style="display:none;" title="Clear search">✕</button>
                        <button type="button" class="search-modal-close" id="searchModalClose" aria-label="Close search">×</button>
                    </div>
                    <div id="searchQuickActionContainer"></div>
                    <div class="search-suggestions-box" id="searchSuggestionsBox">
                        <div class="search-suggestion-label" id="searchSuggestionsLabel">Popular Searches</div>
                        <div class="search-tags-row" id="searchSuggestionsList"></div>
                    </div>
                    <div class="search-results-list" id="searchResultsList"></div>
                    <div class="search-footer-hint">
                        <span>Press <kbd class="search-kbd">ESC</kbd> to exit or <kbd class="search-kbd">/</kbd> to search anytime</span>
                        <span class="search-kbd-shortcuts">
                            <span><kbd class="search-kbd">Tab</kbd> Autocomplete</span>
                            <span><kbd class="search-kbd">↑</kbd> <kbd class="search-kbd">↓</kbd> Navigate</span>
                            <span><kbd class="search-kbd">↵</kbd> Select</span>
                        </span>
                    </div>
                </div>
            `;
            document.body.appendChild(searchModal);
        }

        const searchInput = document.getElementById("globalSearchInput");
        const resultsList = document.getElementById("searchResultsList");
        const suggestionsBox = document.getElementById("searchSuggestionsBox");
        const suggestionsList = document.getElementById("searchSuggestionsList");
        const suggestionsLabel = document.getElementById("searchSuggestionsLabel");
        const quickActionContainer = document.getElementById("searchQuickActionContainer");
        const clearBtn = document.getElementById("searchClearBtn");
        const closeBtn = document.getElementById("searchModalClose");

        // Canonical Search Terms & Phrases (Bilingual)
        const popularPhrases = [
            "Neon Signs",
            "Custom LED Neon Sign Builder",
            "Néons Lumineux",
            "Custom Cut PVC Letters",
            "Lettres PVC Découpées Relief",
            "Adhesive Stickers",
            "Stickers Adhésifs Vitrine",
            "Vehicle Wrapping & Covering",
            "Business Signs",
            "Enseignes Commerciales",
            "Acrylic Signs & Plexiglas",
            "Retractable Awnings",
            "Stores Bannes",
            "3D Raised Letters",
            "Wall Stickers Muraux",
            "Aluminium Facades"
        ];

        // Rich vocabulary for as-you-type single-word and prefix autocompletion
        const vocabularyWords = [
            "neon", "neons", "néon", "néons", "led", "sign", "signs", "signage", "enseigne", "enseignes",
            "custom", "customizer", "builder", "sur-mesure", "pvc", "letters", "lettres", "lettering",
            "relief", "3d", "acrylic", "acrylique", "plexiglas", "plexi", "stickers", "sticker", "adhesive",
            "adhésif", "adhésifs", "vitrine", "window", "decals", "decal", "wall", "mural", "muraux",
            "storefront", "shop", "magasin", "boutique", "business", "commercial", "facade", "façade",
            "aluminium", "composite", "vehicle", "véhicule", "car", "van", "truck", "camionnette", "wrapping",
            "covering", "marquage", "flotte", "awning", "awnings", "store", "banne", "bannes", "terrasse",
            "suspended", "suspendu", "ceiling", "ceilings", "plafond", "plafonds", "illuminated", "lumineux",
            "glow", "lumiere", "silicone", "flex", "contour", "rectangle", "mirror", "miroir", "transparent",
            "black", "noir", "outdoor", "extérieur", "indoor", "intérieur", "waterproof", "ip67", "ip20",
            "dimmer", "variateur", "remote", "télécommande", "wifi", "smart", "standoff", "entretoises"
        ];

        let activeHighlightedIndex = -1;
        let currentSuggestions = [];

        function stripAccents(str) {
            return String(str || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        }

        function highlightMatch(text, query) {
            if (!query || !text) return escapeHtml(text);
            const cleanQuery = query.trim();
            if (!cleanQuery) return escapeHtml(text);
            const safeQuery = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(`(${safeQuery})`, "gi");
            return escapeHtml(text).replace(regex, '<mark class="search-match">$1</mark>');
        }

        function openSearch(initialQuery = "") {
            searchModal.classList.add("active");
            if (searchInput) {
                searchInput.value = initialQuery;
                clearBtn.style.display = initialQuery ? "flex" : "none";
                searchInput.focus();
                renderSearch(initialQuery);
            }
        }

        function closeSearch() {
            searchModal.classList.remove("active");
            activeHighlightedIndex = -1;
        }

        document.querySelectorAll(".search-toggle").forEach(btn => {
            btn.addEventListener("click", function (e) {
                e.preventDefault();
                openSearch();
            });
        });

        // Global hotkeys: '/' or 'Ctrl+K' / 'Cmd+K'
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && searchModal.classList.contains("active")) {
                closeSearch();
                return;
            }
            if ((e.key === "/" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
                e.preventDefault();
                openSearch();
            }
        });

        if (closeBtn) closeBtn.addEventListener("click", closeSearch);
        if (clearBtn) {
            clearBtn.addEventListener("click", () => {
                searchInput.value = "";
                clearBtn.style.display = "none";
                searchInput.focus();
                renderSearch("");
            });
        }

        searchModal.addEventListener("click", function (e) {
            if (e.target === searchModal) closeSearch();
        });

        // Generate dynamic as-you-type word & phrase suggestions
        function getSuggestionsForQuery(query) {
            const raw = String(query || "").trim();
            if (!raw) {
                return popularPhrases.slice(0, 7);
            }

            const normQ = stripAccents(raw);
            const tokens = raw.split(/\s+/).filter(Boolean);
            const lastToken = tokens[tokens.length - 1] || "";
            const normLast = stripAccents(lastToken);
            const prefix = tokens.slice(0, -1).join(" ");

            const results = [];
            const seen = new Set();

            function addSug(text) {
                const norm = stripAccents(text);
                if (!seen.has(norm) && norm.length > 0) {
                    seen.add(norm);
                    results.push(text);
                }
            }

            // 1. Check popularPhrases starting with query
            popularPhrases.forEach(p => {
                if (stripAccents(p).startsWith(normQ)) addSug(p);
            });

            // 2. Word completion for active word typed (e.g. typing "ne" suggests "neon", "neon signs")
            if (normLast.length >= 1) {
                const matchingWords = vocabularyWords.filter(w => stripAccents(w).startsWith(normLast));
                matchingWords.forEach(w => {
                    const candidate = prefix ? `${prefix} ${w}` : w;
                    addSug(candidate);
                });
            }

            // 3. Check popularPhrases containing query anywhere
            popularPhrases.forEach(p => {
                if (stripAccents(p).includes(normQ)) addSug(p);
            });

            // 4. Products matching query directly
            Object.values(productDatabase).forEach(rawProd => {
                const p = getLocalizedProduct(rawProd);
                if (p && stripAccents(p.name).includes(normQ)) {
                    addSug(p.name);
                }
                if (p && stripAccents(p.category).includes(normQ)) {
                    addSug(p.category);
                }
            });

            // 5. Fallback phrase
            if (results.length === 0) {
                results.push(`"${raw}" in Signage`, `"${raw}" in Custom Products`);
            }

            return results.slice(0, 8);
        }

        function renderSuggestions(query) {
            if (!suggestionsList) return;
            const cleanQuery = String(query || "").trim();
            const suggestions = getSuggestionsForQuery(cleanQuery);
            currentSuggestions = suggestions;

            if (!cleanQuery) {
                if (suggestionsLabel) suggestionsLabel.innerHTML = "Popular Searches";
            } else {
                if (suggestionsLabel) {
                    suggestionsLabel.innerHTML = `Suggestions for "<strong>${escapeHtml(cleanQuery)}</strong>"`;
                }
            }

            suggestionsList.innerHTML = suggestions.map((sug, idx) => {
                const highlighted = highlightMatch(sug, cleanQuery);
                return `
                    <button type="button" class="search-tag-chip" data-query="${escapeHtml(sug)}" data-index="${idx}">
                        <span><i class="fa-solid fa-magnifying-glass"></i></span> <span>${highlighted}</span>
                    </button>
                `;
            }).join("");

            suggestionsList.querySelectorAll(".search-tag-chip").forEach(chip => {
                chip.addEventListener("click", function () {
                    const q = this.getAttribute("data-query");
                    searchInput.value = q;
                    clearBtn.style.display = "flex";
                    searchInput.focus();
                    renderSearch(q);
                });
            });
        }

        // Quick Action Builders Banner
        function renderQuickActions(query) {
            if (!quickActionContainer) return;
            const normQ = stripAccents(query);

            if (normQ.includes("neon") || normQ.includes("lum") || normQ.includes("light") || normQ.includes("flex") || normQ.includes("glow")) {
                quickActionContainer.innerHTML = `
                    <a href="neon-builder.html" class="search-quick-action">
                        <div class="search-quick-action-text">
                            <strong>Interactive LED Neon Sign Builder</strong>
                            <span>Design custom text in 2.5D with 12 glow colors, Day/Night toggle &amp; live pricing.</span>
                        </div>
                        <span class="search-quick-action-btn">Open Builder →</span>
                    </a>
                `;
                quickActionContainer.style.display = "block";
                return;
            }

            if (normQ.includes("pvc") || normQ.includes("letter") || normQ.includes("relief") || normQ.includes("3d") || normQ.includes("lettre")) {
                quickActionContainer.innerHTML = `
                    <a href="product.html?id=pvc-cut-letters" class="search-quick-action" style="border-color:#a855f7;">
                        <div class="search-quick-action-text">
                            <strong style="color:#c084fc;">Custom Cut PVC Letters Customizer</strong>
                            <span>Real-time 3D relief visualizer, thickness selection &amp; RAL paint finishes.</span>
                        </div>
                        <span class="search-quick-action-btn" style="background:#c084fc;">Open Studio →</span>
                    </a>
                `;
                quickActionContainer.style.display = "block";
                return;
            }

            quickActionContainer.innerHTML = "";
            quickActionContainer.style.display = "none";
        }

        function calcLevenshtein(a, b) {
            if (a === b) return 0;
            if (!a.length) return b.length;
            if (!b.length) return a.length;
            const d = [];
            for (let i = 0; i <= b.length; i++) d[i] = [i];
            for (let j = 0; j <= a.length; j++) d[0][j] = j;
            for (let i = 1; i <= b.length; i++) {
                for (let j = 1; j <= a.length; j++) {
                    const cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
                    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
                }
            }
            return d[b.length][a.length];
        }

        function matchesFuzzy(token, targetStr) {
            if (!token || !targetStr) return false;
            const words = targetStr.split(/[\s,.'"-]+/).filter(w => w.length >= 3);
            const threshold = token.length >= 6 ? 2 : (token.length >= 4 ? 1 : 0);
            for (const w of words) {
                if (w === token || w.startsWith(token) || token.startsWith(w)) return true;
                if (threshold > 0 && calcLevenshtein(token, w) <= threshold) return true;
            }
            return false;
        }

        function renderSearch(query) {
            if (!resultsList) return;
            const term = stripAccents(query);
            renderSuggestions(query);
            renderQuickActions(query);
            activeHighlightedIndex = -1;

            const allProducts = Object.values(productDatabase).map(getLocalizedProduct);
            
            // 1. Exact / Substring matches
            let matches = allProducts.filter(prod => {
                if (!term) return true;
                const nameMatch = stripAccents(prod.name).includes(term);
                const catMatch = stripAccents(prod.category).includes(term);
                const descMatch = stripAccents(prod.description).includes(term);
                return nameMatch || catMatch || descMatch;
            });

            let isTypoCorrected = false;
            let correctedWord = "";

            // 2. Typo-Tolerant / Fuzzy Matching if no exact matches found
            if (term.length >= 3 && matches.length === 0) {
                // Find closest vocabulary word
                let lowestDist = 999;
                vocabularyWords.forEach(vw => {
                    const normVw = stripAccents(vw);
                    const dist = calcLevenshtein(term, normVw);
                    if (dist < lowestDist && dist <= (term.length >= 6 ? 2 : 1)) {
                        lowestDist = dist;
                        correctedWord = vw;
                    }
                });

                matches = allProducts.filter(prod => {
                    const fullText = stripAccents(prod.name + " " + prod.category + " " + prod.description);
                    if (correctedWord && fullText.includes(stripAccents(correctedWord))) return true;
                    return matchesFuzzy(term, fullText);
                });

                if (matches.length > 0) {
                    isTypoCorrected = true;
                }
            }

            if (matches.length === 0) {
                resultsList.innerHTML = `
                    <div style="padding:32px 20px;text-align:center;color:#666;">
                        <div style="font-size:32px;margin-bottom:8px;color:#94a3b8;"><i class="fa-solid fa-magnifying-glass"></i></div>
                        <p style="font-weight:600;font-size:15px;color:#111;margin-bottom:4px;">No products found matching "${escapeHtml(query)}"</p>
                        <p style="font-size:13px;color:#777;margin-bottom:16px;">Try searching for "neon", "pvc letters", "stickers", or build custom signage.</p>
                        <a href="neon-builder.html" class="btn btn-dark" style="font-size:12px;padding:10px 18px;">Open LED Neon Sign Builder →</a>
                    </div>
                `;
                return;
            }

            let typoNoticeHtml = "";
            if (isTypoCorrected) {
                typoNoticeHtml = `
                    <div class="search-did-you-mean">
                        <span>Résultat(s) pour "<strong>${escapeHtml(correctedWord || term)}</strong>" (recherche corrigée pour "${escapeHtml(query)}")</span>
                    </div>
                `;
            }

            resultsList.innerHTML = typoNoticeHtml + matches.map((prod, idx) => {
                const highlightedTitle = highlightMatch(prod.name, query);
                const isNeon = prod.id === "neon-signs";
                const isPvc = prod.customizer === "pvc-letters";
                const targetUrl = isNeon ? "neon-builder.html" : `product.html?id=${prod.id}`;
                const badgeText = isNeon ? "2.5D Neon Builder" : (isPvc ? "3D Customizer" : "");

                return `
                    <a href="${targetUrl}" class="search-result-item" data-index="${idx}">
                        <img src="${prod.image}" alt="${escapeHtml(prod.name)}" class="search-result-thumb" loading="lazy" decoding="async" onerror="this.src='images/company-logo.jpeg'">
                        <div class="search-result-info">
                            <div class="search-result-title">
                                <span>${highlightedTitle}</span>
                                ${badgeText ? `<span class="search-result-badge">${badgeText}</span>` : ''}
                            </div>
                            <span class="search-result-category">${escapeHtml(prod.category)}</span>
                        </div>
                        <div class="search-result-price">${formatPrice(prod.price)}</div>
                    </a>
                `;
            }).join("");
        }

        if (searchInput) {
            searchInput.addEventListener("input", function () {
                const val = this.value;
                clearBtn.style.display = val ? "flex" : "none";
                renderSearch(val);
            });

            // Keyboard navigation & Tab autocomplete
            searchInput.addEventListener("keydown", function (e) {
                const items = resultsList.querySelectorAll(".search-result-item");

                // Tab autocompletes with the first suggestion word
                if (e.key === "Tab") {
                    if (currentSuggestions.length > 0 && currentSuggestions[0]) {
                        e.preventDefault();
                        const topSug = currentSuggestions[0].replace(/^"/, "").replace(/" in .*$/, "");
                        searchInput.value = topSug;
                        clearBtn.style.display = "flex";
                        renderSearch(topSug);
                        return;
                    }
                }

                if (e.key === "ArrowDown") {
                    e.preventDefault();
                    if (items.length) {
                        activeHighlightedIndex = (activeHighlightedIndex + 1) % items.length;
                        updateItemHighlight(items);
                    }
                } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    if (items.length) {
                        activeHighlightedIndex = (activeHighlightedIndex - 1 + items.length) % items.length;
                        updateItemHighlight(items);
                    }
                } else if (e.key === "Enter") {
                    if (activeHighlightedIndex >= 0 && items[activeHighlightedIndex]) {
                        e.preventDefault();
                        items[activeHighlightedIndex].click();
                    } else if (items.length > 0) {
                        e.preventDefault();
                        items[0].click();
                    }
                }
            });
        }

        function updateItemHighlight(items) {
            items.forEach((it, idx) => {
                it.classList.toggle("highlighted", idx === activeHighlightedIndex);
                if (idx === activeHighlightedIndex) {
                    it.scrollIntoView({ block: "nearest" });
                }
            });
        }

        // =========================================================
        // In-Page Catalog Search (for products.html)
        // =========================================================
        const catalogSearchInput = document.getElementById("shopCatalogSearchInput");
        const catalogSuggestions = document.getElementById("shopCatalogSuggestions");
        const catalogClear = document.getElementById("shopCatalogSearchClear");

        if (catalogSearchInput) {
            catalogSearchInput.addEventListener("input", function () {
                const val = this.value.trim();
                if (catalogClear) catalogClear.style.display = val ? "flex" : "none";
                filterCatalogPage(val);
                renderCatalogSuggestions(val);
            });

            if (catalogClear) {
                catalogClear.addEventListener("click", function () {
                    catalogSearchInput.value = "";
                    catalogClear.style.display = "none";
                    filterCatalogPage("");
                    renderCatalogSuggestions("");
                    catalogSearchInput.focus();
                });
            }
        }

        function renderCatalogSuggestions(query) {
            if (!catalogSuggestions) return;
            if (!query) {
                catalogSuggestions.innerHTML = `
                    <span class="shop-catalog-suggestions-label">Suggestions:</span>
                    <button type="button" class="search-tag-chip" data-q="Neon Signs">Neon Signs</button>
                    <button type="button" class="search-tag-chip" data-q="PVC Letters">PVC Letters</button>
                    <button type="button" class="search-tag-chip" data-q="Stickers">Stickers</button>
                    <button type="button" class="search-tag-chip" data-q="Vehicle">Vehicle</button>
                `;
            } else {
                const sugs = getSuggestionsForQuery(query).slice(0, 5);
                catalogSuggestions.innerHTML = `
                    <span class="shop-catalog-suggestions-label">Matching:</span>
                    ${sugs.map(s => `<button type="button" class="search-tag-chip" data-q="${escapeHtml(s)}">${highlightMatch(s, query)}</button>`).join("")}
                `;
            }

            catalogSuggestions.querySelectorAll(".search-tag-chip").forEach(chip => {
                chip.addEventListener("click", function () {
                    const q = this.getAttribute("data-q");
                    if (catalogSearchInput) {
                        catalogSearchInput.value = q;
                        if (catalogClear) catalogClear.style.display = "flex";
                        filterCatalogPage(q);
                        renderCatalogSuggestions(q);
                    }
                });
            });
        }

        function filterCatalogPage(query) {
            const cards = document.querySelectorAll(".shop-product");
            if (!cards.length) return;
            const term = stripAccents(query);

            const frKeywords = {
                "neon-signs": "neon lumineux led eclairage enseigne",
                "business-signs": "enseigne plate panneau facade commerce",
                "aluminium-facades": "facade aluminium dibond acp bardage",
                "pvc-cut-letters": "lettres decoupees pvc forex relief",
                "lettres-3d-lumineuses": "lettres 3d lumineuses boitier led enseigne",
                "lettres-3d-retro-halo": "lettres retro eclairees halo inox",
                "lettres-3d-lateral": "lettres relief eclairage lateral tranche",
                "lettres-3d-plateau-acp": "plateau ajoure acp caisson dibond",
                "caisson-lumineux": "caisson lumineux plexi enseigne double face",
                "enseigne-drapeau": "enseigne drapeau potence double face",
                "vehicle-wrapping": "covering total semi vehicule utilitaire flocage",
                "vehicle-lettering-graphics": "lettrage flocage camionnette utilitaire",
                "3d-raised-letters": "lettres relief 3d facade magasin",
                "acrylic-signs-displays": "plaque plexiglas acrylique cabinet medical pro",
                "retractable-awnings": "store banne coffre terrasse toile",
                "suspended-ceilings": "faux plafond dalles acoustique led",
                "adhesive-stickers": "stickers autocollant etiquette vinyle decoupe",
                "wall-stickers": "sticker mural decoration vitrine"
            };

            cards.forEach(card => {
                if (!term) {
                    card.style.display = "";
                    return;
                }
                const id = (card.getAttribute("data-id") || "").toLowerCase();
                const name = stripAccents(card.getAttribute("data-name") || "");
                const cat = stripAccents(card.getAttribute("data-category") || "");
                const text = stripAccents(card.textContent || "");
                const extra = frKeywords[id] || "";
                const visible = name.includes(term) || cat.includes(term) || text.includes(term) || id.includes(term) || extra.includes(term);
                card.style.display = visible ? "" : "none";
            });
        }

        if (catalogSearchInput) {
            renderCatalogSuggestions("");
        }
    }

    initSearchSystem();

    /* =========================================================
       8. TOAST SYSTEM & CART COUNT
    ========================================================= */

    function showToast(message, icon = "✓") {
        let container = document.getElementById("toastContainer");
        if (!container) {
            container = document.createElement("div");
            container.id = "toastContainer";
            container.className = "toast-container";
            document.body.appendChild(container);
        }

        const toast = document.createElement("div");
        toast.className = "toast-item";
        toast.innerHTML = `
            <div class="toast-icon">${icon}</div>
            <div class="toast-content"><p class="toast-message">${escapeHtml(message)}</p></div>
            <button type="button" class="toast-close" aria-label="Close">✕</button>
        `;

        const closeBtn = toast.querySelector(".toast-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                toast.classList.add("toast-leaving");
                setTimeout(() => toast.remove(), 260);
            });
        }

        while (container.children.length >= 4) {
            container.firstElementChild.remove();
        }
        container.appendChild(toast);

        setTimeout(() => {
            if (toast.parentElement) {
                toast.classList.add("toast-leaving");
                setTimeout(() => toast.remove(), 260);
            }
        }, 3400);
    }

    function updateCartCount() {
        const total = cart.reduce(function (sum, item) {
            return sum + (Number(item.quantity) || 1);
        }, 0);

        document.querySelectorAll("#cartCount, .cart-count").forEach(function (counter) {
            if (counter) counter.textContent = total;
        });
    }

    function addToCart(product) {
        if (!product || !product.id) return;

        const quantity = Math.max(1, Number(product.quantity) || 1);
        const dimensions = product.dimensions || product.size || "";
        const font = product.font || "";
        const options = Array.isArray(product.options)
            ? (product.options.length === 1 && product.options[0] && typeof product.options[0] === "object" ? { ...product.options[0] } : product.options)
            : (product.options && typeof product.options === "object" ? { ...product.options } : {});

        const normalizeOpts = (o) => Array.isArray(o)
            ? (o.length === 1 && o[0] && typeof o[0] === "object" ? o[0] : o)
            : (o && typeof o === "object" ? o : {});

        const existingIndex = cart.findIndex(function (item) {
            return (
                String(item.id) === String(product.id) &&
                String(item.dimensions || item.size || "") === String(dimensions) &&
                String(item.customText || "") === String(product.customText || "") &&
                String(item.font || "") === String(font) &&
                String(item.material || "") === String(product.material || "") &&
                String(item.finish || "") === String(product.finish || "") &&
                String(item.mounting || "") === String(product.mounting || "") &&
                String(item.fileName || "") === String(product.fileName || "") &&
                String(item.designNotes || "") === String(product.designNotes || "") &&
                JSON.stringify(normalizeOpts(item.options)) === JSON.stringify(options)
            );
        });

        if (existingIndex !== -1) {
            cart[existingIndex].quantity = (Number(cart[existingIndex].quantity) || 0) + quantity;
            if (!cart[existingIndex].dimensions && dimensions) cart[existingIndex].dimensions = dimensions;
            if (!cart[existingIndex].font && font) cart[existingIndex].font = font;
            if (!cart[existingIndex].options || Array.isArray(cart[existingIndex].options)) cart[existingIndex].options = options;
        } else {
            cart.push({
                id: product.id,
                name: product.name || "Product",
                price: Number(product.price) || 0,
                quantity: quantity,
                size: product.size || dimensions,
                dimensions: dimensions,
                estimatedDimensions: product.estimatedDimensions || "",
                image: product.image || "images/company-logo.jpeg",
                color: product.color || "",
                colorName: product.colorName || "",
                thickness: product.thickness || "",
                acrylicCut: product.acrylicCut || "",
                acrylicColor: product.acrylicColor || "",
                environment: product.environment || "",
                dimmer: product.dimmer || "",
                mounting: product.mounting || "",
                fileName: product.fileName || "",
                designNotes: product.designNotes || "",
                designService: Boolean(product.designService),
                customText: product.customText || "",
                font: font,
                options: options,
                material: product.material || "",
                finish: product.finish || ""
            });
        }

        saveCart();
        updateCartCount();

        if (!window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            document.querySelectorAll("#cartCount, .cart-count").forEach(function (counter) {
                counter.classList.remove("cart-badge-pop");
                void counter.offsetWidth;
                counter.classList.add("cart-badge-pop");
            });
            const anchor = document.activeElement && document.activeElement.tagName === "BUTTON"
                ? document.activeElement
                : document.querySelector(".cart-icon");
            if (anchor && typeof anchor.getBoundingClientRect === "function") {
                const rect = anchor.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const colors = ["#ff0f39", "#facc15", "#38bdf8", "#10b981"];
                for (let i = 0; i < 8; i++) {
                    const dot = document.createElement("span");
                    dot.className = "mse-particle-dot";
                    const angle = (Math.PI * 2 * i) / 8;
                    const dist = 22 + (i % 2) * 10;
                    dot.style.left = `${cx}px`;
                    dot.style.top = `${cy}px`;
                    dot.style.backgroundColor = colors[i % colors.length];
                    dot.style.setProperty("--dx", `${Math.round(Math.cos(angle) * dist)}px`);
                    dot.style.setProperty("--dy", `${Math.round(Math.sin(angle) * dist)}px`);
                    document.body.appendChild(dot);
                    setTimeout(() => dot.remove(), 600);
                }
            }
        }

        const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
        showToast(isFr ? `${product.name} ajouté au panier !` : `${product.name} added to cart!`, "✓");
    }

    function getCardProduct(button, card) {
        if (!card) return null;

        let name = button?.getAttribute("data-name") || "";
        if (!name) {
            const nameElement = card.querySelector("h3, .shop-product-title, .product-title");
            if (nameElement) name = nameElement.textContent.trim();
        }

        let id = button?.getAttribute("data-id") || card.getAttribute("data-id") || slugify(name);
        let price = parseFloat(button?.getAttribute("data-price")) || parseFloat(card.getAttribute("data-price")) || 0;
        let image = button?.getAttribute("data-image") || card.querySelector("img")?.getAttribute("src") || "";

        let defaultSize = "Standard: 60 × 40 cm (Personnalisable)";
        if (id === "neon-signs") defaultSize = "Medium (~75 cm, Personnalisable)";
        else if (id.includes("3d") || id.includes("relief") || id.includes("letters")) defaultSize = "20 cm de hauteur (Personnalisable)";
        else if (id === "adhesive-stickers" || id === "wall-stickers") defaultSize = "15 × 15 cm (Sur-mesure)";
        else if (id.includes("vehicle")) defaultSize = "Medium Van · Trafic / Transporter (Personnalisable)";
        else if (id === "suspended-ceilings") defaultSize = "25 m² (Personnalisable)";
        else if (id.includes("awning")) defaultSize = "300 × 250 cm (Personnalisable)";
        else if (id.includes("caisson") || id.includes("drapeau") || id.includes("facades") || id.includes("signs")) defaultSize = "200 × 50 cm (Personnalisable)";

        return {
            id: id || "product",
            name: name || "Product",
            price: Number(price) || 0,
            quantity: 1,
            size: defaultSize,
            dimensions: defaultSize,
            image: image,
            fileName: "",
            designService: false,
            customText: "",
            material: "",
            finish: "",
            options: {
                size: defaultSize,
                dimensions: defaultSize
            }
        };
    }

    function setupCardCartButtons() {
        document.querySelectorAll(".shop-add-cart, .add-cart, .quick-add").forEach(function (button) {
            if (button.dataset.cartHandlerAttached === "true") return;
            button.dataset.cartHandlerAttached = "true";

            button.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();

                const card = button.closest(".shop-product, .product-card");
                const product = getCardProduct(button, card);
                if (product) addToCart(product);
            });
        });
    }

    setupCardCartButtons();

    /* =========================================================
       9. LOGOENSEIGNE 5-ENGINE MODULAR CUSTOMIZATION ARCHITECTURE
    ========================================================= */

    const ENGINE_MAP = {
        "neon-signs": "neon",
        "3d-raised-letters": "relief",
        "pvc-cut-letters": "relief",
        "acrylic-signs-displays": "relief",
        "lettres-3d-lumineuses": "relief",
        "lettres-3d-retro-halo": "relief",
        "lettres-3d-lateral": "relief",
        "lettres-3d-plateau-acp": "relief",
        "business-signs": "facade",
        "aluminium-facades": "facade",
        "caisson-lumineux": "facade",
        "enseigne-drapeau": "facade",
        "retractable-awnings": "facade",
        "suspended-ceilings": "facade",
        "vehicle-wrapping": "vehicle",
        "vehicle-lettering-graphics": "vehicle",
        "adhesive-stickers": "stickers",
        "wall-stickers": "stickers"
    };

    function getUniversalServicesFee(widthCm, heightCm) {
        let fee = 0;
        const installSelect = document.getElementById("serviceInstallationSelect");
        if (installSelect) {
            if (installSelect.value === "ground") fee += 350;
            else if (installSelect.value === "nacelle") fee += 750;
        }

        const elecCheck = document.getElementById("serviceElectricalCheck");
        if (elecCheck && elecCheck.checked) fee += 180;

        const surveyCheck = document.getElementById("serviceSurveyCheck");
        if (surveyCheck && surveyCheck.checked) fee += 120;

        const wM = (Number(widthCm) || 200) / 100;
        const hM = (Number(heightCm) || 50) / 100;
        const linearM = 2 * (wM + hM);
        const areaM2 = (wM * hM);

        const frameCheck = document.getElementById("serviceFrameCheck");
        if (frameCheck && frameCheck.checked) {
            fee += Math.round(linearM * 80);
        }

        const diffuserCheck = document.getElementById("serviceDiffuserCheck");
        if (diffuserCheck && diffuserCheck.checked) {
            fee += Math.round(areaM2 * 50);
        }

        return fee;
    }

    function getUniversalServicesOptions() {
        const opts = {};
        const installSelect = document.getElementById("serviceInstallationSelect");
        if (installSelect && installSelect.value !== "none") {
            const selectedOpt = installSelect.options[installSelect.selectedIndex];
            opts.installation = selectedOpt ? selectedOpt.textContent.trim() : installSelect.value;
        }
        const elecCheck = document.getElementById("serviceElectricalCheck");
        if (elecCheck && elecCheck.checked) opts.electricalAddon = true;
        const surveyCheck = document.getElementById("serviceSurveyCheck");
        if (surveyCheck && surveyCheck.checked) opts.surveyAddon = true;
        const frameRow = document.getElementById("serviceFrameRow");
        const frameCheck = document.getElementById("serviceFrameCheck");
        if (frameCheck && frameCheck.checked && (!frameRow || frameRow.style.display !== "none")) opts.frameAddon = true;
        const diffuserRow = document.getElementById("serviceDiffuserRow");
        const diffuserCheck = document.getElementById("serviceDiffuserCheck");
        if (diffuserCheck && diffuserCheck.checked && (!diffuserRow || diffuserRow.style.display !== "none")) opts.diffuserAddon = true;
        return opts;
    }

    let activeCustomizerEngine = "relief";
    let selectedProduct = null;
    let customizerCalculatedUnitPrice = 149;
    let customizerCalculatedTotal = 149;
    let customizerItemPayload = null;

    // Stage Elements
    const workshopStageBox = document.getElementById("workshopStageBox");
    const hudMetricsText = document.getElementById("hudMetricsText");
    const stageDayNightToggle = document.getElementById("stageDayNightToggle");
    const dayNightIcon = document.getElementById("dayNightIcon");
    const dayNightLabel = document.getElementById("dayNightLabel");

    // Quantity & Pricing Elements
    const productPriceDisplay = document.getElementById("productPriceDisplay");
    const productQuantity = document.getElementById("productQuantity");
    const quantityMinus = document.getElementById("quantityMinus");
    const quantityPlus = document.getElementById("quantityPlus");
    const productAddToCart = document.getElementById("productAddToCart");
    const buyNow = document.getElementById("buyNow");
    const productWishlist = document.getElementById("productWishlist");

    let isNightMode = true; // Lights ON by default for dramatic presentation

    // Helper: trigger price pulse & smooth numeric odometer roll
    let lastAnimatedPrice = null;
    let priceAnimFrame = null;
    function triggerPricePulse() {
        if (!productPriceDisplay) return;
        productPriceDisplay.classList.remove("price-pulse");
        void productPriceDisplay.offsetWidth; // reflow
        productPriceDisplay.classList.add("price-pulse");

        const targetVal = Number(customizerCalculatedTotal);
        if (
            !Number.isFinite(targetVal) ||
            (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        ) {
            lastAnimatedPrice = targetVal;
            return;
        }
        const startVal = lastAnimatedPrice === null ? targetVal : lastAnimatedPrice;
        lastAnimatedPrice = targetVal;
        if (Math.abs(targetVal - startVal) < 0.01) return;

        if (priceAnimFrame) cancelAnimationFrame(priceAnimFrame);
        const startTime = performance.now();
        const duration = 260;
        const step = (now) => {
            const p = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            const cur = startVal + (targetVal - startVal) * eased;
            productPriceDisplay.textContent = formatPrice(cur);
            if (p < 1) {
                priceAnimFrame = requestAnimationFrame(step);
            } else {
                productPriceDisplay.textContent = formatPrice(targetVal);
                priceAnimFrame = null;
            }
        };
        priceAnimFrame = requestAnimationFrame(step);
    }

    // Helper: update HUD pill
    function updateHudPill(widthCm, heightCm, count, extraLabel = "") {
        if (!hudMetricsText) return;
        const w = Number(widthCm) || 0;
        const h = Number(heightCm) || 0;
        const areaM2 = ((w * h) / 10000).toFixed(2);
        const cnt = Number(count) || 1;
        const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
        const elementWord = cnt > 1 ? (isFr ? "éléments" : "elements") : (isFr ? "élément" : "element");
        if (extraLabel) {
            hudMetricsText.textContent = `${w} × ${h} cm · ${areaM2} m² · ${extraLabel}`;
        } else {
            hudMetricsText.textContent = `${w} × ${h} cm · ${areaM2} m² · ${cnt} ${elementWord}`;
        }
    }

    /* ---------------------------------------------------------
       ENGINE 1: CUSTOM LED NEON SIGNS (`neon-signs`)
    --------------------------------------------------------- */
    const neonState = {
        text: "YOUR NEON",
        align: "center",
        font: "'Dancing Script', cursive",
        colorHex: "#ec4899",
        colorName: "Hot Magenta",
        glowColor: "#ec4899",
        size: "Medium",
        widthCm: 75,
        customHeightCm: 35,
        isCustomSize: false,
        sizeMult: 1.25,
        cutStyle: "shape",
        cutPrice: 0,
        finishStyle: "clear",
        finishPrice: 0,
        waterproof: "indoor",
        waterproofPrice: 0,
        dimmer: "inline",
        dimmerPrice: 0,
        mounting: "standoff",
        mountingPrice: 0
    };

    function initEngine1Neon() {
        const neonTextDisplay = document.getElementById("neonTextDisplay");
        const neonAcrylicSilhouette = document.getElementById("neonAcrylicSilhouette");
        const neonInputText = document.getElementById("neonInputText");
        const neonFontSelect = document.getElementById("neonFontSelect");
        const neonSelectedColorLabel = document.getElementById("neonSelectedColorLabel");

        function renderNeon() {
            if (!neonTextDisplay || !neonAcrylicSilhouette) return;

            // Render text
            const rawText = (neonInputText ? neonInputText.value : "") || "YOUR NEON";
            neonState.text = rawText;
            const lines = rawText.split("\n").filter(l => l.length > 0);
            const displayLines = lines.length ? lines : ["YOUR NEON"];

            neonTextDisplay.innerHTML = displayLines
                .map(line => `<span class="neon-line-span" style="font-family:${neonState.font};">${escapeHtml(line)}</span>`)
                .join("");

            neonTextDisplay.style.textAlign = neonState.align;

            // Lighting effects: ON vs OFF
            if (isNightMode) {
                neonTextDisplay.classList.remove("neon-glow-off");
                neonTextDisplay.classList.add("neon-glow-on");
                const col = neonState.glowColor;
                neonTextDisplay.style.color = "#ffffff";
                neonTextDisplay.style.textShadow = `
                    0 0 4px #ffffff,
                    0 0 10px ${col},
                    0 0 22px ${col},
                    0 0 45px ${col},
                    0 0 80px ${col}
                `;
            } else {
                neonTextDisplay.classList.remove("neon-glow-on");
                neonTextDisplay.classList.add("neon-glow-off");
                neonTextDisplay.style.color = "#a8a8af";
                neonTextDisplay.style.textShadow = "none";
            }

            // Acrylic Silhouette classes
            neonAcrylicSilhouette.className = "neon-acrylic-silhouette";
            if (neonState.cutStyle === "shape") neonAcrylicSilhouette.classList.add("neon-cut-shape");
            else if (neonState.cutStyle === "rect") neonAcrylicSilhouette.classList.add("neon-cut-rect");
            else if (neonState.cutStyle === "letter") neonAcrylicSilhouette.classList.add("neon-cut-letter");

            if (neonState.finishStyle === "clear") neonAcrylicSilhouette.classList.add("acrylic-finish-clear");
            else if (neonState.finishStyle === "black") neonAcrylicSilhouette.classList.add("acrylic-finish-black");
            else if (neonState.finishStyle === "mirror") neonAcrylicSilhouette.classList.add("acrylic-finish-mirror");

            // Dimensions calculation
            const charCount = rawText.replace(/\s+/g, "").length || 8;
            let approxWidth, approxHeight;
            if (neonState.isCustomSize) {
                approxWidth = Math.round(neonState.widthCm);
                approxHeight = Math.round(neonState.customHeightCm);
            } else {
                approxWidth = Math.max(35, Math.min(220, Math.round(neonState.widthCm + (charCount > 10 ? (charCount - 10) * 3 : 0))));
                approxHeight = Math.round(18 * displayLines.length * (neonState.sizeMult * 0.9));
            }
            updateHudPill(approxWidth, approxHeight, charCount);

            // 2026 Commercial Schedule: Base 350 € + (charCount × 14 € scaled by size) + add-ons
            const charRate = 14 * neonState.sizeMult;
            const baseNeon = 350;
            const lettersTotal = charCount * charRate;
            const universalAddons = getUniversalServicesFee(approxWidth, approxHeight);
            const unitPrice = Math.round(
                baseNeon + lettersTotal + neonState.cutPrice + neonState.finishPrice +
                neonState.waterproofPrice + neonState.dimmerPrice + neonState.mountingPrice + universalAddons
            );

            customizerCalculatedUnitPrice = unitPrice;
            const qty = Math.max(1, parseInt(productQuantity?.value, 10) || 1);
            customizerCalculatedTotal = unitPrice * qty;

            if (productPriceDisplay) {
                productPriceDisplay.textContent = formatPrice(customizerCalculatedTotal);
                triggerPricePulse();
            }

            // Build payload for cart
            const sizeLabel = neonState.isCustomSize
                ? `Custom: ${approxWidth} × ${approxHeight} cm`
                : `${neonState.size} (~${approxWidth} × ${approxHeight} cm)`;
            customizerItemPayload = {
                id: "neon-signs",
                name: `Enseigne Néon LED "${displayLines[0]}"`,
                price: customizerCalculatedUnitPrice,
                quantity: qty,
                size: sizeLabel,
                dimensions: `${approxWidth} × ${approxHeight} cm`,
                material: `Plexiglas Acrylique ${neonState.finishStyle.toUpperCase()}`,
                finish: `Néon LED Flex ${neonState.colorName} (${neonState.waterproof.toUpperCase()})`,
                customText: rawText,
                font: neonState.font,
                options: {
                    sizeTier: neonState.size,
                    widthCm: approxWidth,
                    heightCm: approxHeight,
                    dimensions: `${approxWidth} × ${approxHeight} cm`,
                    isCustomSize: neonState.isCustomSize,
                    cutStyle: neonState.cutStyle,
                    finishStyle: neonState.finishStyle,
                    waterproof: neonState.waterproof,
                    dimmer: neonState.dimmer,
                    mounting: neonState.mounting,
                    colorHex: neonState.colorHex
                },
                image: "images/neon-signs.jpg"
            };
        }

        // Event: Text input
        if (neonInputText) {
            neonInputText.addEventListener("input", renderNeon);
        }

        // Event: Alignment buttons
        document.querySelectorAll(".neon-align-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-align-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.align = this.getAttribute("data-align") || "center";
                renderNeon();
            });
        });

        // Event: Font Select
        if (neonFontSelect) {
            neonFontSelect.addEventListener("change", function () {
                neonState.font = this.value;
                renderNeon();
            });
        }

        // Event: Circular Color Swatches
        document.querySelectorAll(".neon-color-swatch-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-color-swatch-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.colorHex = this.getAttribute("data-color") || "#ec4899";
                neonState.glowColor = this.getAttribute("data-glow") || "#ec4899";
                neonState.colorName = this.getAttribute("data-name") || "Hot Magenta";
                if (neonSelectedColorLabel) {
                    neonSelectedColorLabel.textContent = `Couleur active : ${neonState.colorName}`;
                }
                renderNeon();
            });
        });

        // Event: Size Tiers
        document.querySelectorAll(".neon-size-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-size-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.size = this.getAttribute("data-size") || "Medium";
                neonState.isCustomSize = (neonState.size === "Custom");

                const customInputs = document.getElementById("neonCustomSizeInputs");
                if (customInputs) {
                    customInputs.style.display = neonState.isCustomSize ? "block" : "none";
                }

                if (neonState.isCustomSize) {
                    const wInput = document.getElementById("neonCustomWidth");
                    const hInput = document.getElementById("neonCustomHeight");
                    neonState.widthCm = parseFloat(wInput ? wInput.value : 90) || 90;
                    neonState.customHeightCm = parseFloat(hInput ? hInput.value : 35) || 35;
                    neonState.sizeMult = Math.max(0.8, (neonState.widthCm / 75) * 1.25);
                } else {
                    neonState.widthCm = parseFloat(this.getAttribute("data-width")) || 75;
                    neonState.sizeMult = parseFloat(this.getAttribute("data-mult")) || 1.25;
                }
                renderNeon();
            });
        });

        const neonCustomWidthInput = document.getElementById("neonCustomWidth");
        const neonCustomHeightInput = document.getElementById("neonCustomHeight");
        if (neonCustomWidthInput) {
            neonCustomWidthInput.addEventListener("input", function () {
                neonState.widthCm = Math.max(20, parseFloat(this.value) || 90);
                neonState.sizeMult = Math.max(0.8, (neonState.widthCm / 75) * 1.25);
                if (neonState.isCustomSize) renderNeon();
            });
        }
        if (neonCustomHeightInput) {
            neonCustomHeightInput.addEventListener("input", function () {
                neonState.customHeightCm = Math.max(15, parseFloat(this.value) || 35);
                if (neonState.isCustomSize) renderNeon();
            });
        }

        // Event: Cut Style
        document.querySelectorAll(".neon-cut-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-cut-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.cutStyle = this.getAttribute("data-cut") || "shape";
                neonState.cutPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderNeon();
            });
        });

        // Event: Finish Style
        document.querySelectorAll(".neon-finish-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-finish-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.finishStyle = this.getAttribute("data-finish") || "clear";
                neonState.finishPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderNeon();
            });
        });

        // Event: Waterproofing
        document.querySelectorAll(".neon-waterproof-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-waterproof-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.waterproof = this.getAttribute("data-env") || "indoor";
                neonState.waterproofPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderNeon();
            });
        });

        // Event: Dimmer
        document.querySelectorAll(".neon-dimmer-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-dimmer-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.dimmer = this.getAttribute("data-dimmer") || "inline";
                neonState.dimmerPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderNeon();
            });
        });

        // Event: Mounting
        document.querySelectorAll(".neon-mounting-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".neon-mounting-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                neonState.mounting = this.getAttribute("data-mount") || "standoff";
                neonState.mountingPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderNeon();
            });
        });

        renderNeon();
        return renderNeon;
    }

    /* ---------------------------------------------------------
       ENGINE 2: 3D RELIEF LETTERS & CUT LOGOS
       (`3d-raised-letters`, `pvc-cut-letters`, `acrylic-signs-displays`)
    --------------------------------------------------------- */
    const reliefState = {
        text: "YOUR SIGN",
        font: "'DM Sans', sans-serif",
        heightCm: 20,
        customHeightCm: 35,
        customWidthCm: 0,
        isCustomHeight: false,
        thickness: "10mm",
        thicknessPrice: 15,
        thicknessMult: 0.12,
        material: "pvc-white",
        materialColor: "#ffffff",
        materialPrice: 0,
        ralCode: "RAL 7016",
        led: "none",
        ledPrice: 0,
        fixing: "none",
        fixingPrice: 0,
        template: false,
        templatePrice: 0,
        edgeFinish: "Raw Factory Machined Edge",
        edgePrice: 0,
        ledKelvin: "6000K Cool",
        ledGlow: "#e0f2fe",
        kelvinPrice: 0,
        transformer: false,
        standoffOffset: "15mm Inox",
        standoffOffsetPrice: 0,
        acrylicPreset: "",
        acrylicMarking: "UV Full-Color Direct Print",
        acrylicMarkingPrice: 0,
        acrylicPreDrill: true,
        fileName: ""
    };

    function initEngine2Relief(product) {
        const reliefTextDisplay = document.getElementById("reliefTextDisplay");
        const reliefInputText = document.getElementById("reliefInputText");
        const reliefFontSelect = document.getElementById("reliefFontSelect");
        const reliefHeightSelect = document.getElementById("reliefHeightSelect");
        const reliefRalContainer = document.getElementById("reliefRalPickerRow");
        const reliefRalInput = document.getElementById("reliefRalCodeInput");
        const reliefColorPicker = document.getElementById("reliefHexColor");
        const reliefTemplateCheck = document.getElementById("reliefTemplateCheck");
        const acrylicPlaqueExtras = document.getElementById("acrylicPlaqueExtras");
        const reliefLedExtras = document.getElementById("reliefLedExtras");
        const reliefStandoffOffsetRow = document.getElementById("reliefStandoffOffsetRow");

        if (acrylicPlaqueExtras) {
            acrylicPlaqueExtras.style.display = (product.id === "acrylic-signs-displays") ? "block" : "none";
            if (product.id === "acrylic-signs-displays" && !reliefState.acrylicPreset) {
                reliefState.acrylicPreset = "Medical / Santé (30 × 20 cm)";
            }
        }

        function renderRelief() {
            if (!reliefTextDisplay) return;

            const text = (reliefInputText ? reliefInputText.value : "") || "YOUR SIGN";
            reliefState.text = text;
            reliefTextDisplay.textContent = text;
            reliefTextDisplay.style.fontFamily = reliefState.font;
            reliefTextDisplay.style.color = reliefState.materialColor;

            // Thickness class
            reliefTextDisplay.className = "relief-text-render";
            reliefTextDisplay.classList.add(`thickness-${reliefState.thickness}`);

            // Lighting effects & dynamic Kelvin glow tint
            reliefTextDisplay.style.textShadow = "";
            if (isNightMode) {
                if (reliefState.led === "halo") {
                    reliefTextDisplay.classList.add("relief-halo-backlit");
                    if (reliefState.ledGlow) {
                        reliefTextDisplay.style.textShadow = `0 0 14px ${reliefState.ledGlow}, 0 0 32px ${reliefState.ledGlow}`;
                    }
                } else if (reliefState.led === "front") {
                    reliefTextDisplay.classList.add("relief-front-lit");
                    if (reliefState.ledGlow) {
                        reliefTextDisplay.style.textShadow = `0 0 8px #ffffff, 0 0 20px ${reliefState.ledGlow}`;
                    }
                }
            }

            if (reliefLedExtras) {
                reliefLedExtras.style.display = (reliefState.led !== "none") ? "block" : "none";
            }
            if (reliefStandoffOffsetRow) {
                reliefStandoffOffsetRow.style.display = (reliefState.fixing === "standoff") ? "block" : "none";
            }

            // Standoff hardware studs
            const standoffContainer = document.getElementById("standoffContainer");
            if (standoffContainer) {
                standoffContainer.classList.toggle("standoff-hardware-studs", reliefState.fixing === "standoff");
            }

            // Live dimensions
            const charCount = text.replace(/\s+/g, "").length || 6;
            const approxWidth = (reliefState.isCustomHeight && reliefState.customWidthCm > 0)
                ? Math.round(reliefState.customWidthCm)
                : Math.round(charCount * (reliefState.heightCm * 0.65));
            const approxHeight = Math.round(reliefState.heightCm);
            updateHudPill(approxWidth, approxHeight, charCount);

            // 2026 Commercial Schedule Calculations
            const universalAddons = getUniversalServicesFee(approxWidth, approxHeight);
            const ledExtrasFee = reliefState.led !== "none"
                ? ((reliefState.kelvinPrice || 0) + (reliefState.transformer ? 45 : 0))
                : 0;
            const standoffFee = reliefState.fixing === "standoff" ? (reliefState.standoffOffsetPrice || 0) : 0;
            const extraFinishFee = (reliefState.edgePrice || 0) +
                (product.id === "acrylic-signs-displays" ? (reliefState.acrylicMarkingPrice || 0) : 0) +
                ledExtrasFee +
                standoffFee;
            let unitPrice = 0;

            if (product.id === "lettres-3d-lumineuses") {
                // Item 6: Lettres 3D éclairées en façade: 365 € / lettre
                unitPrice = Math.round((charCount * 365) + reliefState.materialPrice + reliefState.fixingPrice + (reliefState.template ? 12 : 0) + extraFinishFee + universalAddons);
            } else if (product.id === "lettres-3d-retro-halo" || (product.id === "3d-raised-letters" && reliefState.led === "halo")) {
                // Item 7: Lettres 3D rétroéclairées (Halo): 390 € / lettre
                unitPrice = Math.round((charCount * 390) + reliefState.materialPrice + reliefState.fixingPrice + (reliefState.template ? 12 : 0) + extraFinishFee + universalAddons);
            } else if (product.id === "lettres-3d-lateral") {
                // Item 8: Lettres 3D éclairage latéral: 390 € / lettre
                unitPrice = Math.round((charCount * 390) + reliefState.materialPrice + reliefState.fixingPrice + (reliefState.template ? 12 : 0) + extraFinishFee + universalAddons);
            } else if (product.id === "lettres-3d-plateau-acp") {
                // Item 9: Lettres 3D sur plateau ACP: 600 € / m² backplate + letter rate
                const backplateM2 = Math.max(0.6, (approxWidth * (approxHeight * 2)) / 10000);
                unitPrice = Math.round((backplateM2 * 600) + (charCount * 35) + reliefState.materialPrice + reliefState.fixingPrice + extraFinishFee + universalAddons);
            } else if (product.id === "pvc-cut-letters") {
                // Item 4: Enseigne PVC / Forex: 100 € / m² (+19mm: +€30, +30mm: +€50)
                const baseM2 = Math.max(100, Math.round(((approxWidth * approxHeight) / 10000) * 100 * 8));
                unitPrice = Math.round(baseM2 + reliefState.thicknessPrice + reliefState.materialPrice + reliefState.fixingPrice + (reliefState.template ? 12 : 0) + extraFinishFee + universalAddons);
            } else {
                // Default 3D letters / plaques (Raw relief 180 € base + letter rate)
                const baseRate = Number(product.price) || 180;
                const letterRate = reliefState.led === "front" ? 365 : (reliefState.led === "halo" ? 390 : 35);
                const lettersFee = charCount > 1 ? (charCount - 1) * letterRate : 0;
                unitPrice = Math.round(baseRate + lettersFee + reliefState.thicknessPrice + reliefState.materialPrice + reliefState.fixingPrice + (reliefState.template ? 12 : 0) + extraFinishFee + universalAddons);
            }

            customizerCalculatedUnitPrice = unitPrice;
            const qty = Math.max(1, parseInt(productQuantity?.value, 10) || 1);
            customizerCalculatedTotal = unitPrice * qty;

            if (productPriceDisplay) {
                productPriceDisplay.textContent = formatPrice(customizerCalculatedTotal);
                triggerPricePulse();
            }

            const sizeString = reliefState.isCustomHeight
                ? `Custom: ${reliefState.heightCm} cm (${approxWidth} × ${approxHeight} cm)`
                : `${reliefState.heightCm} cm (${approxWidth} × ${approxHeight} cm)`;
            customizerItemPayload = {
                id: product.id,
                name: `${product.name} "${text}" (${reliefState.thickness})`,
                price: customizerCalculatedUnitPrice,
                quantity: qty,
                size: sizeString,
                dimensions: `${approxWidth} × ${approxHeight} cm`,
                material: `${reliefState.material.toUpperCase()} (Relief ${reliefState.thickness})`,
                finish: reliefState.material === "pvc-ral" ? `Laquage RAL ${reliefState.ralCode} · ${reliefState.edgeFinish}` : reliefState.edgeFinish,
                customText: text,
                font: reliefState.font,
                fileName: reliefState.fileName || "",
                mounting: reliefState.fixing === "standoff" ? `Standoffs (${reliefState.standoffOffset})` : "Double-Sided VHB Pro",
                options: {
                    heightCm: reliefState.heightCm,
                    widthCm: approxWidth,
                    dimensions: `${approxWidth} × ${approxHeight} cm`,
                    isCustomSize: reliefState.isCustomHeight,
                    thickness: reliefState.thickness,
                    material: reliefState.material,
                    edgeFinish: reliefState.edgeFinish,
                    led: reliefState.led,
                    ledKelvin: reliefState.led !== "none" ? reliefState.ledKelvin : "",
                    transformerIncluded: reliefState.led !== "none" ? reliefState.transformer : false,
                    fixing: reliefState.fixing,
                    standoffOffset: reliefState.fixing === "standoff" ? reliefState.standoffOffset : "",
                    template: reliefState.template,
                    ralCode: reliefState.ralCode,
                    acrylicPreset: product.id === "acrylic-signs-displays" ? reliefState.acrylicPreset : "",
                    acrylicMarking: product.id === "acrylic-signs-displays" ? reliefState.acrylicMarking : "",
                    acrylicPreDrill: product.id === "acrylic-signs-displays" ? reliefState.acrylicPreDrill : false,
                    fileName: reliefState.fileName || ""
                },
                image: product.image || "images/3d-raised-letters.jpg"
            };
        }

        if (reliefInputText) reliefInputText.addEventListener("input", renderRelief);
        if (reliefFontSelect) {
            reliefFontSelect.addEventListener("change", function () {
                reliefState.font = this.value;
                renderRelief();
            });
        }
        if (reliefHeightSelect) {
            reliefHeightSelect.addEventListener("change", function () {
                if (this.value === "custom") {
                    reliefState.isCustomHeight = true;
                    const container = document.getElementById("reliefCustomHeightInputs");
                    if (container) container.style.display = "block";
                    const customHVal = document.getElementById("reliefCustomHeightVal");
                    reliefState.heightCm = parseFloat(customHVal ? customHVal.value : 35) || 35;
                } else {
                    reliefState.isCustomHeight = false;
                    const container = document.getElementById("reliefCustomHeightInputs");
                    if (container) container.style.display = "none";
                    reliefState.heightCm = parseFloat(this.value) || 20;
                }
                renderRelief();
            });
        }

        const reliefCustomHeightVal = document.getElementById("reliefCustomHeightVal");
        const reliefCustomWidthVal = document.getElementById("reliefCustomWidthVal");
        if (reliefCustomHeightVal) {
            reliefCustomHeightVal.addEventListener("input", function () {
                reliefState.heightCm = Math.max(5, parseFloat(this.value) || 35);
                if (reliefState.isCustomHeight) renderRelief();
            });
        }
        if (reliefCustomWidthVal) {
            reliefCustomWidthVal.addEventListener("input", function () {
                reliefState.customWidthCm = parseFloat(this.value) || 0;
                if (reliefState.isCustomHeight) renderRelief();
            });
        }

        // Relief method toggle (text vs upload)
        document.querySelectorAll(".relief-method-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".relief-method-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                const method = this.getAttribute("data-method") || "text";
                const textGroup = document.getElementById("reliefTextGroup");
                const uploadGroup = document.getElementById("reliefUploadGroup");
                if (textGroup) textGroup.style.display = (method === 'text') ? 'block' : 'none';
                if (uploadGroup) uploadGroup.style.display = (method === 'upload') ? 'block' : 'none';
                renderRelief();
            });
        });

        // Relief file upload handler
        const reliefFileInput = document.getElementById("reliefFileInput");
        if (reliefFileInput) {
            reliefFileInput.addEventListener("change", function () {
                const file = this.files && this.files[0];
                if (!file) return;
                reliefState.fileName = file.name;
                const reliefLogoDisplay = document.getElementById("reliefLogoDisplay");
                if (reliefLogoDisplay && (file.type.startsWith('image/') || /\.svg$/i.test(file.name))) {
                    const reader = new FileReader();
                    reader.onload = function (e) {
                        reliefLogoDisplay.src = e.target.result;
                        reliefLogoDisplay.style.display = 'block';
                        if (reliefTextDisplay) reliefTextDisplay.style.display = 'none';
                    };
                    reader.readAsDataURL(file);
                }
                renderRelief();
            });
        }

        // Thickness buttons
        document.querySelectorAll(".relief-thick-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".relief-thick-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                reliefState.thickness = this.getAttribute("data-thick") || "10mm";
                reliefState.thicknessPrice = parseFloat(this.getAttribute("data-price")) || 15;
                if (reliefState.thickness === "5mm") reliefState.thicknessMult = 0.08;
                else if (reliefState.thickness === "10mm") reliefState.thicknessMult = 0.12;
                else if (reliefState.thickness === "19mm") reliefState.thicknessMult = 0.18;
                else if (reliefState.thickness === "30mm") reliefState.thicknessMult = 0.28;
                renderRelief();
            });
        });

        const reliefMaterialSelectEl = document.getElementById("reliefMaterialSelect");
        if (reliefMaterialSelectEl) {
            reliefMaterialSelectEl.addEventListener("change", function () {
                const val = this.value;
                reliefState.material = val;
                // Map material to color and price
                const matMap = {
                    'pvc-white': { color: '#ffffff', price: 0 },
                    'pvc-black': { color: '#1f2024', price: 0 },
                    'pvc-ral': { color: '#383e42', price: 35 },
                    'dibond-silver': { color: '#c0c0c0', price: 25 },
                    'dibond-gold': { color: '#c5a059', price: 30 },
                    'acrylic-clear': { color: '#e0f0ff', price: 20 },
                    'acrylic-frosted': { color: '#d8e8f0', price: 25 },
                    'acrylic-black': { color: '#1a1a1a', price: 25 },
                    'alu-brushed': { color: '#cbd5e1', price: 25 },
                    'mirror-inox': { color: '#e2e8f0', price: 45 },
                    'natural-wood': { color: '#c89d66', price: 20 }
                };
                const entry = matMap[val] || { color: '#ffffff', price: 0 };
                reliefState.materialColor = entry.color;
                reliefState.materialPrice = entry.price;

                // Show/hide RAL picker row
                const ralPickerRow = document.getElementById("reliefRalPickerRow");
                if (ralPickerRow) {
                    ralPickerRow.style.display = (val === 'pvc-ral') ? 'flex' : 'none';
                }
                renderRelief();
            });
        }

        if (reliefColorPicker) {
            reliefColorPicker.addEventListener("input", function () {
                reliefState.materialColor = this.value;
                renderRelief();
            });
        }
        if (reliefRalInput) {
            reliefRalInput.addEventListener("input", function () {
                reliefState.ralCode = this.value;
                renderRelief();
            });
        }

        // LED lighting buttons
        document.querySelectorAll(".relief-led-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".relief-led-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                reliefState.led = this.getAttribute("data-led") || "none";
                reliefState.ledPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderRelief();
            });
        });

        // Fixing buttons
        document.querySelectorAll(".relief-fix-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".relief-fix-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                reliefState.fixing = this.getAttribute("data-fix") || "none";
                reliefState.fixingPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderRelief();
            });
        });

        if (reliefTemplateCheck) {
            reliefTemplateCheck.addEventListener("change", function () {
                reliefState.template = this.checked;
                renderRelief();
            });
        }

        // Side-edge finish
        const reliefEdgeSelect = document.getElementById("reliefEdgeSelect");
        if (reliefEdgeSelect) {
            reliefEdgeSelect.addEventListener("change", function () {
                reliefState.edgeFinish = this.options[this.selectedIndex]?.text.split(" (+")[0] || this.value;
                reliefState.edgePrice = this.value === "painted-match" ? 25 : 0;
                renderRelief();
            });
        }

        // LED Kelvin temperature & Transformer
        document.querySelectorAll(".relief-kelvin-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".relief-kelvin-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                reliefState.ledKelvin = this.getAttribute("data-kelvin") || "6000K Cool";
                reliefState.ledGlow = this.getAttribute("data-glow") || "#e0f2fe";
                reliefState.kelvinPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderRelief();
            });
        });

        const reliefTransformerCheck = document.getElementById("reliefTransformerCheck");
        if (reliefTransformerCheck) {
            reliefTransformerCheck.addEventListener("change", function () {
                reliefState.transformer = this.checked;
                renderRelief();
            });
        }

        // Standoff spacer depth
        const reliefOffsetSelect = document.getElementById("reliefOffsetSelect");
        if (reliefOffsetSelect) {
            reliefOffsetSelect.addEventListener("change", function () {
                reliefState.standoffOffset = this.value;
                if (this.value.includes("30mm")) reliefState.standoffOffsetPrice = 10;
                else if (this.value.includes("50mm")) reliefState.standoffOffsetPrice = 20;
                else reliefState.standoffOffsetPrice = 0;
                renderRelief();
            });
        }

        // Acrylic Plaque Presets & Marking
        document.querySelectorAll(".acrylic-preset-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".acrylic-preset-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                reliefState.acrylicPreset = this.getAttribute("data-label") || "";
                const presetW = parseFloat(this.getAttribute("data-w")) || 30;
                const presetH = parseFloat(this.getAttribute("data-h")) || 20;
                reliefState.isCustomHeight = true;
                reliefState.heightCm = presetH;
                reliefState.customWidthCm = presetW;
                renderRelief();
            });
        });

        const acrylicMarkingSelect = document.getElementById("acrylicMarkingSelect");
        if (acrylicMarkingSelect) {
            acrylicMarkingSelect.addEventListener("change", function () {
                reliefState.acrylicMarking = this.options[this.selectedIndex]?.text.split(" (+")[0] || this.value;
                reliefState.acrylicMarkingPrice = this.value === "back-engraved" ? 15 : 0;
                renderRelief();
            });
        }

        const acrylicPreDrillCheck = document.getElementById("acrylicPreDrillCheck");
        if (acrylicPreDrillCheck) {
            acrylicPreDrillCheck.addEventListener("change", function () {
                reliefState.acrylicPreDrill = this.checked;
                renderRelief();
            });
        }

        if (product.id === "lettres-3d-lumineuses") {
            reliefState.led = "front";
        } else if (product.id === "lettres-3d-retro-halo" || product.id === "lettres-3d-lateral") {
            reliefState.led = "halo";
        }
        document.querySelectorAll(".relief-led-btn").forEach(btn => {
            btn.classList.toggle("active", btn.getAttribute("data-led") === reliefState.led);
        });

        renderRelief();
        return renderRelief;
    }

    /* ---------------------------------------------------------
       ENGINE 3: COMMERCIAL FACADES, SIGNS, AWNINGS, CEILINGS
       (`business-signs`, `aluminium-facades`, `retractable-awnings`, `suspended-ceilings`)
    --------------------------------------------------------- */
    const facadeState = {
        signText: "MY STOREFRONT",
        font: "'Montserrat', sans-serif",
        widthCm: 200,
        heightCm: 50,
        customWidthCm: 250,
        customHeightCm: 70,
        isCustomDim: false,
        type: "lightbox",
        substrate: "alu-black",
        substratePrice: 0,
        lighting: "led-backlit",
        lightingPrice: 0,
        typePrice: 0,
        faces: "single",
        facesPrice: 0,
        shape: "rectangle",
        shapePrice: 0,
        profileDepth: "60mm Slim",
        depthPrice: 0,
        frameColor: "RAL 9005 Matte Black",
        ledKelvin: "6000K Cool White",
        lamination: "UV Matte Standard",
        laminationPrice: 0,
        drilling: "Square Corners · No Holes",
        drillingPrice: 0,
        awningFabricColor: "#2b2f33",
        awningMotor: "manual",
        awningCoffre: "Monobloc",
        coffrePrice: 0,
        awningProjection: "1.50 m",
        projectionPrice: 0,
        awningValance: false,
        awningLedArms: false,
        awningSensor: false,
        ceilingArea: 25,
        ceilingLedCount: 4,
        ceilingSystem: "Mineral Acoustic Tiles",
        ceilingM2Extra: 0,
        ceilingPerimeterLed: false
    };

    function initEngine3Facade(product) {
        const isAwning = product.id === "retractable-awnings";
        const isCeiling = product.id === "suspended-ceilings";
        const isFlatSign = product.id === "business-signs" || product.id === "aluminium-facades";

        if (isAwning) facadeState.type = "awning";
        else if (isCeiling) facadeState.type = "ceiling";
        else if (isFlatSign) facadeState.type = "flat";
        else facadeState.type = "lightbox";

        // Set active button in Step 1
        document.querySelectorAll(".facade-type-btn").forEach(btn => {
            btn.classList.toggle("active", btn.getAttribute("data-type") === facadeState.type);
        });

        const facadeSignSubView = document.getElementById("facadeSignSubView");
        const facadeAwningSubView = document.getElementById("facadeAwningSubView");
        const facadeCeilingSubView = document.getElementById("facadeCeilingSubView");
        const facadeLightboxExtras = document.getElementById("facadeLightboxExtras");
        const facadeFlatExtras = document.getElementById("facadeFlatExtras");
        const facadeAwningExtras = document.getElementById("facadeAwningExtras");
        const facadeCeilingExtras = document.getElementById("facadeCeilingExtras");

        function updateSubViews() {
            const currentType = facadeState.type;
            if (facadeSignSubView) facadeSignSubView.style.display = (currentType !== "awning" && currentType !== "ceiling") ? "flex" : "none";
            if (facadeAwningSubView) facadeAwningSubView.style.display = (currentType === "awning") ? "flex" : "none";
            if (facadeCeilingSubView) facadeCeilingSubView.style.display = (currentType === "ceiling") ? "flex" : "none";

            if (facadeLightboxExtras) facadeLightboxExtras.style.display = (currentType === "lightbox") ? "block" : "none";
            if (facadeFlatExtras) facadeFlatExtras.style.display = (currentType === "flat") ? "block" : "none";
            if (facadeAwningExtras) facadeAwningExtras.style.display = (currentType === "awning") ? "block" : "none";
            if (facadeCeilingExtras) facadeCeilingExtras.style.display = (currentType === "ceiling") ? "block" : "none";
        }

        updateSubViews();

        function renderFacade() {
            updateSubViews();
            const currentType = facadeState.type;
            let unitPrice = Number(product.price) || 99;

            if (currentType === "awning") {
                // Awning rendering
                const fabricSlope = document.getElementById("awningFabricSlope");
                const valance = document.getElementById("awningValance");
                const valanceText = document.getElementById("awningValanceText");

                if (fabricSlope) {
                    fabricSlope.style.background = facadeState.awningFabricColor;
                    fabricSlope.style.boxShadow = (facadeState.awningLedArms && isNightMode)
                        ? "0 18px 40px rgba(255, 224, 160, 0.38)"
                        : "";
                }
                if (valance) {
                    valance.style.background = facadeState.awningFabricColor;
                    valance.style.borderTop = facadeState.awningValance ? "2px solid rgba(255, 255, 255, 0.45)" : "";
                }
                if (valanceText) {
                    valanceText.textContent = facadeState.signText || "LE BISTROT PARISIEN";
                    if (facadeState.font) valanceText.style.fontFamily = facadeState.font;
                }

                updateHudPill(facadeState.widthCm || 300, 250, 1, "Store Banne");

                const baseAwning = 299;
                const universalAddons = getUniversalServicesFee(facadeState.widthCm || 300, 250);
                const awningExtras = (facadeState.coffrePrice || 0)
                    + (facadeState.projectionPrice || 0)
                    + (facadeState.awningValance ? 65 : 0)
                    + (facadeState.awningLedArms ? 110 : 0)
                    + (facadeState.awningSensor ? 95 : 0);
                unitPrice = Math.round(baseAwning + facadeState.substratePrice + facadeState.lightingPrice + facadeState.typePrice + awningExtras + universalAddons);

                const sizeString = facadeState.isCustomDim
                    ? `Custom: ${facadeState.widthCm} × 250 cm (${facadeState.awningProjection})`
                    : `${facadeState.widthCm} × 250 cm (${facadeState.awningProjection})`;
                customizerItemPayload = {
                    id: product.id,
                    name: `Store Banne Rétractable (${facadeState.widthCm} cm · ${facadeState.awningProjection})`,
                    price: unitPrice,
                    quantity: Math.max(1, parseInt(productQuantity?.value, 10) || 1),
                    size: sizeString,
                    dimensions: `${facadeState.widthCm} × 250 cm`,
                    material: `Toile Anti-UV Dickson · ${facadeState.awningCoffre}`,
                    finish: `Motorisation: ${facadeState.lighting.toUpperCase()}${facadeState.awningValance ? " · Lambrequin Imprimé" : ""}${facadeState.awningLedArms ? " · LED Bras" : ""}${facadeState.awningSensor ? " · Capteur Vent/Soleil" : ""}`,
                    customText: facadeState.signText,
                    font: facadeState.font,
                    options: {
                        type: "awning",
                        widthCm: facadeState.widthCm,
                        heightCm: 250,
                        dimensions: `${facadeState.widthCm} × 250 cm`,
                        isCustomSize: facadeState.isCustomDim,
                        lighting: facadeState.lighting,
                        awningCoffre: facadeState.awningCoffre,
                        awningProjection: facadeState.awningProjection,
                        awningValance: facadeState.awningValance,
                        awningLedArms: facadeState.awningLedArms,
                        awningSensor: facadeState.awningSensor
                    },
                    image: product.image
                };

            } else if (currentType === "ceiling") {
                // Ceiling rendering
                const ceilingTilesGrid = document.getElementById("ceilingTilesGrid");
                if (ceilingTilesGrid) {
                    ceilingTilesGrid.style.boxShadow = (facadeState.ceilingPerimeterLed && isNightMode)
                        ? "0 0 32px rgba(255, 244, 214, 0.5), inset 0 0 18px rgba(255, 244, 214, 0.25)"
                        : "";
                    ceilingTilesGrid.style.borderColor = facadeState.ceilingPerimeterLed ? "rgba(255, 232, 179, 0.7)" : "";
                }

                updateHudPill(500, 500, facadeState.ceilingArea, `${facadeState.ceilingArea} m²`);
                const universalAddons = getUniversalServicesFee(500, 500);
                const ceilingM2Rate = 28 + (facadeState.ceilingM2Extra || 0);
                const perimeterLedFee = facadeState.ceilingPerimeterLed ? 140 : 0;

                unitPrice = Math.round(399 + (facadeState.ceilingArea * ceilingM2Rate) + (facadeState.ceilingLedCount * 45) + perimeterLedFee + facadeState.typePrice + universalAddons);

                customizerItemPayload = {
                    id: product.id,
                    name: `Faux Plafond (${facadeState.ceilingArea} m² · ${facadeState.ceilingSystem})`,
                    price: unitPrice,
                    quantity: Math.max(1, parseInt(productQuantity?.value, 10) || 1),
                    size: `Custom: ${facadeState.ceilingArea} m²`,
                    dimensions: `${facadeState.ceilingArea} m²`,
                    material: facadeState.ceilingSystem,
                    finish: `${facadeState.ceilingLedCount} Pavés LED Inclus${facadeState.ceilingPerimeterLed ? " · Gorge LED Périphérique" : ""}`,
                    customText: "",
                    options: {
                        type: "ceiling",
                        area: facadeState.ceilingArea,
                        dimensions: `${facadeState.ceilingArea} m²`,
                        isCustomSize: true,
                        ledCount: facadeState.ceilingLedCount,
                        ceilingSystem: facadeState.ceilingSystem,
                        ceilingPerimeterLed: facadeState.ceilingPerimeterLed
                    },
                    image: product.image
                };

            } else {
                // Business signs & Aluminium facades & Lightbox
                const facadeSignText = document.getElementById("facadeSignText");
                const ledTroughRamp = document.getElementById("ledTroughRamp");
                const facadeCassetteBoard = document.getElementById("facadeCassetteBoard");

                if (facadeSignText) {
                    facadeSignText.textContent = facadeState.signText || "BUSINESS SIGN";
                    if (facadeState.font) facadeSignText.style.fontFamily = facadeState.font;
                }

                if (ledTroughRamp) {
                    const isRamp = facadeState.lighting === "spotlights";
                    ledTroughRamp.style.display = isRamp ? "block" : "none";
                    ledTroughRamp.classList.toggle("ramp-active", isNightMode && isRamp);
                }

                if (facadeCassetteBoard) {
                    const isBacklit = facadeState.lighting === "led-backlit" || facadeState.lighting === "led-edge";
                    facadeCassetteBoard.classList.toggle("board-backlit-glow", isNightMode && isBacklit);

                    if (currentType === "lightbox") {
                        if (facadeState.shape === "round") {
                            facadeCassetteBoard.style.borderRadius = "50%";
                            facadeCassetteBoard.style.width = "min(210px, 72vw)";
                            facadeCassetteBoard.style.height = "min(210px, 72vw)";
                        } else if (facadeState.shape === "square") {
                            facadeCassetteBoard.style.borderRadius = "10px";
                            facadeCassetteBoard.style.width = "min(220px, 72vw)";
                            facadeCassetteBoard.style.height = "min(220px, 72vw)";
                        } else {
                            facadeCassetteBoard.style.borderRadius = "";
                            facadeCassetteBoard.style.width = "";
                            facadeCassetteBoard.style.height = "";
                        }

                        if (facadeState.frameColor === "Anodized Silver") {
                            facadeCassetteBoard.style.borderColor = "#c4c9d4";
                        } else if (facadeState.frameColor === "RAL 7016 Anthracite") {
                            facadeCassetteBoard.style.borderColor = "#4b525c";
                        } else {
                            facadeCassetteBoard.style.borderColor = "";
                        }
                    } else {
                        facadeCassetteBoard.style.borderRadius = "";
                        facadeCassetteBoard.style.width = "";
                        facadeCassetteBoard.style.height = "";
                        facadeCassetteBoard.style.borderColor = "";
                    }

                    if (isNightMode && isBacklit) {
                        const kelvinGlow = facadeState.ledKelvin.startsWith("3000K")
                            ? "0 0 34px rgba(255, 214, 153, 0.42)"
                            : facadeState.ledKelvin.startsWith("4000K")
                                ? "0 0 34px rgba(255, 250, 236, 0.42)"
                                : "0 0 34px rgba(210, 235, 255, 0.42)";
                        facadeCassetteBoard.style.boxShadow = kelvinGlow;
                    } else {
                        facadeCassetteBoard.style.boxShadow = "";
                    }
                }

                updateHudPill(facadeState.widthCm, facadeState.heightCm, 1, "Façade Magasin");

                const areaM2 = (facadeState.widthCm * facadeState.heightCm) / 10000;
                const universalAddons = getUniversalServicesFee(facadeState.widthCm, facadeState.heightCm);
                const modeExtrasFee = (currentType === "lightbox")
                    ? ((facadeState.facesPrice || 0) + (facadeState.shapePrice || 0) + (facadeState.depthPrice || 0))
                    : ((facadeState.laminationPrice || 0) + (facadeState.drillingPrice || 0));

                if (product.id === "caisson-lumineux") {
                    // Item 10: Caisson lumineux (Plexi + LED): 460 € / m² (PVC face: 390 € / m²)
                    const m2Rate = (facadeState.substrate === "plexi-opal") ? 460 : 390;
                    unitPrice = Math.round(Math.max(460, areaM2 * m2Rate) + facadeState.lightingPrice + modeExtrasFee + universalAddons);
                } else if (product.id === "enseigne-drapeau") {
                    // Item 11: Enseigne drapeau double face: 850 € non-LED / 1 250 € LED
                    const isLed = (facadeState.lighting === "led-backlit" || facadeState.lighting === "led-edge");
                    const baseRate = isLed ? 1250 : 850;
                    unitPrice = Math.round(baseRate + facadeState.typePrice + modeExtrasFee + universalAddons);
                } else if (product.id === "aluminium-facades") {
                    // Item 2: Enseigne ACP / Dibond: 175 € / m² brut / 225 € / m² imprimé
                    const isPrinted = (facadeState.substrate === "alu-anthracite" || facadeState.substrate === "plexi-opal");
                    const m2Rate = isPrinted ? 225 : 175;
                    unitPrice = Math.round(Math.max(175, areaM2 * m2Rate) + facadeState.lightingPrice + modeExtrasFee + universalAddons);
                } else {
                    // Item 1: Enseigne 2D Plate (PVC / Alu): 100 € / m²
                    unitPrice = Math.round(Math.max(100, areaM2 * 100) + facadeState.substratePrice + facadeState.lightingPrice + modeExtrasFee + universalAddons);
                }

                const sizeString = facadeState.isCustomDim
                    ? `Custom: ${facadeState.widthCm} × ${facadeState.heightCm} cm`
                    : `${facadeState.widthCm} × ${facadeState.heightCm} cm`;

                const finishParts = [`Éclairage ${facadeState.lighting.toUpperCase()}`];
                if (currentType === "lightbox") {
                    finishParts.push(facadeState.faces === "double" ? "Double Face" : "Simple Face");
                    finishParts.push(facadeState.shape);
                    finishParts.push(facadeState.profileDepth);
                    finishParts.push(facadeState.frameColor);
                    if (facadeState.lighting !== "non-lit") finishParts.push(facadeState.ledKelvin);
                } else {
                    finishParts.push(facadeState.lamination);
                    finishParts.push(facadeState.drilling);
                }

                customizerItemPayload = {
                    id: product.id,
                    name: `${product.name} (${facadeState.widthCm} × ${facadeState.heightCm} cm)`,
                    price: unitPrice,
                    quantity: Math.max(1, parseInt(productQuantity?.value, 10) || 1),
                    size: sizeString,
                    dimensions: `${facadeState.widthCm} × ${facadeState.heightCm} cm`,
                    material: facadeState.substrate.toUpperCase(),
                    finish: finishParts.join(" · "),
                    customText: facadeState.signText,
                    font: facadeState.font,
                    options: {
                        type: currentType,
                        widthCm: facadeState.widthCm,
                        heightCm: facadeState.heightCm,
                        dimensions: `${facadeState.widthCm} × ${facadeState.heightCm} cm`,
                        isCustomSize: facadeState.isCustomDim,
                        substrate: facadeState.substrate,
                        lighting: facadeState.lighting,
                        ...(currentType === "lightbox" ? {
                            faces: facadeState.faces === "double" ? "Double-Sided (Double Face)" : "Single-Sided (Simple Face)",
                            shape: facadeState.shape,
                            profileDepth: facadeState.profileDepth,
                            frameColor: facadeState.frameColor,
                            ledKelvin: facadeState.lighting === "non-lit" ? "Non-Illuminated" : facadeState.ledKelvin
                        } : {
                            lamination: facadeState.lamination,
                            drilling: facadeState.drilling
                        })
                    },
                    image: product.image
                };
            }

            customizerCalculatedUnitPrice = unitPrice;
            const qty = Math.max(1, parseInt(productQuantity?.value, 10) || 1);
            customizerCalculatedTotal = unitPrice * qty;

            if (productPriceDisplay) {
                productPriceDisplay.textContent = formatPrice(customizerCalculatedTotal);
                triggerPricePulse();
            }
        }

        // Facade type buttons (lightbox, flat, awning, ceiling)
        document.querySelectorAll(".facade-type-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".facade-type-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                facadeState.type = this.getAttribute("data-type") || "lightbox";
                facadeState.typePrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderFacade();
            });
        });

        // Facade Substrate dropdown
        const facadeSubstrateSelect = document.getElementById("facadeSubstrateSelect");
        if (facadeSubstrateSelect) {
            facadeSubstrateSelect.addEventListener("change", function () {
                facadeState.substrate = this.value;
                const subMap = {
                    "alu-black": 0, "alu-white": 0, "alu-anthracite": 25,
                    "plexi-opal": 45, "awning-bordeaux": 0, "awning-anthracite": 0, "awning-striped": 30
                };
                facadeState.substratePrice = subMap[this.value] || 0;
                if (this.value === "awning-bordeaux") facadeState.awningFabricColor = "#800020";
                else if (this.value === "awning-anthracite") facadeState.awningFabricColor = "#2b2f33";
                else if (this.value === "awning-striped") facadeState.awningFabricColor = "repeating-linear-gradient(90deg, #2b2f33, #2b2f33 20px, #ffffff 20px, #ffffff 40px)";
                renderFacade();
            });
        }

        // Facade dimension buttons
        document.querySelectorAll(".facade-dim-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".facade-dim-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                const dimMode = this.getAttribute("data-dim");
                facadeState.isCustomDim = (dimMode === "custom");

                const customInputs = document.getElementById("facadeCustomDimInputs");
                if (customInputs) {
                    customInputs.style.display = facadeState.isCustomDim ? "block" : "none";
                    const ceilingRow = document.getElementById("facadeCeilingAreaRow");
                    if (ceilingRow) ceilingRow.style.display = (facadeState.type === "ceiling") ? "block" : "none";
                }

                if (facadeState.isCustomDim) {
                    const wInput = document.getElementById("facadeCustomWidth");
                    const hInput = document.getElementById("facadeCustomHeight");
                    facadeState.widthCm = parseFloat(wInput ? wInput.value : 250) || 250;
                    facadeState.heightCm = parseFloat(hInput ? hInput.value : 70) || 70;
                } else {
                    facadeState.widthCm = parseFloat(this.getAttribute("data-w")) || 200;
                    facadeState.heightCm = parseFloat(this.getAttribute("data-h")) || 50;
                }
                renderFacade();
            });
        });

        const facadeCustomWidthInput = document.getElementById("facadeCustomWidth");
        const facadeCustomHeightInput = document.getElementById("facadeCustomHeight");
        const facadeCeilingAreaInput = document.getElementById("facadeCeilingAreaInput");
        if (facadeCustomWidthInput) {
            facadeCustomWidthInput.addEventListener("input", function () {
                facadeState.widthCm = Math.max(30, parseFloat(this.value) || 250);
                if (facadeState.isCustomDim) renderFacade();
            });
        }
        if (facadeCustomHeightInput) {
            facadeCustomHeightInput.addEventListener("input", function () {
                facadeState.heightCm = Math.max(15, parseFloat(this.value) || 70);
                if (facadeState.isCustomDim) renderFacade();
            });
        }
        if (facadeCeilingAreaInput) {
            facadeCeilingAreaInput.addEventListener("input", function () {
                facadeState.ceilingArea = Math.max(1, parseFloat(this.value) || 25);
                if (facadeState.type === "ceiling") renderFacade();
            });
        }

        // Facade text input
        const facadeTextInput = document.getElementById("facadeTextInput");
        if (facadeTextInput) {
            facadeTextInput.addEventListener("input", function () {
                facadeState.signText = this.value;
                renderFacade();
            });
        }

        // Facade font style select
        const facadeFontSelect = document.getElementById("facadeFontSelect");
        if (facadeFontSelect) {
            facadeFontSelect.addEventListener("change", function () {
                facadeState.font = this.value;
                renderFacade();
            });
        }

        // Facade lighting dropdown
        const facadeLightingSelect = document.getElementById("facadeLightingSelect");
        if (facadeLightingSelect) {
            facadeLightingSelect.addEventListener("change", function () {
                facadeState.lighting = this.value;
                const lightMap = {
                    "led-backlit": 0, "led-edge": 45, "spotlights": 65, "non-lit": 0,
                    "awning-manual": 0, "awning-somfy": 140
                };
                facadeState.lightingPrice = lightMap[this.value] || 0;
                renderFacade();
            });
        }

        // Lightbox & Blade Sign Extras
        document.querySelectorAll(".facade-faces-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".facade-faces-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                facadeState.faces = this.getAttribute("data-faces") || "single";
                facadeState.facesPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderFacade();
            });
        });

        document.querySelectorAll(".facade-shape-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".facade-shape-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                facadeState.shape = this.getAttribute("data-shape") || "rectangle";
                facadeState.shapePrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderFacade();
            });
        });

        const facadeDepthSelect = document.getElementById("facadeDepthSelect");
        if (facadeDepthSelect) {
            facadeDepthSelect.addEventListener("change", function () {
                facadeState.profileDepth = this.value;
                const opt = this.options[this.selectedIndex];
                facadeState.depthPrice = parseFloat(opt ? opt.getAttribute("data-price") : 0) || 0;
                renderFacade();
            });
        }

        const facadeFrameColorSelect = document.getElementById("facadeFrameColorSelect");
        if (facadeFrameColorSelect) {
            facadeFrameColorSelect.addEventListener("change", function () {
                facadeState.frameColor = this.value;
                renderFacade();
            });
        }

        const facadeKelvinSelect = document.getElementById("facadeKelvinSelect");
        if (facadeKelvinSelect) {
            facadeKelvinSelect.addEventListener("change", function () {
                facadeState.ledKelvin = this.value;
                renderFacade();
            });
        }

        // Flat Panel Extras
        const facadeLaminationSelect = document.getElementById("facadeLaminationSelect");
        if (facadeLaminationSelect) {
            facadeLaminationSelect.addEventListener("change", function () {
                facadeState.lamination = this.value;
                const opt = this.options[this.selectedIndex];
                facadeState.laminationPrice = parseFloat(opt ? opt.getAttribute("data-price") : 0) || 0;
                renderFacade();
            });
        }

        const facadeDrillingSelect = document.getElementById("facadeDrillingSelect");
        if (facadeDrillingSelect) {
            facadeDrillingSelect.addEventListener("change", function () {
                facadeState.drilling = this.value;
                const opt = this.options[this.selectedIndex];
                facadeState.drillingPrice = parseFloat(opt ? opt.getAttribute("data-price") : 0) || 0;
                renderFacade();
            });
        }

        // Retractable Awning Extras
        document.querySelectorAll(".awning-coffre-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".awning-coffre-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                facadeState.awningCoffre = this.getAttribute("data-coffre") || "Monobloc";
                facadeState.coffrePrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderFacade();
            });
        });

        const awningProjectionSelect = document.getElementById("awningProjectionSelect");
        if (awningProjectionSelect) {
            awningProjectionSelect.addEventListener("change", function () {
                facadeState.awningProjection = this.value;
                const opt = this.options[this.selectedIndex];
                facadeState.projectionPrice = parseFloat(opt ? opt.getAttribute("data-price") : 0) || 0;
                renderFacade();
            });
        }

        const awningValanceCheck = document.getElementById("awningValanceCheck");
        if (awningValanceCheck) {
            awningValanceCheck.addEventListener("change", function () {
                facadeState.awningValance = this.checked;
                renderFacade();
            });
        }

        const awningLedArmsCheck = document.getElementById("awningLedArmsCheck");
        if (awningLedArmsCheck) {
            awningLedArmsCheck.addEventListener("change", function () {
                facadeState.awningLedArms = this.checked;
                renderFacade();
            });
        }

        const awningSensorCheck = document.getElementById("awningSensorCheck");
        if (awningSensorCheck) {
            awningSensorCheck.addEventListener("change", function () {
                facadeState.awningSensor = this.checked;
                renderFacade();
            });
        }

        // Suspended Ceiling Extras
        const ceilingSystemSelect = document.getElementById("ceilingSystemSelect");
        if (ceilingSystemSelect) {
            ceilingSystemSelect.addEventListener("change", function () {
                facadeState.ceilingSystem = this.value;
                const opt = this.options[this.selectedIndex];
                facadeState.ceilingM2Extra = parseFloat(opt ? opt.getAttribute("data-m2-extra") : 0) || 0;
                renderFacade();
            });
        }

        const ceilingEdgeCheck = document.getElementById("ceilingEdgeCheck");
        if (ceilingEdgeCheck) {
            ceilingEdgeCheck.addEventListener("change", function () {
                facadeState.ceilingPerimeterLed = this.checked;
                renderFacade();
            });
        }

        renderFacade();
        return renderFacade;
    }

    /* ---------------------------------------------------------
       ENGINE 4: COMMERCIAL FLEET VEHICLE GRAPHICS
       (`vehicle-wrapping`, `vehicle-lettering-graphics`)
    --------------------------------------------------------- */
    const vehicleState = {
        type: "medium-van",
        typePrice: 249,
        makeModel: "Renault Trafic L2H1",
        year: 2024,
        hasCustomDim: false,
        customWidthCm: 180,
        customHeightCm: 75,
        coverage: "lettering",
        coveragePrice: 0,
        windowOpt: "none",
        windowPrice: 0,
        vinylGrade: "Polymeric Pro (5-7 yrs)",
        vinylPrice: 0,
        lamination: "Gloss UV Carwash Laminate",
        laminationPrice: 0,
        squeegeeKit: false,
        designMode: "upload", // "upload" | "text"
        fileName: "",
        fileSize: "",
        fileDataUrl: "",
        designNotes: "",
        brandingText: "MY BRAND FLEET",
        font: "'Libre Franklin', sans-serif",
        phone: "06 98 71 00 50",
        siret: "SIRET 848972827"
    };

    function initEngine4Vehicle(product) {
        const vehicleDoorText = document.getElementById("vehicleDoorText");
        const vehicleSiretText = document.getElementById("vehicleSiretText");
        const vehicleUploadedGraphic = document.getElementById("vehicleUploadedGraphic");
        const vehicleCoverageZone = document.getElementById("vehicleCoverageZone");
        const vehicleCoverageBadge = document.getElementById("vehicleCoverageBadge");
        const vehicleBrandingText = document.getElementById("vehicleBrandingText");
        const vehiclePhone = document.getElementById("vehiclePhone");
        const vehicleSiret = document.getElementById("vehicleSiret");

        // Upload and mode elements
        const vehicleModeUploadBtn = document.getElementById("vehicleModeUploadBtn");
        const vehicleModeTextBtn = document.getElementById("vehicleModeTextBtn");
        const vehicleUploadContainer = document.getElementById("vehicleUploadContainer");
        const vehicleTextContainer = document.getElementById("vehicleTextContainer");
        const vehicleDropzone = document.getElementById("vehicleDropzone");
        const vehicleDesignFile = document.getElementById("vehicleDesignFile");
        const vehicleFileInfoCard = document.getElementById("vehicleFileInfoCard");
        const vehicleFileName = document.getElementById("vehicleFileName");
        const vehicleFileSize = document.getElementById("vehicleFileSize");
        const vehicleFileIcon = document.getElementById("vehicleFileIcon");
        const vehicleFileRemoveBtn = document.getElementById("vehicleFileRemoveBtn");
        const vehicleDesignNotes = document.getElementById("vehicleDesignNotes");
        const vehicleCustomDimCheck = document.getElementById("vehicleCustomDimCheck");
        const vehicleCustomDimInputs = document.getElementById("vehicleCustomDimInputs");
        const vehicleCustomWidth = document.getElementById("vehicleCustomWidth");
        const vehicleCustomHeight = document.getElementById("vehicleCustomHeight");

        function renderVehicle() {
            // Visualizer rendering: Uploaded graphic vs Studio text
            if (vehicleState.designMode === "upload" && vehicleState.fileDataUrl) {
                if (vehicleUploadedGraphic) {
                    vehicleUploadedGraphic.setAttribute("href", vehicleState.fileDataUrl);
                    vehicleUploadedGraphic.setAttributeNS("http://www.w3.org/1999/xlink", "href", vehicleState.fileDataUrl);
                    vehicleUploadedGraphic.style.display = "block";
                }
                if (vehicleDoorText) vehicleDoorText.style.display = "none";
                if (vehicleSiretText) vehicleSiretText.style.display = "none";
            } else if (vehicleState.designMode === "upload" && vehicleState.fileName) {
                // Vector file (.ai, .eps, .pdf) without inline raster preview
                if (vehicleUploadedGraphic) vehicleUploadedGraphic.style.display = "none";
                if (vehicleDoorText) {
                    vehicleDoorText.textContent = vehicleState.fileName;
                    vehicleDoorText.style.display = "block";
                    vehicleDoorText.style.fontFamily = "'JetBrains Mono', monospace";
                }
                if (vehicleSiretText) {
                    vehicleSiretText.textContent = "BAT Vector Artwork Loaded";
                    vehicleSiretText.style.display = "block";
                }
            } else {
                if (vehicleUploadedGraphic) vehicleUploadedGraphic.style.display = "none";
                if (vehicleDoorText) {
                    vehicleDoorText.textContent = vehicleState.brandingText;
                    vehicleDoorText.style.display = "block";
                    if (vehicleState.font) {
                        vehicleDoorText.setAttribute("font-family", vehicleState.font);
                        vehicleDoorText.style.fontFamily = vehicleState.font;
                    }
                }
                if (vehicleSiretText) {
                    vehicleSiretText.textContent = `${vehicleState.phone} · ${vehicleState.siret}`;
                    vehicleSiretText.style.display = "block";
                }
            }

            if (vehicleCoverageZone) {
                if (vehicleState.coverage === "lettering") {
                    vehicleCoverageZone.setAttribute("fill", "transparent");
                    vehicleCoverageZone.setAttribute("stroke-dasharray", "4 4");
                    vehicleCoverageZone.setAttribute("stroke", "#ff0f39");
                } else if (vehicleState.coverage === "half") {
                    vehicleCoverageZone.setAttribute("fill", "rgba(255, 15, 57, 0.45)");
                    vehicleCoverageZone.removeAttribute("stroke-dasharray");
                    vehicleCoverageZone.setAttribute("stroke", "#ff0f39");
                } else if (vehicleState.coverage === "full") {
                    vehicleCoverageZone.setAttribute("fill", "rgba(255, 15, 57, 0.75)");
                    vehicleCoverageZone.removeAttribute("stroke-dasharray");
                    vehicleCoverageZone.setAttribute("stroke", "#ffffff");
                }
            }

            if (vehicleCoverageBadge) {
                let covLabel = "Lettrage 2 Portes + Arrière";
                if (vehicleState.coverage === "half") covLabel = "Semi-Covering 50% Carrosserie Arrière";
                if (vehicleState.coverage === "full") covLabel = "Total Covering 100% Intégral";
                const fileInfo = vehicleState.fileName ? ` · Fichier: ${vehicleState.fileName}` : "";
                vehicleCoverageBadge.textContent = `${vehicleState.makeModel} · ${covLabel}${fileInfo}`;
            }

            if (vehicleState.hasCustomDim) {
                updateHudPill(vehicleState.customWidthCm, vehicleState.customHeightCm, 1, `Marquage ${vehicleState.makeModel}`);
            } else {
                updateHudPill(508, 197, 1, `${vehicleState.makeModel}`);
            }

            // 2026 Commercial Schedule: 350 € lettrage / 750 € 50% semi-covering / 1350 € 100% total covering
            let coverageBase = 350;
            if (vehicleState.coverage === "half") coverageBase = 750;
            else if (vehicleState.coverage === "full") coverageBase = 1350;

            let vanSizeExtra = 0;
            if (vehicleState.type === "medium-van") vanSizeExtra = 100;
            else if (vehicleState.type === "large-van") vanSizeExtra = 200;

            const universalAddons = getUniversalServicesFee(500, 200);
            const squeegeeFee = vehicleState.squeegeeKit ? 15 : 0;
            const unitPrice = Math.max(50, Math.round(coverageBase + vanSizeExtra + vehicleState.windowPrice + (vehicleState.vinylPrice || 0) + (vehicleState.laminationPrice || 0) + squeegeeFee + universalAddons));
            customizerCalculatedUnitPrice = unitPrice;
            const qty = Math.max(1, parseInt(productQuantity?.value, 10) || 1);
            customizerCalculatedTotal = unitPrice * qty;

            if (productPriceDisplay) {
                productPriceDisplay.textContent = formatPrice(customizerCalculatedTotal);
                triggerPricePulse();
            }

            let summaryText = "";
            if (vehicleState.designMode === "upload" && vehicleState.fileName) {
                summaryText = `Maquette Client: ${vehicleState.fileName}${vehicleState.designNotes ? ` (${vehicleState.designNotes})` : ""}`;
            } else {
                summaryText = `${vehicleState.brandingText} (${vehicleState.phone})${vehicleState.designNotes ? ` · Note: ${vehicleState.designNotes}` : ""}`;
            }

            const dimsVal = vehicleState.hasCustomDim
                ? `${vehicleState.customWidthCm} × ${vehicleState.customHeightCm} cm`
                : "Gabarit Vectoriel Constructeur";
            const sizeVal = vehicleState.hasCustomDim
                ? `${vehicleState.makeModel} · Custom (${dimsVal})`
                : `${vehicleState.makeModel} (${vehicleState.coverage.toUpperCase()})`;

            customizerItemPayload = {
                id: product.id,
                name: `${product.name} — ${vehicleState.makeModel} (${vehicleState.coverage.toUpperCase()})`,
                price: unitPrice,
                quantity: qty,
                size: sizeVal,
                dimensions: dimsVal,
                material: vehicleState.vinylGrade,
                finish: `${vehicleState.lamination} · Vitre: ${vehicleState.windowOpt.toUpperCase()}${vehicleState.squeegeeKit ? " · Kit Raclette Feutrine Inclus" : ""}`,
                customText: summaryText,
                font: vehicleState.designMode === "text" ? vehicleState.font : "Custom Artwork File",
                fileName: vehicleState.fileName || "",
                designNotes: vehicleState.designNotes || "",
                options: {
                    vehicleType: vehicleState.type,
                    makeModel: vehicleState.makeModel,
                    year: vehicleState.year,
                    coverage: vehicleState.coverage,
                    window: vehicleState.windowOpt,
                    vinylGrade: vehicleState.vinylGrade,
                    lamination: vehicleState.lamination,
                    squeegeeKit: vehicleState.squeegeeKit,
                    designMode: vehicleState.designMode,
                    fileName: vehicleState.fileName,
                    designNotes: vehicleState.designNotes,
                    isCustomSize: vehicleState.hasCustomDim,
                    widthCm: vehicleState.hasCustomDim ? vehicleState.customWidthCm : null,
                    heightCm: vehicleState.hasCustomDim ? vehicleState.customHeightCm : null,
                    dimensions: dimsVal
                },
                image: product.image
            };
        }

        if (vehicleCustomDimCheck) {
            vehicleCustomDimCheck.addEventListener("change", function () {
                vehicleState.hasCustomDim = this.checked;
                if (vehicleCustomDimInputs) {
                    vehicleCustomDimInputs.style.display = this.checked ? "grid" : "none";
                }
                renderVehicle();
            });
        }
        if (vehicleCustomWidth) {
            vehicleCustomWidth.addEventListener("input", function () {
                vehicleState.customWidthCm = Math.max(10, parseFloat(this.value) || 180);
                if (vehicleState.hasCustomDim) renderVehicle();
            });
        }
        if (vehicleCustomHeight) {
            vehicleCustomHeight.addEventListener("input", function () {
                vehicleState.customHeightCm = Math.max(10, parseFloat(this.value) || 75);
                if (vehicleState.hasCustomDim) renderVehicle();
            });
        }

        // Mode Toggling: Upload vs Text
        if (vehicleModeUploadBtn && vehicleModeTextBtn) {
            vehicleModeUploadBtn.addEventListener("click", function () {
                vehicleModeUploadBtn.classList.add("active");
                vehicleModeTextBtn.classList.remove("active");
                vehicleState.designMode = "upload";
                if (vehicleUploadContainer) vehicleUploadContainer.style.display = "block";
                if (vehicleTextContainer) vehicleTextContainer.style.display = "none";
                renderVehicle();
            });

            vehicleModeTextBtn.addEventListener("click", function () {
                vehicleModeTextBtn.classList.add("active");
                vehicleModeUploadBtn.classList.remove("active");
                vehicleState.designMode = "text";
                if (vehicleUploadContainer) vehicleUploadContainer.style.display = "none";
                if (vehicleTextContainer) vehicleTextContainer.style.display = "block";
                renderVehicle();
            });
        }

        // Dropzone & File Upload Handling
        if (vehicleDropzone && vehicleDesignFile) {
            vehicleDropzone.addEventListener("click", () => vehicleDesignFile.click());

            vehicleDropzone.addEventListener("dragover", (e) => {
                e.preventDefault();
                vehicleDropzone.style.borderColor = "#ff0f39";
                vehicleDropzone.style.background = "rgba(255, 15, 57, 0.08)";
            });

            vehicleDropzone.addEventListener("dragleave", () => {
                vehicleDropzone.style.borderColor = "#2563eb";
                vehicleDropzone.style.background = "rgba(37, 99, 235, 0.04)";
            });

            vehicleDropzone.addEventListener("drop", (e) => {
                e.preventDefault();
                vehicleDropzone.style.borderColor = "#2563eb";
                vehicleDropzone.style.background = "rgba(37, 99, 235, 0.04)";
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
                    processVehicleFile(e.dataTransfer.files[0]);
                }
            });

            vehicleDesignFile.addEventListener("change", function () {
                if (this.files && this.files[0]) {
                    processVehicleFile(this.files[0]);
                }
            });
        }

        function processVehicleFile(file) {
            if (!file) return;
            vehicleState.fileName = file.name;
            const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
            vehicleState.fileSize = `${sizeMb} MB`;

            if (vehicleFileName) vehicleFileName.textContent = file.name;
            if (vehicleFileSize) vehicleFileSize.textContent = `${vehicleState.fileSize} · Ready for atelier production`;
            if (vehicleFileIcon) {
                const ext = file.name.split(".").pop().toLowerCase();
                if (["ai", "eps", "svg"].includes(ext)) vehicleFileIcon.innerHTML = '<i class="fa-solid fa-ruler-combined"></i>';
                else if (["pdf", "psd"].includes(ext)) vehicleFileIcon.innerHTML = '<i class="fa-regular fa-file-lines"></i>';
                else vehicleFileIcon.innerHTML = '<i class="fa-regular fa-image"></i>';
            }
            if (vehicleFileInfoCard) vehicleFileInfoCard.style.display = "flex";

            // If image or SVG, generate visual preview
            if (file.type.startsWith("image/") || /\.svg$/i.test(file.name)) {
                const reader = new FileReader();
                reader.onload = function (e) {
                    vehicleState.fileDataUrl = e.target.result;
                    renderVehicle();
                };
                reader.readAsDataURL(file);
            } else {
                vehicleState.fileDataUrl = "";
                renderVehicle();
            }
        }

        if (vehicleFileRemoveBtn) {
            vehicleFileRemoveBtn.addEventListener("click", function () {
                vehicleState.fileName = "";
                vehicleState.fileSize = "";
                vehicleState.fileDataUrl = "";
                if (vehicleDesignFile) vehicleDesignFile.value = "";
                if (vehicleFileInfoCard) vehicleFileInfoCard.style.display = "none";
                renderVehicle();
            });
        }

        if (vehicleDesignNotes) {
            vehicleDesignNotes.addEventListener("input", function () {
                vehicleState.designNotes = this.value;
                renderVehicle();
            });
        }

        const vehicleMakeModelInput = document.getElementById("vehicleMakeModel");
        if (vehicleMakeModelInput) {
            vehicleMakeModelInput.addEventListener("input", function () {
                vehicleState.makeModel = this.value || "Renault Trafic L2H1";
                renderVehicle();
            });
        }
        const vehicleYearInput = document.getElementById("vehicleYear");
        if (vehicleYearInput) {
            vehicleYearInput.addEventListener("input", function () {
                vehicleState.year = parseInt(this.value, 10) || 2024;
                renderVehicle();
            });
        }
        if (vehicleBrandingText) {
            vehicleBrandingText.addEventListener("input", function () {
                vehicleState.brandingText = this.value || "MY BRAND FLEET";
                renderVehicle();
            });
        }
        const vehicleFontSelect = document.getElementById("vehicleFontSelect");
        if (vehicleFontSelect) {
            vehicleFontSelect.addEventListener("change", function () {
                vehicleState.font = this.value;
                renderVehicle();
            });
        }
        if (vehiclePhone) {
            vehiclePhone.addEventListener("input", function () {
                vehicleState.phone = this.value;
                renderVehicle();
            });
        }
        if (vehicleSiret) {
            vehicleSiret.addEventListener("input", function () {
                vehicleState.siret = this.value;
                renderVehicle();
            });
        }

        document.querySelectorAll(".vehicle-type-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".vehicle-type-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                vehicleState.type = this.getAttribute("data-type") || "medium-van";
                vehicleState.typePrice = parseFloat(this.getAttribute("data-price")) || 249;
                renderVehicle();
            });
        });

        document.querySelectorAll(".vehicle-coverage-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".vehicle-coverage-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                vehicleState.coverage = this.getAttribute("data-cov") || "lettering";
                vehicleState.coveragePrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderVehicle();
            });
        });

        document.querySelectorAll(".vehicle-window-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".vehicle-window-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                vehicleState.windowOpt = this.getAttribute("data-win") || "none";
                vehicleState.windowPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderVehicle();
            });
        });

        document.querySelectorAll(".vehicle-vinyl-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".vehicle-vinyl-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                vehicleState.vinylGrade = this.getAttribute("data-vinyl") || "Polymeric Pro (5-7 yrs)";
                vehicleState.vinylPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderVehicle();
            });
        });

        document.querySelectorAll(".vehicle-lamination-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".vehicle-lamination-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                vehicleState.lamination = this.getAttribute("data-lam") || "Gloss UV Carwash Laminate";
                vehicleState.laminationPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderVehicle();
            });
        });

        const vehicleSqueegeeCheck = document.getElementById("vehicleSqueegeeCheck");
        if (vehicleSqueegeeCheck) {
            vehicleSqueegeeCheck.addEventListener("change", function () {
                vehicleState.squeegeeKit = this.checked;
                renderVehicle();
            });
        }

        renderVehicle();
        return renderVehicle;
    }

    /* ---------------------------------------------------------
       ENGINE 5: CUSTOM STICKERS & WALL MURALS
       (`adhesive-stickers`, `wall-stickers`)
    --------------------------------------------------------- */
    const stickerState = {
        widthCm: 15,
        heightCm: 15,
        text: "CUSTOM STICKER",
        font: "'Libre Franklin', sans-serif",
        cut: "die-cut",
        cutPrice: 0,
        shape: "die-cut",
        format: "Individual Cut (À l'unité)",
        formatPrice: 0,
        rollDirection: "0° Top Edge First",
        sheen: "gloss",
        sheenPrice: 0,
        substrate: "White Polymeric UV Vinyl",
        substratePrice: 0,
        prepress: false
    };

    function initEngine5Stickers(product) {
        const stickerArtworkCanvas = document.getElementById("stickerArtworkCanvas");
        const stickerGraphicText = document.getElementById("stickerGraphicText");
        const stickerCutBadge = document.getElementById("stickerCutBadge");
        const stickerWidthCm = document.getElementById("stickerWidthCm");
        const stickerHeightCm = document.getElementById("stickerHeightCm");
        const stickerText = document.getElementById("stickerText");
        const stickerPrepressCheck = document.getElementById("stickerPrepressCheck");
        const stickerRollDirectionRow = document.getElementById("stickerRollDirectionRow");
        const stickerRollSelect = document.getElementById("stickerRollSelect");
        const stickerSubstrateSelect = document.getElementById("stickerSubstrateSelect");

        const isWallSticker = product.id === "wall-stickers";
        if (isWallSticker && stickerSubstrateSelect) {
            stickerSubstrateSelect.value = "Removable Wall Vinyl";
            stickerState.substrate = "Removable Wall Vinyl";
            stickerState.substratePrice = 0;
            const wallOpt = Array.from(stickerSubstrateSelect.options).find(o => o.value === "Removable Wall Vinyl");
            if (wallOpt) wallOpt.textContent = "Removable Painted-Wall Fabric Vinyl (+€0 Included)";
        } else {
            stickerState.substrate = "White Polymeric UV Vinyl";
            stickerState.substratePrice = 0;
        }

        function renderStickers() {
            const rawText = (stickerText ? stickerText.value : "") || "CUSTOM STICKER";
            stickerState.text = rawText;
            if (stickerGraphicText) {
                stickerGraphicText.textContent = rawText;
                if (stickerState.font) stickerGraphicText.style.fontFamily = stickerState.font;
            }

            if (stickerArtworkCanvas) {
                stickerArtworkCanvas.className = "sticker-artwork-canvas";
                stickerArtworkCanvas.classList.add(`sticker-${stickerState.cut}`);
                stickerArtworkCanvas.classList.add(`sheen-${stickerState.sheen}`);

                if (stickerState.shape === "circle") {
                    stickerArtworkCanvas.style.borderRadius = "50%";
                    stickerArtworkCanvas.style.width = "82%";
                    stickerArtworkCanvas.style.height = "82%";
                } else if (stickerState.shape === "square") {
                    stickerArtworkCanvas.style.borderRadius = "6px";
                    stickerArtworkCanvas.style.width = "82%";
                    stickerArtworkCanvas.style.height = "82%";
                } else if (stickerState.shape === "rectangle") {
                    stickerArtworkCanvas.style.borderRadius = "6px";
                    stickerArtworkCanvas.style.width = "92%";
                    stickerArtworkCanvas.style.height = "62%";
                } else {
                    stickerArtworkCanvas.style.borderRadius = "";
                    stickerArtworkCanvas.style.width = "";
                    stickerArtworkCanvas.style.height = "";
                }

                if (stickerState.cut === "transfer") {
                    stickerArtworkCanvas.style.background = "";
                    stickerArtworkCanvas.style.backdropFilter = "";
                } else if (stickerState.substrate === "Clear Transparent + White Ink") {
                    stickerArtworkCanvas.style.background = "rgba(255, 255, 255, 0.58)";
                    stickerArtworkCanvas.style.backdropFilter = "blur(3px)";
                } else if (stickerState.substrate === "Metallic Gold/Silver Vinyl") {
                    stickerArtworkCanvas.style.background = "linear-gradient(135deg, #f3e29a 0%, #d4af37 50%, #f5e6a8 100%)";
                    stickerArtworkCanvas.style.backdropFilter = "";
                } else if (stickerState.substrate === "Micro-Perforated Window Film") {
                    stickerArtworkCanvas.style.background = "radial-gradient(rgba(0,0,0,0.22) 1px, transparent 1px) 0 0 / 6px 6px, #e2e8f0";
                    stickerArtworkCanvas.style.backdropFilter = "";
                } else {
                    stickerArtworkCanvas.style.background = "";
                    stickerArtworkCanvas.style.backdropFilter = "";
                }
            }

            if (stickerRollDirectionRow) {
                stickerRollDirectionRow.style.display = stickerState.format.startsWith("Industrial Rolls") ? "block" : "none";
            }

            if (stickerCutBadge) {
                let badgeText = "Découpe à la Forme (Die-Cut)";
                if (stickerState.cut === "kiss-cut") badgeText = "Mi-Chair en Planche (Kiss-Cut)";
                if (stickerState.cut === "transfer") badgeText = "Lettrage Vinyle Transfert Échenillé";
                stickerCutBadge.textContent = `${badgeText} · ${stickerState.shape.toUpperCase()}`;
            }

            updateHudPill(stickerState.widthCm, stickerState.heightCm, 1, "Sticker Pro");

            // Tiered volume discount logic:
            // 1–9: 100%, 10–49: -15%, 50–99: -30%, 100+: -45%
            const qty = Math.max(1, parseInt(productQuantity?.value, 10) || 1);
            let discountFactor = 1.0;
            const b1 = document.getElementById("bracket1");
            const b2 = document.getElementById("bracket2");
            const b3 = document.getElementById("bracket3");
            const b4 = document.getElementById("bracket4");

            [b1, b2, b3, b4].forEach(b => b?.classList.remove("active-bracket"));

            if (qty >= 100) {
                discountFactor = 0.55;
                if (b4) b4.classList.add("active-bracket");
            } else if (qty >= 50) {
                discountFactor = 0.70;
                if (b3) b3.classList.add("active-bracket");
            } else if (qty >= 10) {
                discountFactor = 0.85;
                if (b2) b2.classList.add("active-bracket");
            } else {
                if (b1) b1.classList.add("active-bracket");
            }

            const baseRate = Number(product.price) || 29;
            const areaCm2 = stickerState.widthCm * stickerState.heightCm;
            const surfaceRate = areaCm2 * 0.02;
            const prepressFee = stickerState.prepress ? 10 : 0;
            const universalAddons = getUniversalServicesFee(stickerState.widthCm, stickerState.heightCm);
            const isRolls = stickerState.format.startsWith("Industrial Rolls");
            const calculatedUnit = Math.max(
                8,
                Math.round(
                    (baseRate + surfaceRate + stickerState.cutPrice + stickerState.sheenPrice + (stickerState.formatPrice || 0) + (stickerState.substratePrice || 0) + prepressFee) * discountFactor + universalAddons
                )
            );

            customizerCalculatedUnitPrice = calculatedUnit;
            customizerCalculatedTotal = calculatedUnit * qty;

            if (productPriceDisplay) {
                productPriceDisplay.textContent = formatPrice(customizerCalculatedTotal);
                triggerPricePulse();
            }

            customizerItemPayload = {
                id: product.id,
                name: `${product.name} (${stickerState.widthCm} × ${stickerState.heightCm} cm)`,
                price: calculatedUnit,
                quantity: qty,
                size: `Custom: ${stickerState.widthCm} × ${stickerState.heightCm} cm`,
                dimensions: `${stickerState.widthCm} × ${stickerState.heightCm} cm`,
                material: `${stickerState.substrate} (${stickerState.sheen.toUpperCase()})`,
                finish: `Découpe ${stickerState.cut.toUpperCase()} · Forme ${stickerState.shape.toUpperCase()} · ${stickerState.format}${isRolls ? ` (${stickerState.rollDirection})` : ""}`,
                customText: rawText,
                font: stickerState.font,
                options: {
                    widthCm: stickerState.widthCm,
                    heightCm: stickerState.heightCm,
                    dimensions: `${stickerState.widthCm} × ${stickerState.heightCm} cm`,
                    isCustomSize: true,
                    cut: stickerState.cut,
                    stickerShape: stickerState.shape,
                    stickerFormat: stickerState.format,
                    rollDirection: isRolls ? stickerState.rollDirection : "",
                    sheen: stickerState.sheen,
                    stickerSubstrate: stickerState.substrate,
                    prepress: stickerState.prepress
                },
                image: product.image
            };
        }

        document.querySelectorAll(".sticker-preset-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".sticker-preset-btn").forEach(b => {
                    b.classList.remove("active");
                    b.style.borderColor = "#475569";
                    b.style.background = "rgba(255,255,255,0.06)";
                    b.style.fontWeight = "normal";
                });
                this.classList.add("active");
                this.style.borderColor = "#ff0f39";
                this.style.background = "rgba(255,15,57,0.15)";
                this.style.fontWeight = "700";

                const w = parseFloat(this.getAttribute("data-w")) || 15;
                const h = parseFloat(this.getAttribute("data-h")) || 15;
                stickerState.widthCm = w;
                stickerState.heightCm = h;
                if (stickerWidthCm) stickerWidthCm.value = w;
                if (stickerHeightCm) stickerHeightCm.value = h;
                renderStickers();
            });
        });

        if (stickerWidthCm) {
            stickerWidthCm.addEventListener("input", function () {
                stickerState.widthCm = parseFloat(this.value) || 15;
                document.querySelectorAll(".sticker-preset-btn").forEach(b => {
                    b.classList.remove("active");
                    b.style.borderColor = "#475569";
                    b.style.background = "rgba(255,255,255,0.06)";
                    b.style.fontWeight = "normal";
                });
                renderStickers();
            });
        }
        if (stickerHeightCm) {
            stickerHeightCm.addEventListener("input", function () {
                stickerState.heightCm = parseFloat(this.value) || 15;
                document.querySelectorAll(".sticker-preset-btn").forEach(b => {
                    b.classList.remove("active");
                    b.style.borderColor = "#475569";
                    b.style.background = "rgba(255,255,255,0.06)";
                    b.style.fontWeight = "normal";
                });
                renderStickers();
            });
        }
        if (stickerText) {
            stickerText.addEventListener("input", function () {
                renderStickers();
            });
        }
        const stickerFontSelect = document.getElementById("stickerFontSelect");
        if (stickerFontSelect) {
            stickerFontSelect.addEventListener("change", function () {
                stickerState.font = this.value;
                renderStickers();
            });
        }

        document.querySelectorAll(".sticker-cut-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".sticker-cut-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                stickerState.cut = this.getAttribute("data-cut") || "die-cut";
                stickerState.cutPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderStickers();
            });
        });

        document.querySelectorAll(".sticker-shape-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".sticker-shape-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                stickerState.shape = this.getAttribute("data-shape") || "die-cut";
                renderStickers();
            });
        });

        document.querySelectorAll(".sticker-format-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".sticker-format-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                stickerState.format = this.getAttribute("data-format") || "Individual Cut (À l'unité)";
                stickerState.formatPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderStickers();
            });
        });

        if (stickerRollSelect) {
            stickerRollSelect.addEventListener("change", function () {
                stickerState.rollDirection = this.value;
                renderStickers();
            });
        }

        document.querySelectorAll(".sticker-sheen-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                document.querySelectorAll(".sticker-sheen-btn").forEach(b => b.classList.remove("active"));
                this.classList.add("active");
                stickerState.sheen = this.getAttribute("data-sheen") || "gloss";
                stickerState.sheenPrice = parseFloat(this.getAttribute("data-price")) || 0;
                renderStickers();
            });
        });

        if (stickerSubstrateSelect) {
            stickerSubstrateSelect.addEventListener("change", function () {
                stickerState.substrate = this.value;
                const opt = this.options[this.selectedIndex];
                const rawPrice = parseFloat(opt ? opt.getAttribute("data-price") : 0) || 0;
                stickerState.substratePrice = (isWallSticker && this.value === "Removable Wall Vinyl") ? 0 : rawPrice;
                renderStickers();
            });
        }

        if (stickerPrepressCheck) {
            stickerPrepressCheck.addEventListener("change", function () {
                stickerState.prepress = this.checked;
                renderStickers();
            });
        }

        renderStickers();
        return renderStickers;
    }

    /* ---------------------------------------------------------
       MAIN ROUTER & PRODUCT PAGE INITIALIZER
    --------------------------------------------------------- */
    let activeEngineRenderFn = null;

    function updateProductPage() {
        if (!window.location.pathname.includes("product.html") && !document.querySelector(".product-customizer-grid, #productTitle")) {
            return;
        }

        const product = getCurrentProduct();
        if (!product) return;

        selectedProduct = product;

        try {
            document.title = `${product.name} — MY STICKERZ ENSEIGNE`;
        } catch (e) {}

        // Populate Header Info
        const titleEl = document.getElementById("productTitle");
        const categoryBadge = document.getElementById("productCategoryText");
        const descEl = document.getElementById("productDescription");
        const breadcrumbEl = document.getElementById("breadcrumbProduct");

        if (titleEl) titleEl.textContent = product.name;
        if (categoryBadge) categoryBadge.textContent = (product.category || "ENSEIGNE").toUpperCase();
        if (descEl) descEl.textContent = product.description || "Solution visuelle haut de gamme sur-mesure.";
        if (breadcrumbEl) breadcrumbEl.textContent = product.name;

        // Route to Engine
        const engine = ENGINE_MAP[product.id] || "relief";
        activeCustomizerEngine = engine;

        // Hide all stage visualizers
        ["stageNeon", "stageRelief3D", "stageFacade", "stageVehicle", "stageStickers"].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = "none";
        });

        // Hide all option panels
        ["panelEngineNeon", "panelEngineRelief", "panelEngineFacade", "panelEngineVehicle", "panelEngineStickers"].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = "none";
        });

        // Mount active stage and panel
        if (engine === "neon") {
            const stage = document.getElementById("stageNeon");
            const panel = document.getElementById("panelEngineNeon");
            if (stage) stage.style.display = "flex";
            if (panel) panel.style.display = "block";
            activeEngineRenderFn = initEngine1Neon();

        } else if (engine === "relief") {
            const stage = document.getElementById("stageRelief3D");
            const panel = document.getElementById("panelEngineRelief");
            if (stage) stage.style.display = "block";
            if (panel) panel.style.display = "block";
            activeEngineRenderFn = initEngine2Relief(product);

        } else if (engine === "facade") {
            const stage = document.getElementById("stageFacade");
            const panel = document.getElementById("panelEngineFacade");
            if (stage) stage.style.display = "flex";
            if (panel) panel.style.display = "block";
            activeEngineRenderFn = initEngine3Facade(product);

        } else if (engine === "vehicle") {
            const stage = document.getElementById("stageVehicle");
            const panel = document.getElementById("panelEngineVehicle");
            if (stage) stage.style.display = "flex";
            if (panel) panel.style.display = "block";
            activeEngineRenderFn = initEngine4Vehicle(product);

        } else if (engine === "stickers") {
            const stage = document.getElementById("stageStickers");
            const panel = document.getElementById("panelEngineStickers");
            if (stage) stage.style.display = "flex";
            if (panel) panel.style.display = "block";
            activeEngineRenderFn = initEngine5Stickers(product);
        }

        // Configure Universal Services visibility based on engine/product
        const frameRow = document.getElementById("serviceFrameRow");
        const diffuserRow = document.getElementById("serviceDiffuserRow");
        if (frameRow) {
            frameRow.style.display = (engine === "facade" || engine === "relief" || product.id === "caisson-lumineux") ? "flex" : "none";
        }
        if (diffuserRow) {
            diffuserRow.style.display = (engine === "facade" || product.id === "caisson-lumineux" || product.id === "lettres-3d-lumineuses") ? "flex" : "none";
        }

        // Initialize Feature 1: Customer Reviews & Ratings (UGC)
        try { initProductReviews(product); } catch (e) { console.warn("initProductReviews:", e); }

        // Initialize Feature 7A: PDP Live Urgency & Demand Indicator
        try { initProductUrgencyViewer(); } catch (e) { console.warn("initProductUrgencyViewer:", e); }
    }

    // Universal Service Options change listeners
    const serviceInstallSelect = document.getElementById("serviceInstallationSelect");
    if (serviceInstallSelect) {
        serviceInstallSelect.addEventListener("change", function () {
            if (typeof activeEngineRenderFn === "function") activeEngineRenderFn();
        });
    }

    ["serviceElectricalCheck", "serviceSurveyCheck", "serviceFrameCheck", "serviceDiffuserCheck"].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener("change", function () {
                if (typeof activeEngineRenderFn === "function") activeEngineRenderFn();
            });
        }
    });

    // Wall background selector
    document.querySelectorAll(".wall-pill-btn").forEach(btn => {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".wall-pill-btn").forEach(b => b.classList.remove("active"));
            this.classList.add("active");
            const wallClass = this.getAttribute("data-wall") || "wall-anthracite";
            if (workshopStageBox) {
                workshopStageBox.classList.remove("wall-clean-white", "wall-anthracite", "wall-brick", "wall-wood");
                workshopStageBox.classList.add(wallClass);
            }
        });
    });

    // Day / Night Lighting toggle
    if (stageDayNightToggle) {
        stageDayNightToggle.addEventListener("click", function () {
            isNightMode = !isNightMode;
            if (workshopStageBox) {
                workshopStageBox.classList.toggle("mode-night", isNightMode);
            }
            this.classList.toggle("lights-active", isNightMode);

            const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
            if (dayNightIcon) dayNightIcon.innerHTML = isNightMode ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
            if (dayNightLabel) dayNightLabel.textContent = isNightMode ? (isFr ? "Éclairage ON" : "Lights ON") : (isFr ? "Éclairage OFF" : "Lights OFF");

            // Trigger re-render of active visualizer
            if (typeof activeEngineRenderFn === "function") {
                activeEngineRenderFn();
            }
        });
    }

    // Stepper actions
    if (quantityMinus && productQuantity) {
        quantityMinus.addEventListener("click", function () {
            const cur = parseInt(productQuantity.value, 10) || 1;
            productQuantity.value = Math.max(1, cur - 1);
            if (typeof activeEngineRenderFn === "function") activeEngineRenderFn();
        });
    }

    if (quantityPlus && productQuantity) {
        quantityPlus.addEventListener("click", function () {
            const cur = parseInt(productQuantity.value, 10) || 1;
            productQuantity.value = Math.min(500, cur + 1);
            if (typeof activeEngineRenderFn === "function") activeEngineRenderFn();
        });
    }

    if (productQuantity) {
        productQuantity.addEventListener("change", function () {
            const cur = parseInt(productQuantity.value, 10) || 1;
            productQuantity.value = Math.max(1, Math.min(500, cur));
            if (typeof activeEngineRenderFn === "function") activeEngineRenderFn();
        });
    }

    // Add to Cart Action
    if (productAddToCart) {
        productAddToCart.addEventListener("click", function (e) {
            e.preventDefault();
            if (customizerItemPayload) {
                const serviceOpts = getUniversalServicesOptions();
                const mergedPayload = {
                    ...customizerItemPayload,
                    options: { ...(customizerItemPayload.options || {}), ...serviceOpts }
                };
                addToCart(mergedPayload);
            }
        });
    }

    // Buy Now Action
    if (buyNow) {
        buyNow.addEventListener("click", function (e) {
            e.preventDefault();
            if (customizerItemPayload) {
                const serviceOpts = getUniversalServicesOptions();
                const mergedPayload = {
                    ...customizerItemPayload,
                    options: { ...(customizerItemPayload.options || {}), ...serviceOpts }
                };
                addToCart(mergedPayload);
                window.location.href = "checkout.html";
            }
        });
    }

    // Wishlist toggle is handled centrally in Section 10 via getWishlistButtons()

    // Sync mouse wheel scrolling from sticky visualizer column to scrollable configurator column on desktop
    const vizColEl = document.querySelector(".visualizer-column");
    const cfgColEl = document.querySelector(".configurator-column");
    if (vizColEl && cfgColEl) {
        vizColEl.addEventListener("wheel", function (e) {
            if (window.innerWidth >= 992) {
                cfgColEl.scrollTop += e.deltaY;
            }
        }, { passive: true });
    }

    window.onSiteLanguageChanged = function (lang) {
        updateProductPage();
        if (typeof activeEngineRenderFn === "function") {
            try { activeEngineRenderFn(); } catch (e) {}
        }
        const isFr = (lang === "fr" || (window.getCurrentLanguage && window.getCurrentLanguage() === "fr"));
        if (dayNightLabel) {
            dayNightLabel.textContent = isNightMode ? (isFr ? "Éclairage ON" : "Lights ON") : (isFr ? "Éclairage OFF" : "Lights OFF");
        }
        renderCartPage();
        renderWishlistPage();
        updateAllWishlistButtons();
    };

    /* =========================================================
       10. WISHLIST ENGINE & PAGE RENDERER
    ========================================================= */

    function getWishlistButtons() {
        return document.querySelectorAll(".wishlist, #productWishlist, .wishlist-product-button");
    }

    function isInWishlist(productId) {
        return wishlist.some(item => String(item.id) === String(productId));
    }

    function toggleWishlist(button) {
        const card = button.closest(".shop-product, .product-card");
        const product = card ? getCardProduct(button, card) : (customizerItemPayload || selectedProduct);
        if (!product) return;

        const index = wishlist.findIndex(item => String(item.id) === String(product.id));
        const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
        if (index !== -1) {
            wishlist.splice(index, 1);
            showToast(isFr ? `${product.name} retiré des favoris` : `${product.name} removed from wishlist`, "♡");
        } else {
            wishlist.push(product);
            showToast(isFr ? `${product.name} ajouté aux favoris !` : `${product.name} added to wishlist!`, "♡");
        }

        saveWishlist();
        updateAllWishlistButtons();
        renderWishlistPage();
    }

    function updateAllWishlistButtons() {
        getWishlistButtons().forEach(button => {
            const card = button.closest(".shop-product, .product-card");
            const product = card ? getCardProduct(button, card) : selectedProduct;
            if (!product) return;

            const active = isInWishlist(product.id);
            button.classList.toggle("active", active);
            button.setAttribute("aria-label", active ? "Remove from wishlist" : "Add to wishlist");
            const icon = button.querySelector("i");
            if (icon) {
                icon.className = active ? "fa-solid fa-heart" : "fa-regular fa-heart";
            }
        });
    }

    getWishlistButtons().forEach(button => {
        button.addEventListener("click", function (e) {
            e.preventDefault();
            toggleWishlist(button);
        });
    });

    function renderWishlistPage() {
        const grid = document.getElementById("wishlistGrid");
        const emptyState = document.getElementById("wishlistEmpty");
        const toolbar = document.getElementById("wishlistToolbar");
        const countText = document.getElementById("wishlistCount");

        if (!grid) return;

        if (wishlist.length === 0) {
            if (emptyState) emptyState.style.display = "block";
            if (toolbar) toolbar.style.display = "none";
            grid.innerHTML = "";
            return;
        }

        if (emptyState) emptyState.style.display = "none";
        if (toolbar) toolbar.style.display = "flex";
        if (countText) {
            countText.textContent = wishlist.length === 1 ? "1 item" : `${wishlist.length} items`;
        }

        const defaultImages = {
            "neon-signs": "images/neon-signs.jpg",
            "3d-raised-letters": "images/3d-raised-letters.jpg",
            "acrylic-signs": "images/acrylic-signs.jpg",
            "business-signs": "images/business-signs.jpg",
            "adhesive-stickers": "images/adhesive-stickers.jpg",
            "wall-stickers": "images/wall-stickers.jpg",
            "vehicle-lettering": "images/vehicle-lettering.jpg",
            "vehicle-wrapping": "images/vehicle-wrapping.jpg",
            "aluminium-facades": "images/aluminium-facades.jpg",
            "retractable-awnings": "images/retractable-awnings.jpg",
            "suspended-ceilings": "images/suspended-ceilings.jpg"
        };

        grid.innerHTML = wishlist.map((item, index) => {
            const rawImg = item.image || defaultImages[item.id] || "images/neon-signs.jpg";
            const productLink = (item.id === "neon-signs" || (item.name && item.name.toLowerCase().includes("neon"))) 
                ? "neon-builder.html" 
                : `product.html?id=${encodeURIComponent(item.id || 'neon-signs')}`;
            return `
            <div class="wishlist-card">
                <div class="card-img-wrap">
                    <a href="${productLink}">
                        <img src="${escapeHtml(rawImg)}" alt="${escapeHtml(item.name || 'Product')}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='images/neon-signs.jpg';">
                    </a>
                    <button type="button" class="wishlist-remove-btn" data-index="${index}" title="Remove item" aria-label="Remove item">×</button>
                </div>
                <div class="card-body">
                    <h3><a href="${productLink}">${escapeHtml(item.name || 'Custom Product')}</a></h3>
                    <div class="card-price">${formatPrice(item.price)}</div>
                    <div class="card-actions">
                        <button type="button" class="wishlist-to-cart-btn" data-index="${index}">Add to Cart</button>
                    </div>
                </div>
            </div>
            `;
        }).join("");

        grid.querySelectorAll(".wishlist-remove-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                const idx = Number(this.getAttribute("data-index"));
                const card = this.closest(".wishlist-card");
                const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                const finish = () => {
                    wishlist.splice(idx, 1);
                    saveWishlist();
                    renderWishlistPage();
                    updateAllWishlistButtons();
                };
                if (card && !reduced) {
                    card.classList.add("mse-row-collapsing");
                    setTimeout(finish, 200);
                } else {
                    finish();
                }
            });
        });

        grid.querySelectorAll(".wishlist-to-cart-btn").forEach(btn => {
            btn.addEventListener("click", function () {
                const idx = Number(this.getAttribute("data-index"));
                if (wishlist[idx]) addToCart(wishlist[idx]);
            });
        });
    }

    const clearWishlistBtn = document.getElementById("clearWishlistBtn");
    if (clearWishlistBtn) {
        clearWishlistBtn.addEventListener("click", function () {
            if (wishlist.length === 0) return;
            wishlist = [];
            saveWishlist();
            renderWishlistPage();
            updateAllWishlistButtons();
        });
    }

    renderWishlistPage();

    /* =========================================================
       11. CART PAGE RENDERER
    ========================================================= */

    const cartContent = document.querySelector("#cartContent");

    function renderCartPage() {
        if (!cartContent) return;

        const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";

        if (!cart.length) {
            cartContent.innerHTML = `
                <div class="empty-cart" style="text-align:center;padding:70px 20px;background:#fbfbf9;border:1px dashed #dcdcd8;border-radius:8px;">
                    <div style="font-size:44px;margin-bottom:14px;color:#cbd5e1;"><i class="fa-solid fa-cart-shopping"></i></div>
                    <h2 style="font-family:var(--font-heading);font-size:28px;margin-bottom:8px;">${isFr ? "Votre panier est vide" : "Your cart is empty"}</h2>
                    <p style="color:#666;max-width:440px;margin:0 auto 24px;">${isFr ? "Explorez nos enseignes, néons LED et créations sur-mesure pour donner vie à votre projet." : "Browse our custom signage, neon signs, and stickers to create your project."}</p>
                    <a href="products.html" class="primary-button btn btn-dark" style="display:inline-block;padding:14px 28px;background:#111;color:#fff;text-decoration:none;border-radius:4px;font-weight:700;">
                        ${isFr ? "Découvrir tous nos produits →" : "Explore All Products →"}
                    </a>
                </div>
            `;
            updateCartCount();
            return;
        }

        const subtotal = cart.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);
        const shipping = subtotal > 0 ? 10 : 0;
        const tva = (subtotal + shipping) * 0.20;
        const totalTTC = subtotal + shipping + tva;
        const formatTTC = (val) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(val);

        let itemsHtml = "";
        cart.forEach((item, index) => {
            const opt = Array.isArray(item.options) ? (item.options[0] || {}) : (item.options || {});
            let details = "";
            if (item.dimensions || item.size) details += `<p><strong>${isFr ? "Dimensions" : "Size"}:</strong> ${escapeHtml(item.dimensions || item.size)}</p>`;
            if (item.material) details += `<p><strong>${isFr ? "Matériau" : "Material"}:</strong> ${escapeHtml(item.material)}</p>`;
            if (item.finish) details += `<p><strong>${isFr ? "Finition" : "Finish"}:</strong> ${escapeHtml(item.finish)}</p>`;
            if (item.color || item.colorName) details += `<p><strong>${isFr ? "Couleur" : "Color"}:</strong> ${escapeHtml(item.color || item.colorName)}</p>`;
            if (item.acrylicCut) details += `<p><strong>${isFr ? "Découpe" : "Backing Cut"}:</strong> ${escapeHtml(item.acrylicCut)}${item.acrylicColor ? ` (${escapeHtml(item.acrylicColor)})` : ""}</p>`;
            if (item.environment) details += `<p><strong>${isFr ? "Usage" : "Environment"}:</strong> ${escapeHtml(item.environment)}</p>`;
            if (item.dimmer) details += `<p><strong>${isFr ? "Variateur" : "Dimmer"}:</strong> ${escapeHtml(item.dimmer)}</p>`;
            if (item.mounting || opt.standoffOffset) details += `<p><strong>${isFr ? "Fixation" : "Mounting"}:</strong> ${escapeHtml(item.mounting || opt.standoffOffset)}</p>`;
            if (opt.plugType || opt.cableStyle) details += `<p><strong>${isFr ? "Prise & Câble" : "Plug & Cable"}:</strong> ${escapeHtml([opt.plugType, opt.cableStyle].filter(Boolean).join(" · "))}</p>`;
            if (opt.ledKelvin || opt.transformerIncluded) details += `<p><strong>${isFr ? "Éclairage LED" : "LED Spec"}:</strong> ${escapeHtml([opt.ledKelvin, opt.transformerIncluded ? (isFr ? "Transformateur inclus" : "Transformer included") : ""].filter(Boolean).join(" · "))}</p>`;
            if (opt.acrylicPreset || opt.acrylicMarking || opt.acrylicPreDrill) details += `<p><strong>${isFr ? "Plaque" : "Plaque Spec"}:</strong> ${escapeHtml([opt.acrylicPreset, opt.acrylicMarking, opt.acrylicPreDrill ? (isFr ? "Pré-percée + entretoises" : "Pre-drilled + standoff caps") : ""].filter(Boolean).join(" · "))}</p>`;
            if (opt.faces || opt.shape || opt.profileDepth || opt.frameColor) details += `<p><strong>${isFr ? "Caisson / Enseigne" : "Housing Spec"}:</strong> ${escapeHtml([opt.faces, opt.shape, opt.profileDepth, opt.frameColor].filter(Boolean).join(" · "))}</p>`;
            if (opt.awningCoffre || opt.awningProjection) details += `<p><strong>${isFr ? "Store Banne" : "Awning Spec"}:</strong> ${escapeHtml([opt.awningCoffre, opt.awningProjection, opt.awningValance ? "Valance Imprimé" : "", opt.awningLedArms ? "LED Bras" : "", opt.awningSensor ? "Capteur Vent/Soleil" : ""].filter(Boolean).join(" · "))}</p>`;
            if (opt.ceilingSystem) details += `<p><strong>${isFr ? "Plafond" : "Ceiling"}:</strong> ${escapeHtml(opt.ceilingSystem)}${opt.ceilingPerimeterLed ? " · Gorge LED Périphérique" : ""}</p>`;
            if (opt.makeModel || opt.vinylGrade) details += `<p><strong>${isFr ? "Véhicule" : "Vehicle Spec"}:</strong> ${escapeHtml([opt.makeModel, opt.year ? String(opt.year) : "", opt.coverage, opt.vinylGrade, opt.squeegeeKit ? (isFr ? "Kit Raclette Feutrine" : "DIY Squeegee Kit") : ""].filter(Boolean).join(" · "))}</p>`;
            if (opt.stickerShape || opt.stickerFormat || opt.rollDirection) details += `<p><strong>${isFr ? "Stickers" : "Sticker Spec"}:</strong> ${escapeHtml([opt.stickerShape, opt.stickerFormat, opt.rollDirection, opt.stickerSubstrate, opt.prepress ? "Prepress BAT" : ""].filter(Boolean).join(" · "))}</p>`;
            if (opt.installation || opt.electricalAddon || opt.surveyAddon || opt.frameAddon || opt.diffuserAddon) {
                details += `<p><strong>${isFr ? "Services Atelier" : "Services"}:</strong> ${escapeHtml([opt.installation, opt.electricalAddon ? (isFr ? "Raccordement électrique" : "Electrical Connection") : "", opt.surveyAddon ? (isFr ? "Relevé sur site" : "Site Survey") : "", opt.frameAddon ? (isFr ? "Cadre alu" : "Alu Frame") : "", opt.diffuserAddon ? (isFr ? "Face PMMA" : "PMMA Diffuser") : ""].filter(Boolean).join(" · "))}</p>`;
            }
            if (item.customText) details += `<p><strong>${isFr ? "Texte" : "Text"}:</strong> ${escapeHtml(item.customText)}</p>`;
            if (item.fileName) details += `<p><strong>${isFr ? "Fichier Maquette / BAT" : "Design File"}:</strong> <span style="color:#2563eb;font-weight:600;">${escapeHtml(item.fileName)}</span></p>`;
            if (item.designNotes) details += `<p><strong>${isFr ? "Instructions Atelier" : "Workshop Notes"}:</strong> ${escapeHtml(item.designNotes)}</p>`;
            if (item.font) details += `<p><strong>${isFr ? "Police" : "Font"}:</strong> ${escapeHtml(item.font)}</p>`;

            itemsHtml += `
                <div class="cart-item">
                    <div class="cart-product">
                        <img src="${escapeHtml(item.image || 'images/company-logo.jpeg')}" alt="${escapeHtml(item.name)}" class="cart-product-image" loading="lazy" decoding="async" onerror="this.src='images/company-logo.jpeg'">
                        <div class="cart-product-info">
                            <h3>${escapeHtml(item.name)}</h3>
                            <p>${formatPrice(item.price)} each</p>
                            ${details}
                            <button type="button" class="remove-item" data-index="${index}">✕ ${isFr ? "Supprimer" : "Remove"}</button>
                        </div>
                    </div>
                    <div class="quantity-control">
                        <button type="button" class="cart-minus" data-index="${index}">−</button>
                        <span>${Number(item.quantity) || 1}</span>
                        <button type="button" class="cart-plus" data-index="${index}">+</button>
                    </div>
                    <div class="cart-item-total">
                        ${formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1))}
                    </div>
                </div>
            `;
        });

        cartContent.innerHTML = `
            <div class="cart-layout">
                <div class="cart-items">${itemsHtml}</div>
                <aside class="cart-summary">
                    <h2>${isFr ? "Récapitulatif" : "Order Summary"}</h2>
                    <div class="summary-row"><span>${isFr ? "Sous-total HT" : "Subtotal HT"}</span><strong>${formatPrice(subtotal)}</strong></div>
                    <div class="summary-row"><span>${isFr ? "Livraison atelier HT" : "Shipping HT"}</span><strong>${formatPrice(shipping)}</strong></div>
                    <div class="summary-row"><span>${isFr ? "TVA (20%)" : "VAT (20%)"}</span><strong>${formatTTC(tva)}</strong></div>
                    <div class="summary-row total"><span>${isFr ? "Total TTC" : "Total TTC"}</span><strong>${formatTTC(totalTTC)} TTC</strong></div>
                    <a href="checkout.html" class="primary-button checkout-button" style="display:flex;align-items:center;justify-content:center;height:48px;background:#111;color:#fff;text-decoration:none;font-weight:700;border-radius:4px;margin-top:20px;">
                        ${isFr ? "Passer la Commande →" : "Proceed to Checkout →"}
                    </a>
                    <button type="button" id="clearCartBtn" style="display:block;width:100%;margin-top:10px;padding:10px;background:transparent;border:1px solid #ddd;color:#777;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600;">
                        ${isFr ? "Vider le panier" : "Clear Cart"}
                    </button>
                </aside>
            </div>
        `;

        const clearCartBtn = cartContent.querySelector("#clearCartBtn");
        if (clearCartBtn) {
            clearCartBtn.addEventListener("click", () => {
                if (confirm(isFr ? "Êtes-vous sûr de vouloir vider le panier ?" : "Are you sure you want to clear your cart?")) {
                    cart = [];
                    saveCart();
                    renderCartPage();
                }
            });
        }

        cartContent.querySelectorAll(".cart-minus").forEach(btn => {
            btn.addEventListener("click", () => {
                const i = Number(btn.getAttribute("data-index"));
                if (cart[i]) {
                    if ((Number(cart[i].quantity) || 1) <= 1) {
                        cart.splice(i, 1);
                    } else {
                        cart[i].quantity = (Number(cart[i].quantity) || 1) - 1;
                    }
                    saveCart();
                    renderCartPage();
                }
            });
        });

        cartContent.querySelectorAll(".cart-plus").forEach(btn => {
            btn.addEventListener("click", () => {
                const i = Number(btn.getAttribute("data-index"));
                if (cart[i]) {
                    cart[i].quantity = (Number(cart[i].quantity) || 1) + 1;
                    saveCart();
                    renderCartPage();
                }
            });
        });

        cartContent.querySelectorAll(".remove-item").forEach(btn => {
            btn.addEventListener("click", () => {
                const i = Number(btn.getAttribute("data-index"));
                const row = btn.closest(".cart-item");
                const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                const finish = () => {
                    cart.splice(i, 1);
                    saveCart();
                    renderCartPage();
                };
                if (row && !reduced) {
                    row.classList.add("mse-row-collapsing");
                    setTimeout(finish, 200);
                } else {
                    finish();
                }
            });
        });

        updateCartCount();
    }

    renderCartPage();

    /* =========================================================
       12. CATALOG FILTERS & SORT
    ========================================================= */

    const filterButtons = document.querySelectorAll(".filter-btn");
    const shopProductsList = document.querySelectorAll(".shop-product");

    filterButtons.forEach(function (button) {
        button.addEventListener("click", function () {
            filterButtons.forEach(item => item.classList.remove("active"));
            button.classList.add("active");

            const filter = button.getAttribute("data-filter");
            shopProductsList.forEach(function (product) {
                const category = product.getAttribute("data-category");
                const visible = filter === "all" || !filter || category === filter;
                product.style.display = visible ? "" : "none";
            });
        });
    });

    const sortSelect = document.querySelector("#sortProducts");
    const productsGrid = document.querySelector("#productsGrid");

    if (sortSelect && productsGrid) {
        sortSelect.addEventListener("change", function () {
            const sortValue = sortSelect.value;
            const products = Array.from(productsGrid.querySelectorAll(".shop-product"));

            products.sort(function (a, b) {
                const priceA = parseFloat(a.getAttribute("data-price")) || 0;
                const priceB = parseFloat(b.getAttribute("data-price")) || 0;
                const nameA = (a.getAttribute("data-name") || "").toLowerCase();
                const nameB = (b.getAttribute("data-name") || "").toLowerCase();

                if (sortValue === "low") return priceA - priceB;
                if (sortValue === "high") return priceB - priceA;
                if (sortValue === "name-az") return nameA.localeCompare(nameB);
                if (sortValue === "name-za") return nameB.localeCompare(nameA);
                return 0;
            });

            products.forEach(product => productsGrid.appendChild(product));
        });
    }

    /* =========================================================
       13. INTERACTIVE COOKIE CONSENT BANNER
    ========================================================= */

    function initCookieConsentBanner() {
        // Do not show on cookies.html itself
        if (window.location.pathname.includes("cookies.html")) return;

        let consent = null;
        try {
            consent = JSON.parse(localStorage.getItem("mse_cookie_consent"));
        } catch (e) {}

        if (consent && consent.updatedAt) return; // User already made a choice

        let banner = document.getElementById("cookieConsentBanner");
        if (!banner) {
            banner = document.createElement("div");
            banner.id = "cookieConsentBanner";
            banner.className = "cookie-banner";
            banner.innerHTML = `
                <div class="cookie-banner-content">
                    <div class="cookie-banner-text">
                        <strong>Cookie & Privacy Settings:</strong> We use cookies to secure your session, store custom signage specs in your cart, and remember your language choice. You can customize your preferences anytime in our <a href="cookies.html">Cookie Policy</a>.
                    </div>
                    <div class="cookie-banner-buttons">
                        <button type="button" id="cookieAcceptAll" class="btn btn-dark" style="padding:10px 18px;font-size:12px;">Accept All</button>
                        <a href="cookies.html" class="btn" style="border:1px solid #777;color:#fff;padding:10px 16px;font-size:12px;">Customize</a>
                        <button type="button" id="cookieRejectNonEssential" class="btn" style="background:#333;color:#bbb;padding:10px 14px;font-size:12px;">Decline</button>
                    </div>
                </div>
            `;
            document.body.appendChild(banner);
        }

        setTimeout(() => banner.classList.add("show"), 800);

        document.getElementById("cookieAcceptAll")?.addEventListener("click", () => {
            localStorage.setItem("mse_cookie_consent", JSON.stringify({
                necessary: true, functional: true, analytics: true, marketing: true, updatedAt: new Date().toISOString()
            }));
            banner.classList.remove("show");
            showToast("Cookie preferences saved", "✓");
        });

        document.getElementById("cookieRejectNonEssential")?.addEventListener("click", () => {
            localStorage.setItem("mse_cookie_consent", JSON.stringify({
                necessary: true, functional: false, analytics: false, marketing: false, updatedAt: new Date().toISOString()
            }));
            banner.classList.remove("show");
            showToast("Non-essential cookies disabled", "✓");
        });
    }

    initCookieConsentBanner();

    /* =========================================================
       14. SECURE FORM SUBMISSIONS (NEWSLETTER & CONTACT)
    ========================================================= */

    const WEB3FORMS_ACCESS_KEY = "3509eeff-f80f-4989-8d2d-fe5f6ddcf417";

    const newsletterForm = document.getElementById("newsletterForm");
    if (newsletterForm) {
        newsletterForm.addEventListener("submit", async function (e) {
            e.preventDefault();
            const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
            const emailInput = document.getElementById("newsletterEmail");
            const cleanEmail = sanitizeInput(emailInput ? emailInput.value : "");

            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(cleanEmail)) {
                showToast(isFr ? "Veuillez entrer une adresse email valide." : "Please enter a valid email address.", "!");
                return;
            }

            const submitBtn = newsletterForm.querySelector('button[type="submit"]');
            const origText = submitBtn ? submitBtn.textContent : "";

            // Optimistic UI: confirm immediately and roll back if request fails
            newsletterForm.reset();
            showToast(isFr ? "Merci pour votre inscription !" : "Thank you for subscribing!", "✓");
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = "✓";
            }

            try {
                const res = await fetch("https://api.web3forms.com/submit", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        access_key: WEB3FORMS_ACCESS_KEY,
                        from_name: "MY STICKERZ ENSEIGNE Newsletter",
                        subject: "New Newsletter Subscription - MY STICKERZ ENSEIGNE",
                        email: cleanEmail
                    })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    if (window.DB && window.DB.saveNewsletterSubscriber) {
                        window.DB.saveNewsletterSubscriber(cleanEmail);
                    }
                } else {
                    if (emailInput) emailInput.value = cleanEmail;
                    showToast(data.message || (isFr ? "Échec de l'abonnement." : "Subscription failed."), "!");
                }
            } catch (err) {
                if (emailInput) emailInput.value = cleanEmail;
                showToast(isFr ? "Erreur réseau lors de l'inscription." : "Network error during subscription.", "!");
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = origText || "Subscribe →";
                }
            }
        });
    }

    const contactForm = document.getElementById("contactForm");
    if (contactForm) {
        contactForm.addEventListener("submit", async function (e) {
            e.preventDefault();
            const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";
            const name = sanitizeInput(document.getElementById("contactName")?.value || "");
            const email = sanitizeInput(document.getElementById("contactEmail")?.value || "");
            const phone = sanitizeInput(document.getElementById("contactPhone")?.value || "");
            const subject = sanitizeInput(document.getElementById("contactSubject")?.value || "");
            const message = sanitizeInput(document.getElementById("contactMessage")?.value || "");
            const honeypot = document.querySelector('input[name="botcheck"]');

            // 1. Anti-Bot Honeypot Defense
            if (honeypot && honeypot.checked) {
                // Silently drop bot submissions
                showToast(isFr ? "Votre message a bien été envoyé !" : "Your message has been received!", "✓");
                contactForm.reset();
                return;
            }

            // 2. Client-side Rate Limiting (45 seconds cooldown)
            const now = Date.now();
            const lastSubmit = parseInt(sessionStorage.getItem("mse_last_contact_submit") || "0", 10);
            if (now - lastSubmit < 45000) {
                const remaining = Math.ceil((45000 - (now - lastSubmit)) / 1000);
                showToast(isFr ? `Veuillez patienter ${remaining}s avant d'envoyer un autre message.` : `Please wait ${remaining}s before sending another inquiry.`, "!");
                return;
            }

            // 3. Length Validation
            if (name.length < 2) {
                showToast(isFr ? "Veuillez renseigner votre nom complet." : "Please enter your full name.", "!");
                return;
            }
            if (message.length < 10) {
                showToast(isFr ? "Votre message doit contenir au moins 10 caractères." : "Your message must contain at least 10 characters.", "!");
                return;
            }
            if (message.length > 4000) {
                showToast(isFr ? "Message trop long (maximum 4000 caractères)." : "Message is too long (maximum 4000 characters).", "!");
                return;
            }

            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                showToast(isFr ? "Veuillez entrer une adresse email valide." : "Please enter a valid email address.", "!");
                return;
            }

            const phoneRegex = /^(?:(?:\+|00)33|0)\s*[1-9](?:[\s.-]*\d{2}){4}$/;
            if (phone && !phoneRegex.test(phone.replace(/\s+/g, ""))) {
                showToast(isFr ? "Numéro de téléphone français non valide (ex: 06 12 34 56 78)." : "Invalid French phone number format (e.g. 06 12 34 56 78).", "!");
                return;
            }

            const submitBtn = contactForm.querySelector('button[type="submit"]');
            const origBtnText = submitBtn ? submitBtn.textContent : "";
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = isFr ? "Envoi en cours..." : "Sending...";
            }

            try {
                const res = await fetch("https://api.web3forms.com/submit", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        access_key: WEB3FORMS_ACCESS_KEY,
                        from_name: "MY STICKERZ ENSEIGNE Website",
                        subject: subject || (isFr ? "Demande de contact - MY STICKERZ ENSEIGNE" : "New Contact Inquiry - MY STICKERZ ENSEIGNE"),
                        name,
                        email,
                        phone,
                        message
                    })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    sessionStorage.setItem("mse_last_contact_submit", String(Date.now()));
                    showToast(isFr ? "Votre message a bien été envoyé ! Réponse sous 24h." : "Your message has been received! Our workshop will reply within 24h.", "✓");
                    contactForm.reset();
                    if (window.DB && window.DB.saveContactMessage) {
                        window.DB.saveContactMessage({ name, email, phone, subject, message });
                    }
                } else {
                    showToast(data.message || (isFr ? "Erreur d'envoi du message." : "Could not send message."), "!");
                }
            } catch (err) {
                showToast(isFr ? "Erreur de connexion. Veuillez nous contacter via WhatsApp ou réessayer." : "Connection error. Please contact us via WhatsApp or try again.", "!");
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = origBtnText || (isFr ? "Envoyer le message" : "Send Message");
                }
            }
        });
    }

    /* =========================================================
       16. REAL WORK SERVICES PORTFOLIO & LIGHTBOX MODAL
    ========================================================= */

    function initServicesPortfolio() {
        const filterBtns = document.querySelectorAll(".portfolio-filter-btn");
        const items = document.querySelectorAll(".portfolio-item");

        window.filterPortfolio = function (filter, clickedBtn) {
            const btns = document.querySelectorAll(".portfolio-filter-btn");
            const portItems = document.querySelectorAll(".portfolio-item");

            btns.forEach(function (b) {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });

            if (clickedBtn) {
                clickedBtn.classList.add("active");
                clickedBtn.setAttribute("aria-selected", "true");
            } else {
                const match = document.querySelector(`.portfolio-filter-btn[data-portfolio-filter="${filter}"]`);
                if (match) {
                    match.classList.add("active");
                    match.setAttribute("aria-selected", "true");
                }
            }

            portItems.forEach(function (item) {
                const itemCat = item.getAttribute("data-portfolio-category");
                if (filter === "all" || itemCat === filter) {
                    item.style.setProperty("display", "flex", "important");
                } else {
                    item.style.setProperty("display", "none", "important");
                }
            });
        };

        if (filterBtns.length > 0) {
            filterBtns.forEach(function (btn) {
                btn.addEventListener("click", function (e) {
                    e.preventDefault();
                    const filter = btn.getAttribute("data-portfolio-filter") || "all";
                    window.filterPortfolio(filter, btn);
                });
            });
        }

        // Delegated listener for click resilience
        document.addEventListener("click", function (e) {
            const btn = e.target.closest(".portfolio-filter-btn");
            if (btn) {
                e.preventDefault();
                const filter = btn.getAttribute("data-portfolio-filter") || "all";
                window.filterPortfolio(filter, btn);
            }
        });

        const modal = document.getElementById("serviceLightboxModal");
        const modalImg = document.getElementById("serviceLightboxImg");
        const modalTitle = document.getElementById("serviceLightboxTitle");
        const modalDesc = document.getElementById("serviceLightboxDesc");
        const modalWhatsapp = document.getElementById("serviceLightboxWhatsapp");
        const modalClose = document.getElementById("serviceLightboxClose");

        function openLightbox(imgSrc, title, desc) {
            if (!modal || !modalImg) return;
            modalImg.src = imgSrc;
            modalImg.alt = title || "Enseigne Atelier MY STICKERZ";
            if (modalTitle) modalTitle.textContent = title || "";
            if (modalDesc) modalDesc.textContent = desc || "";
            if (modalWhatsapp) {
                const encodedMsg = encodeURIComponent("Bonjour atelier MY STICKERZ, je souhaite un renseignement / devis concernant le projet : " + (title || ""));
                modalWhatsapp.href = "https://wa.me/33698710050?text=" + encodedMsg;
            }
            modal.classList.add("active");
            modal.setAttribute("aria-hidden", "false");
            document.body.style.overflow = "hidden";
        }

        function closeLightbox() {
            if (!modal) return;
            modal.classList.remove("active");
            modal.setAttribute("aria-hidden", "true");
            document.body.style.overflow = "";
        }

        document.querySelectorAll(".portfolio-zoom-trigger, .portfolio-btn-view").forEach(function (btn) {
            btn.addEventListener("click", function (e) {
                e.preventDefault();
                e.stopPropagation();
                const card = btn.closest(".portfolio-item");
                if (!card) return;
                const img = card.querySelector(".portfolio-img-box img");
                const title = card.querySelector(".portfolio-info h4") ? card.querySelector(".portfolio-info h4").textContent : "";
                const desc = card.querySelector(".portfolio-info p") ? card.querySelector(".portfolio-info p").textContent : "";
                const fullSrc = card.getAttribute("data-full-img") || (img ? img.currentSrc || img.src : "");
                openLightbox(fullSrc, title, desc);
            });
        });

        if (modalClose) {
            modalClose.addEventListener("click", closeLightbox);
        }

        if (modal) {
            modal.addEventListener("click", function (e) {
                if (e.target === modal) {
                    closeLightbox();
                }
            });
        }

        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && modal && modal.classList.contains("active")) {
                closeLightbox();
            }
        });
    }

    /* =========================================================
       17. HERO CLIENT WORK SLIDESHOW
    ========================================================= */

    function initHeroSlideshow() {
        const slides = document.querySelectorAll(".hero-slide");
        const dots = document.querySelectorAll(".hero-dot");
        const prevBtn = document.getElementById("heroSlidePrev");
        const nextBtn = document.getElementById("heroSlideNext");
        const container = document.querySelector(".hero-slideshow-container");

        if (slides.length === 0) return;

        let currentIndex = 0;
        let timer = null;
        const intervalTime = 4800;

        function showSlide(index) {
            if (index < 0) {
                currentIndex = slides.length - 1;
            } else if (index >= slides.length) {
                currentIndex = 0;
            } else {
                currentIndex = index;
            }

            slides.forEach(function (slide, i) {
                const isActive = (i === currentIndex);
                slide.classList.toggle("active", isActive);
                const vid = slide.querySelector("video");
                if (vid) {
                    if (isActive) {
                        try {
                            const p = vid.play();
                            if (p && typeof p.catch === "function") p.catch(function () {});
                        } catch (e) {}
                    } else {
                        try {
                            vid.pause();
                            vid.currentTime = 0;
                        } catch (e) {}
                    }
                }
            });

            dots.forEach(function (dot, i) {
                dot.classList.toggle("active", i === currentIndex);
            });
        }

        function nextSlide() {
            showSlide(currentIndex + 1);
        }

        function prevSlide() {
            showSlide(currentIndex - 1);
        }

        function startTimer() {
            stopTimer();
            timer = setInterval(nextSlide, intervalTime);
        }

        function stopTimer() {
            if (timer) {
                clearInterval(timer);
                timer = null;
            }
        }

        window.heroSlideGoTo = function (idx) {
            showSlide(idx);
            startTimer();
        };

        window.heroSlideStep = function (dir) {
            if (dir > 0) {
                nextSlide();
            } else {
                prevSlide();
            }
            startTimer();
        };

        if (prevBtn) {
            prevBtn.addEventListener("click", function (e) {
                e.preventDefault();
                window.heroSlideStep(-1);
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener("click", function (e) {
                e.preventDefault();
                window.heroSlideStep(1);
            });
        }

        dots.forEach(function (dot, idx) {
            dot.addEventListener("click", function (e) {
                e.preventDefault();
                window.heroSlideGoTo(idx);
            });
        });

        if (container) {
            container.addEventListener("mouseenter", stopTimer);
            container.addEventListener("mouseleave", startTimer);

            let touchStartX = 0;
            let touchEndX = 0;

            container.addEventListener("touchstart", function (e) {
                touchStartX = e.changedTouches[0].screenX;
                stopTimer();
            }, { passive: true });

            container.addEventListener("touchend", function (e) {
                touchEndX = e.changedTouches[0].screenX;
                if (touchStartX - touchEndX > 45) {
                    nextSlide();
                } else if (touchEndX - touchStartX > 45) {
                    prevSlide();
                }
                startTimer();
            }, { passive: true });
        }

        startTimer();
    }

    /* =========================================================
       FEATURE 1: CUSTOMER REVIEWS (AUTHENTIC FEED ONLY)
    ========================================================= */
    function initProductReviews(product) {
        // Disabled until authentic customer reviews are collected
        return;
    }

    /* =========================================================
       FEATURE 7A: PDP LIVE URGENCY & DEMAND INDICATOR
    ========================================================= */
    let urgencyViewerInterval = null;

    function initProductUrgencyViewer() {
        const liveCountEl = document.getElementById("urgencyLiveCount");
        if (!liveCountEl) return;

        if (urgencyViewerInterval) clearInterval(urgencyViewerInterval);

        let currentViewers = Math.floor(Math.random() * 3) + 4; // 4, 5, or 6
        liveCountEl.textContent = `${currentViewers} clients`;

        urgencyViewerInterval = setInterval(() => {
            if (!document.getElementById("urgencyLiveCount")) {
                clearInterval(urgencyViewerInterval);
                return;
            }
            const delta = Math.floor(Math.random() * 3) - 1; // -1, 0, or +1
            currentViewers = Math.min(8, Math.max(3, currentViewers + delta));
            
            const el = document.getElementById("urgencyLiveCount");
            if (el) {
                el.style.opacity = "0.4";
                setTimeout(() => {
                    el.textContent = `${currentViewers} clients`;
                    el.style.opacity = "1";
                }, 200);
            }
        }, 12000);
    }

    /* =========================================================
       FEATURE 7B: GLOBAL SOCIAL PROOF MICRO-TOASTS
    ========================================================= */
    const SOCIAL_PROOF_ORDERS = [
        {
            client: "Marc V. (Paris 11e)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Enseigne Néon LED Restaurant",
            productEn: "Restaurant LED Neon Sign",
            image: "images/neon-signs.jpg",
            timeFr: "il y a 14 min",
            timeEn: "14 mins ago",
            link: "neon-builder.html"
        },
        {
            client: "Sarah B. (Lyon 2e)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Lettres 3D Rétro-éclairées (Halo)",
            productEn: "Backlit Halo 3D Letters",
            image: "images/3d-raised-letters.jpg",
            timeFr: "il y a 28 min",
            timeEn: "28 mins ago",
            link: "product.html?id=lettres-3d-retro-halo"
        },
        {
            client: "Boutique L'Écrin (Paris 6e)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Caisson Lumineux Double Face",
            productEn: "Double-Sided Lightbox Sign",
            image: "images/business-signs.jpg",
            timeFr: "il y a 42 min",
            timeEn: "42 mins ago",
            link: "product.html?id=caisson-lumineux"
        },
        {
            client: "Karim D. (Marseille 8e)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Marquage & Lettrage Utilitaire",
            productEn: "Commercial Vehicle Lettering",
            image: "images/vehicle-lettering.jpg",
            timeFr: "il y a 55 min",
            timeEn: "55 mins ago",
            link: "product.html?id=vehicle-lettering-graphics"
        },
        {
            client: "Atelier Marais (Paris 3e)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Stickers Vitrine Micro-perforés",
            productEn: "Window Decal Stickers",
            image: "images/adhesive-stickers.jpg",
            timeFr: "il y a 18 min",
            timeEn: "18 mins ago",
            link: "product.html?id=adhesive-stickers"
        },
        {
            client: "Cabinet Dentaire (Bordeaux)",
            actionFr: "vient de commander",
            actionEn: "just ordered",
            productFr: "Plaque Professionnelle Plexiglas",
            productEn: "Acrylic Office Plaque",
            image: "images/acrylic-signs.jpg",
            timeFr: "il y a 36 min",
            timeEn: "36 mins ago",
            link: "product.html?id=acrylic-signs-displays"
        }
    ];

    function initGlobalSocialProofToasts() {
        if (sessionStorage.getItem("mse_social_proof_dismissed") === "true") return;

        // Suppress on interactive inner views (catalog, wishlist, configurators, cart, checkout, auth, admin) so controls are never obscured
        const currentPath = (window.location.pathname || "").toLowerCase();
        if (currentPath && currentPath !== "/" && !currentPath.endsWith("/index.html") && currentPath !== "index.html") {
            return;
        }

        let toastContainer = document.getElementById("mseSocialProofToastContainer");
        if (!toastContainer) {
            toastContainer = document.createElement("div");
            toastContainer.id = "mseSocialProofToastContainer";
            toastContainer.className = "social-proof-toast-container";
            document.body.appendChild(toastContainer);
        }

        let orderIndex = Math.floor(Math.random() * SOCIAL_PROOF_ORDERS.length);

        function showNextToast() {
            if (sessionStorage.getItem("mse_social_proof_dismissed") === "true") return;

            const currentLang = (window.getCurrentLanguage ? window.getCurrentLanguage() : null) || document.documentElement.lang || "fr";
            const isEn = String(currentLang).toLowerCase() === "en";
            const order = SOCIAL_PROOF_ORDERS[orderIndex % SOCIAL_PROOF_ORDERS.length];
            orderIndex++;

            const toast = document.createElement("a");
            toast.href = order.link;
            toast.className = "social-proof-toast";
            toast.innerHTML = `
                <img src="${order.image}" alt="${escapeHtml(isEn ? order.productEn : order.productFr)}" class="social-proof-thumb" loading="lazy" decoding="async" onerror="this.src='images/company-logo.jpeg'">
                <div class="social-proof-content">
                    <div class="social-proof-headline">
                        <strong>${escapeHtml(order.client)}</strong> ${escapeHtml(isEn ? order.actionEn : order.actionFr)}
                    </div>
                    <div class="social-proof-sub">${escapeHtml(isEn ? order.productEn : order.productFr)}</div>
                    <div class="social-proof-badge-row">
                        <span>${isEn ? "✓ Verified Order" : "✓ Commande vérifiée"}</span>
                        <span>•</span>
                        <span>${escapeHtml(isEn ? order.timeEn : order.timeFr)}</span>
                    </div>
                </div>
                <button type="button" class="social-proof-close" aria-label="${isEn ? "Close" : "Fermer"}" title="${isEn ? "Close" : "Fermer"}">×</button>
            `;

            toastContainer.innerHTML = "";
            toastContainer.appendChild(toast);

            const closeBtn = toast.querySelector(".social-proof-close");
            if (closeBtn) {
                closeBtn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    sessionStorage.setItem("mse_social_proof_dismissed", "true");
                    toast.classList.remove("visible");
                    setTimeout(() => toast.remove(), 350);
                });
            }

            requestAnimationFrame(() => toast.classList.add("visible"));
            setTimeout(() => {
                if (toast.isConnected) {
                    toast.classList.remove("visible");
                    setTimeout(() => toast.remove(), 400);
                }
            }, 6000);
        }

        window.addEventListener("languagechange", () => {
            if (toastContainer && toastContainer.children.length > 0) {
                showNextToast();
            }
        });

        setTimeout(() => {
            showNextToast();
            setInterval(showNextToast, 18000);
        }, 3500);
    }

    function initMicroInteractions() {
        const isFr = window.getCurrentLanguage && window.getCurrentLanguage() === "fr";

        // 1. Connected 3-step checkout progress indicator (Cart -> Checkout -> Confirmed)
        const cartHeading = document.querySelector(".cart-heading");
        const checkoutHeading = document.querySelector(".checkout-heading");
        const successCard = document.querySelector(".success-card, .payment-success-card");
        const stepperHost = cartHeading || checkoutHeading || successCard;
        if (stepperHost && !document.querySelector(".mse-progress-stepper")) {
            const activeStep = successCard ? 3 : (checkoutHeading ? 2 : 1);
            const fillPct = activeStep === 3 ? "100%" : (activeStep === 2 ? "50%" : "0%");
            const steps = [
                { num: 1, label: isFr ? "Panier" : "Cart", href: "cart.html" },
                { num: 2, label: isFr ? "Livraison & Paiement" : "Checkout", href: "checkout.html" },
                { num: 3, label: isFr ? "Confirmation" : "Confirmed", href: null }
            ];
            const stepper = document.createElement("nav");
            stepper.className = "mse-progress-stepper";
            stepper.setAttribute("aria-label", isFr ? "Progression de commande" : "Order progress");
            stepper.innerHTML = `
                <div class="mse-progress-track"><div class="mse-progress-fill" style="width:${fillPct}"></div></div>
                ${steps.map((s) => {
                    const stateClass = s.num < activeStep ? "is-complete" : (s.num === activeStep ? "is-active" : "");
                    const dotContent = s.num < activeStep ? '<i class="fa-solid fa-check"></i>' : String(s.num);
                    const tag = s.href && s.num < activeStep ? "a" : "div";
                    const hrefAttr = tag === "a" ? ` href="${s.href}"` : "";
                    return `<${tag} class="mse-step-item ${stateClass}"${hrefAttr}>
                        <span class="mse-step-dot">${dotContent}</span>
                        <span>${s.label}</span>
                    </${tag}>`;
                }).join("")}
            `;
            if (successCard) {
                successCard.parentNode.insertBefore(stepper, successCard);
                stepper.style.marginBottom = "22px";
            } else {
                stepperHost.appendChild(stepper);
            }
        }

        // 2. Real-time non-blocking input validation feedback
        document.querySelectorAll(".form-group input, .form-group select, .form-group textarea").forEach(function (field) {
            const type = (field.getAttribute("type") || "").toLowerCase();
            if (type === "hidden" || type === "radio" || type === "checkbox" || type === "file" || field.readOnly || field.disabled) {
                return;
            }
            const updateValidity = function (showInvalid) {
                const val = (field.value || "").trim();
                if (!val && !field.required) {
                    field.classList.remove("mse-input-valid", "mse-input-invalid");
                    return;
                }
                if (field.checkValidity() && val.length > 0) {
                    field.classList.add("mse-input-valid");
                    field.classList.remove("mse-input-invalid");
                } else if (showInvalid && (val.length > 0 || field.required)) {
                    field.classList.remove("mse-input-valid");
                    field.classList.add("mse-input-invalid");
                } else {
                    field.classList.remove("mse-input-valid", "mse-input-invalid");
                }
            };
            field.addEventListener("input", function () { updateValidity(false); });
            field.addEventListener("blur", function () { updateValidity(true); });
        });

        // 3. Smooth entrance on catalog product cards
        document.querySelectorAll(".shop-product").forEach(function (card, idx) {
            card.classList.add("mse-content-enter");
            card.style.animationDelay = `${Math.min(idx * 25, 220)}ms`;
        });

        // 4. Sticky Mobile Buy Bar on product.html when Add-to-Cart scrolls out of view
        if (productAddToCart && productPriceDisplay && !document.getElementById("mobileStickyBuyBar")) {
            const stickyBar = document.createElement("div");
            stickyBar.id = "mobileStickyBuyBar";
            stickyBar.className = "mse-sticky-buy-bar";
            const prodTitle = (selectedProduct && (isFr ? (selectedProduct.nameFr || selectedProduct.name) : selectedProduct.name)) || document.title;
            stickyBar.innerHTML = `
                <div class="mse-sticky-buy-info">
                    <span class="mse-sticky-buy-title">${escapeHtml(prodTitle)}</span>
                    <span class="mse-sticky-buy-price" id="mobileStickyPrice">${escapeHtml(productPriceDisplay.textContent)}</span>
                </div>
                <button type="button" class="mse-sticky-buy-btn" id="mobileStickyAddBtn">
                    ${isFr ? "Ajouter au panier" : "Add to Cart"}
                </button>
            `;
            document.body.appendChild(stickyBar);

            const stickyPriceEl = document.getElementById("mobileStickyPrice");
            const stickyAddBtn = document.getElementById("mobileStickyAddBtn");
            if (stickyAddBtn) {
                stickyAddBtn.addEventListener("click", () => productAddToCart.click());
            }
            if (typeof MutationObserver === "function" && stickyPriceEl) {
                const priceObs = new MutationObserver(() => {
                    stickyPriceEl.textContent = productPriceDisplay.textContent;
                });
                priceObs.observe(productPriceDisplay, { childList: true, characterData: true, subtree: true });
            }
            if (typeof IntersectionObserver === "function") {
                const btnObs = new IntersectionObserver((entries) => {
                    entries.forEach((entry) => {
                        stickyBar.classList.toggle("is-visible", !entry.isIntersecting);
                    });
                }, { threshold: 0.1 });
                btnObs.observe(productAddToCart);
            }
        }

        // 5. Recently Viewed persistence & strip (product.html & products.html)
        try {
            let recent = JSON.parse(localStorage.getItem("mseRecentlyViewed") || "[]");
            if (!Array.isArray(recent)) recent = [];
            if (selectedProduct && selectedProduct.id && document.querySelector(".product-customizer-grid")) {
                const entry = {
                    id: String(selectedProduct.id),
                    name: String(selectedProduct.name || ""),
                    nameFr: String(selectedProduct.nameFr || selectedProduct.name || ""),
                    price: Number(selectedProduct.price) || 0,
                    image: String(selectedProduct.image || "images/company-logo.jpeg")
                };
                recent = [entry, ...recent.filter((r) => String(r.id) !== entry.id)].slice(0, 6);
                localStorage.setItem("mseRecentlyViewed", JSON.stringify(recent));
            }
            const hostMain = document.querySelector(".product-customizer-grid") || document.querySelector("#productsGrid")?.closest("main");
            const currentId = selectedProduct ? String(selectedProduct.id) : "";
            const displayItems = recent.filter((r) => String(r.id) !== currentId).slice(0, 4);
            if (hostMain && displayItems.length > 0 && !document.getElementById("recentlyViewedSection")) {
                const section = document.createElement("section");
                section.id = "recentlyViewedSection";
                section.className = "mse-recently-viewed";
                section.innerHTML = `
                    <div class="mse-recently-viewed-head">
                        <h2>${isFr ? "Récemment consultés" : "Recently Viewed"}</h2>
                    </div>
                    <div class="mse-recently-grid">
                        ${displayItems.map((item) => `
                            <a href="product.html?id=${encodeURIComponent(item.id)}" class="mse-recent-card">
                                <img src="${escapeHtml(item.image)}" alt="${escapeHtml(isFr ? item.nameFr : item.name)}" loading="lazy" decoding="async" onerror="this.src='images/company-logo.jpeg'">
                                <div class="mse-recent-body">
                                    <div class="mse-recent-title">${escapeHtml(isFr ? (item.nameFr || item.name) : item.name)}</div>
                                    <div class="mse-recent-price">${item.price > 0 ? `${item.price.toFixed(2).replace(".", ",")} € HT` : ""}</div>
                                </div>
                            </a>
                        `).join("")}
                    </div>
                `;
                hostMain.parentNode.insertBefore(section, hostMain.nextSibling);
            }
        } catch (e) {}
    }

    /* =========================================================
       18. INITIALIZATION
    ========================================================= */

    try { updateProductPage(); } catch (err) { console.warn("updateProductPage:", err); }
    try { updateCartCount(); } catch (err) { console.warn("updateCartCount:", err); }
    try { updateAllWishlistButtons(); } catch (err) { console.warn("updateAllWishlistButtons:", err); }
    try { initServicesPortfolio(); } catch (err) { console.warn("initServicesPortfolio:", err); }
    try { initHeroSlideshow(); } catch (err) { console.warn("initHeroSlideshow:", err); }
    try { initGlobalSocialProofToasts(); } catch (err) { console.warn("initGlobalSocialProofToasts:", err); }
    try { initMicroInteractions(); } catch (err) { console.warn("initMicroInteractions:", err); }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMainApp);
} else {
    initMainApp();
}
