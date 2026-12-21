(function () {
    "use strict";

    const CRAFT_SLOTS = 4;
    const CURRENT_SCHEMA_VERSION = "3";

    const DEFAULT_COLLECTION_META = {
        critter: { pill: "Critters", heading: "Event Critters (Net)", accent: "var(--accent-rose)" },
        excavation: { pill: "Excavation", heading: "Excavation Relics", accent: "var(--accent-pet)" },
        fish: { pill: "Fish", heading: "Event Fish", accent: "#60A5FA" },
        crop: { pill: "Crops", heading: "Event Crops", accent: "var(--accent-mint)" },
        pet: { pill: "Pets", heading: "Event Pets", accent: "var(--accent-pet)", isPet: true }
    };

    let activeEvent = null;
    let dataset = { items: [], pets: [], glossary: [] };
    let allItems = [];
    let glossaryMap = new Map();
    let usedMaterialNames = new Set();
    let validItemIds = new Set();
    let STORE_QTY = "";
    let STORE_DONE = "";
    let STORE_OWNED = "";
    let STORE_SCHEMA = "";

    /* =================================================================
       PRODUCTION PERSISTENCE & LOSSLESS v2 -> v3 MIGRATION
       - Preserves existing live users' pt2_<event>_quantities, completed,
         and owned keys with ZERO data loss.
       - Legacy v2 stored `quantities` as "remaining" (decremented on craft).
         v3 stores `quantities` as static project goals (remaining = goal - done).
         One-time migration computes goal = legacyRemaining + legacyCompleted.
       ================================================================= */
    function getEventStorageKeys(eventId) {
        return {
            qty: `pt2_${eventId}_quantities`,
            done: `pt2_${eventId}_completed`,
            owned: `pt2_${eventId}_owned`,
            schema: `pt2_${eventId}_schema_version`
        };
    }

    function loadJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function loadAndMigrateState(eventId) {
        const keys = getEventStorageKeys(eventId);
        const rawQty = loadJson(keys.qty, {});
        const rawDone = loadJson(keys.done, {});
        const rawOwned = loadJson(keys.owned, {});
        let schemaVer = null;
        try { schemaVer = localStorage.getItem(keys.schema); } catch {}

        const quantities = {};
        const completed = {};
        const owned = {};

        Object.entries(rawOwned || {}).forEach(([k, v]) => {
            const n = Math.max(0, parseInt(v, 10) || 0);
            if (n > 0) owned[k] = n;
        });

        const hasLegacyData =
            Object.values(rawQty || {}).some(v => (parseInt(v, 10) || 0) > 0) ||
            Object.values(rawDone || {}).some(v => (parseInt(v, 10) || 0) > 0);

        if (schemaVer !== CURRENT_SCHEMA_VERSION && hasLegacyData) {
            const allKeys = new Set([...Object.keys(rawQty || {}), ...Object.keys(rawDone || {})]);
            allKeys.forEach(id => {
                const legacyRem = Math.max(0, parseInt(rawQty[id], 10) || 0);
                const legacyDone = Math.max(0, parseInt(rawDone[id], 10) || 0);
                const goal = legacyRem + legacyDone;
                if (goal > 0) quantities[id] = goal;
                if (legacyDone > 0) completed[id] = legacyDone;
            });
            try {
                localStorage.setItem(keys.qty, JSON.stringify(quantities));
                localStorage.setItem(keys.done, JSON.stringify(completed));
                localStorage.setItem(keys.owned, JSON.stringify(owned));
                localStorage.setItem(keys.schema, CURRENT_SCHEMA_VERSION);
            } catch {}
        } else {
            Object.entries(rawQty || {}).forEach(([id, v]) => {
                const n = Math.max(0, parseInt(v, 10) || 0);
                if (n > 0) quantities[id] = n;
            });
            Object.entries(rawDone || {}).forEach(([id, v]) => {
                const goal = quantities[id] || 0;
                const n = Math.min(goal, Math.max(0, parseInt(v, 10) || 0));
                if (n > 0) completed[id] = n;
            });
            try { localStorage.setItem(keys.schema, CURRENT_SCHEMA_VERSION); } catch {}
        }

        return { quantities, completed, owned };
    }

    function applyEventTheme(ev) {
        const root = document.documentElement.style;
        const t = (ev && ev.theme) || {};
        if (t.accent) root.setProperty("--accent-gold", t.accent);
        if (t.accentSoft) root.setProperty("--accent-gold-soft", t.accentSoft);
        if (t.accentSecondary) root.setProperty("--accent-rose", t.accentSecondary);
        if (t.accentSecondarySoft) root.setProperty("--accent-rose-soft", t.accentSecondarySoft);
        if (t.accentTertiary) root.setProperty("--accent-mint", t.accentTertiary);
        if (t.accentTertiarySoft) root.setProperty("--accent-mint-soft", t.accentTertiarySoft);
        if (t.accentPet) root.setProperty("--accent-pet", t.accentPet);
        if (t.accentPetSoft) root.setProperty("--accent-pet-soft", t.accentPetSoft);
        if (t.glowPrimary) root.setProperty("--glow-primary", t.glowPrimary);
        if (t.glowSecondary) root.setProperty("--glow-secondary", t.glowSecondary);
        if (t.glowTertiary) root.setProperty("--glow-tertiary", t.glowTertiary);
        root.setProperty("--hero-pos", (ev && ev.heroPosition) || "center 62%");
        root.setProperty("--hero-compact-pos", (ev && ev.heroCompactPosition) || "center 56%");
    }

    const state = {
        tab: "calculator",
        category: "furniture",
        search: "",
        selectedOnly: false,
        sort: "default",
        loreFilter: "all",
        quantities: {},
        completed: {},
        owned: {}
    };

    function loadEventContext(eventId) {
        activeEvent = getEventById(eventId);
        dataset = getEventDataset(activeEvent);
        allItems = [...dataset.items, ...dataset.pets];
        validItemIds = new Set(allItems.map(i => i.id));

        usedMaterialNames = new Set();
        allItems.forEach(item => {
            if (item.mats) Object.keys(item.mats).forEach(m => usedMaterialNames.add(m));
        });

        glossaryMap = new Map();
        [...dataset.glossary, ...(typeof coreGlossary !== "undefined" ? coreGlossary : [])].forEach(entry => {
            if (!entry || !entry.name) return;
            if (!glossaryMap.has(entry.name) || (!glossaryMap.get(entry.name).image && entry.image)) {
                glossaryMap.set(entry.name, entry);
            }
        });

        const keys = getEventStorageKeys(activeEvent.id);
        STORE_QTY = keys.qty;
        STORE_DONE = keys.done;
        STORE_OWNED = keys.owned;
        STORE_SCHEMA = keys.schema;

        const loaded = loadAndMigrateState(activeEvent.id);
        state.quantities = loaded.quantities;
        state.completed = loaded.completed;
        state.owned = loaded.owned;

        applyEventTheme(activeEvent);
    }

    function resolveInitialEventId() {
        try {
            const url = new URL(window.location.href);
            const syncParam = url.searchParams.get("sync");
            if (syncParam && syncParam.trim().toUpperCase().startsWith("PT2:")) {
                const rawB64 = syncParam.trim().slice(4).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
                const pad = rawB64.length % 4 === 0 ? "" : "=".repeat(4 - (rawB64.length % 4));
                const bin = atob(rawB64 + pad);
                const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
                const parsed = JSON.parse(new TextDecoder().decode(bytes));
                if (parsed && parsed.e && PT_EVENTS.some(ev => ev.id === parsed.e)) {
                    return parsed.e;
                }
            }
            const evParam = url.searchParams.get("event");
            if (evParam && PT_EVENTS.some(ev => ev.id === evParam)) {
                return evParam;
            }
        } catch {}
        return PT_ACTIVE_EVENT_ID;
    }

    loadEventContext(resolveInitialEventId());

    let inspectedItemId = null;
    let inspectedMaterialName = null;
    let hasCelebratedCompletion = false;
    let toastTimer = null;
    let pendingUndoAction = null;

    function saveState() {
        try {
            localStorage.setItem(STORE_QTY, JSON.stringify(state.quantities));
            localStorage.setItem(STORE_DONE, JSON.stringify(state.completed));
            localStorage.setItem(STORE_OWNED, JSON.stringify(state.owned));
            localStorage.setItem(STORE_SCHEMA, CURRENT_SCHEMA_VERSION);
        } catch {}
    }

    function esc(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function t(uiKey, fallback) {
        return window.PT_I18N ? window.PT_I18N.t(uiKey, fallback) : (fallback != null ? fallback : uiKey);
    }

    function getItemName(item) {
        if (!item) return "";
        return (window.PT_I18N && item.stringKey) ? window.PT_I18N.str(item.stringKey, item.name) : item.name;
    }

    function getItemLore(item) {
        if (!item) return "";
        return (window.PT_I18N && item.stringKey) ? window.PT_I18N.lore(item.stringKey, item.lore) : (item.lore || "");
    }

    function getMatName(canonicalName) {
        const g = glossaryMap.get(canonicalName);
        if (g && g.stringKey && window.PT_I18N) {
            return window.PT_I18N.str(g.stringKey, canonicalName);
        }
        return canonicalName;
    }

    function getMatLore(entry) {
        if (!entry) return "";
        return (window.PT_I18N && entry.stringKey) ? window.PT_I18N.lore(entry.stringKey, entry.lore) : (entry.lore || "");
    }

    function fmtDuration(mins) {
        const total = Math.max(0, Math.round(mins || 0));
        const d = Math.floor(total / 1440);
        const h = Math.floor((total % 1440) / 60);
        const m = total % 60;
        if (d > 0) return h > 0 ? `${d}d ${h}h ${m}m` : `${d}d ${m}m`;
        if (h === 0) return `${m}m`;
        if (m === 0) return `${h}h`;
        return `${h}h ${m}m`;
    }

    function getEventRemainingMinutes() {
        if (!activeEvent.endUtcISO) return null;
        return Math.floor((new Date(activeEvent.endUtcISO).getTime() - Date.now()) / 60000);
    }

    function getMaterialCategory(matName) {
        if (activeEvent.eventCurrency && matName === activeEvent.eventCurrency) {
            return { group: "Event Currency", badge: "Event", color: "var(--accent-gold)", order: 1 };
        }
        if (Array.isArray(activeEvent.critters) && activeEvent.critters.includes(matName)) {
            return { group: "Event Critters (Net)", badge: "Net", color: "var(--accent-rose)", order: 2 };
        }
        if (Array.isArray(activeEvent.excavation) && activeEvent.excavation.includes(matName)) {
            return { group: "Event Excavation", badge: "Dig", color: "var(--accent-pet)", order: 3 };
        }
        const fixedGroups = [
            { group: "Gathering & Wild", badge: "Gather", color: "var(--accent-mint)", order: 4, names: ["Tree Branch", "Eurasian Tree Sparrow"] },
            { group: "Mining", badge: "Mine", color: "#B8C0D0", order: 5, names: ["Stone", "Iron Ore", "Copper Ore", "Silver Ore", "Gold Ore"] },
            { group: "Pet Paradise", badge: "Pet Shop", color: "var(--accent-pet)", order: 6, names: ["Normal Egg", "Premium Egg"] },
            { group: "Mega Mart", badge: "Mart", color: "#6CD489", order: 7, names: ["Water", "Cheese", "Lettuce", "Onion", "Salt", "Turkey Meat"] },
            { group: "Furniture Shop", badge: "Shop", color: "#7AA8FF", order: 8, names: ["Glass Greenhouse Cube", "Bright Grass Cube", "Ivory Cube"] }
        ];
        for (const cat of fixedGroups) {
            if (cat.names.includes(matName)) return cat;
        }
        return { group: "Event Materials", badge: "Event", color: "var(--accent-gold)", order: 3.5 };
    }

    /* =================================================================
       UNDO TOAST & CONFETTI CELEBRATION
       ================================================================= */
    const toastWrap = document.getElementById("toastWrap");
    const toastMsg = document.getElementById("toastMessage");
    const toastUndoBtn = document.getElementById("toastUndoBtn");

    function showToast(message, undoFn, actionLabel = "Undo") {
        if (toastTimer) clearTimeout(toastTimer);
        pendingUndoAction = undoFn || null;
        toastMsg.textContent = message;
        toastUndoBtn.textContent = actionLabel || "Undo";
        toastUndoBtn.style.display = undoFn ? "inline-flex" : "none";
        toastWrap.classList.add("visible");
        toastTimer = setTimeout(() => {
            toastWrap.classList.remove("visible");
            pendingUndoAction = null;
        }, 5200);
    }

    toastUndoBtn.addEventListener("click", () => {
        if (typeof pendingUndoAction === "function") {
            const fn = pendingUndoAction;
            pendingUndoAction = null;
            if (toastTimer) clearTimeout(toastTimer);
            toastWrap.classList.remove("visible");
            fn();
        }
    });

    let confettiRafId = null;

    function launchConfetti() {
        const canvas = document.getElementById("confettiCanvas");
        if (!canvas) return;
        if (confettiRafId) {
            cancelAnimationFrame(confettiRafId);
            confettiRafId = null;
        }

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        let width = window.innerWidth;
        let height = window.innerHeight;
        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        canvas.style.display = "block";

        const colors = ["#F5C451", "#FFE28A", "#E65064", "#3EC99B", "#A78BFA", "#FFFFFF"];
        const isNarrow = width < 600;
        const perCannon = isNarrow ? 36 : 48;
        const spreadScale = Math.min(1.15, Math.max(0.68, width / 920));
        const pieces = [];

        function spawnCannon(side, count, delayOffset) {
            const fromLeft = side === "left";
            for (let i = 0; i < count; i++) {
                // Arc upward & inward from upper-left and upper-right corners
                const baseAngle = fromLeft
                    ? (-0.42 + Math.random() * 0.92)       // -24° to +29° rightward
                    : (Math.PI + 0.42 - Math.random() * 0.92);
                const power = (10.5 + Math.random() * 11.5) * spreadScale;
                const shapeRoll = Math.random();
                const shape = shapeRoll < 0.72 ? "ribbon" : (shapeRoll < 0.88 ? "circle" : "diamond");

                pieces.push({
                    x: fromLeft ? (-6 + Math.random() * 18) : (width + 6 - Math.random() * 18),
                    y: height * (0.12 + Math.random() * 0.14),
                    vx: Math.cos(baseAngle) * power,
                    vy: Math.sin(baseAngle) * power - (2.4 + Math.random() * 2.8),
                    w: shape === "ribbon" ? (6 + Math.random() * 5) : (4.5 + Math.random() * 3),
                    h: shape === "ribbon" ? (3.5 + Math.random() * 3.5) : (4.5 + Math.random() * 3),
                    shape,
                    color: colors[Math.floor(Math.random() * colors.length)],
                    rotation: Math.random() * Math.PI * 2,
                    rotSpeed: (Math.random() - 0.5) * 0.16,
                    tilt: Math.random() * Math.PI * 2,
                    tiltSpeed: 0.08 + Math.random() * 0.12,
                    swayPhase: Math.random() * Math.PI * 2,
                    swayAmp: 0.35 + Math.random() * 0.75,
                    swayFreq: 0.04 + Math.random() * 0.04,
                    gravity: 0.11 + Math.random() * 0.06,
                    terminalVy: 2.3 + Math.random() * 1.8,
                    dragX: 0.964 + Math.random() * 0.014,
                    dragY: 0.982 + Math.random() * 0.008,
                    alpha: 1,
                    delay: delayOffset + Math.random() * 160
                });
            }
        }

        // Primary dual-corner burst + subtle staggered follow-up volley (dispensing stops at ~380ms)
        spawnCannon("left", Math.round(perCannon * 0.68), 0);
        spawnCannon("right", Math.round(perCannon * 0.68), 0);
        spawnCannon("left", Math.round(perCannon * 0.32), 220);
        spawnCannon("right", Math.round(perCannon * 0.32), 220);

        const startTime = performance.now();
        let lastTime = startTime;

        function frame(now) {
            const elapsed = now - startTime;
            const dtMs = Math.min(34, Math.max(4, now - lastTime));
            lastTime = now;
            const dt = dtMs / 16.6667; // normalized to 60fps

            if (window.innerWidth !== width || window.innerHeight !== height) {
                width = window.innerWidth;
                height = window.innerHeight;
                dpr = Math.min(window.devicePixelRatio || 1, 2);
                canvas.width = Math.round(width * dpr);
                canvas.height = Math.round(height * dpr);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }

            ctx.clearRect(0, 0, width, height);
            let alive = 0;
            const fadeStartY = height * 0.82;

            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];
                if (elapsed < p.delay) {
                    alive++;
                    continue;
                }

                // Air drag + gentle gravity capping at fluttering terminal velocity
                p.vx *= Math.pow(p.dragX, dt);
                p.vy *= Math.pow(p.dragY, dt);
                p.vy = Math.min(p.terminalVy, p.vy + p.gravity * dt);

                p.swayPhase += p.swayFreq * dt;
                p.x += (p.vx + Math.sin(p.swayPhase) * p.swayAmp) * dt;
                p.y += p.vy * dt;
                p.rotation += p.rotSpeed * dt;
                p.tilt += p.tiltSpeed * dt;

                // Softly fade only near the very bottom so pieces vanish organically as they exit
                if (p.y > fadeStartY) {
                    const exitFrac = (p.y - fadeStartY) / Math.max(60, height * 0.22);
                    p.alpha = Math.max(0, 1 - exitFrac);
                }

                if (p.y < height + 24 && p.alpha > 0.015 && p.x > -40 && p.x < width + 40) {
                    alive++;
                    ctx.save();
                    ctx.globalAlpha = p.alpha;
                    ctx.translate(p.x, p.y);
                    ctx.rotate(p.rotation);
                    ctx.fillStyle = p.color;

                    const tumble = Math.cos(p.tilt);
                    if (p.shape === "ribbon") {
                        ctx.scale(1, Math.max(0.22, Math.abs(tumble)));
                        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                    } else if (p.shape === "circle") {
                        ctx.beginPath();
                        ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
                        ctx.fill();
                    } else {
                        ctx.scale(1, Math.max(0.3, Math.abs(tumble)));
                        ctx.beginPath();
                        ctx.moveTo(0, -p.w * 0.55);
                        ctx.lineTo(p.w * 0.48, 0);
                        ctx.lineTo(0, p.w * 0.55);
                        ctx.lineTo(-p.w * 0.48, 0);
                        ctx.closePath();
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

            if (alive > 0) {
                confettiRafId = requestAnimationFrame(frame);
            } else {
                ctx.clearRect(0, 0, width, height);
                canvas.style.display = "none";
                confettiRafId = null;
            }
        }

        confettiRafId = requestAnimationFrame(frame);
    }

    /* =================================================================
       DUAL-EDGE "TAP PILL GLIDE" SPRING ENGINE
       ================================================================= */
    function createSlidingPill(railEl, indicatorEl, hoverEl) {
        let initialized = false;
        let curL = 0, curR = 0, velL = 0, velR = 0, targetL = 0, targetR = 0, startW = 0;
        let movingRight = true, moveStart = 0, lastFrame = 0, rafId = null;

        const LEAD_K = 480, LEAD_D = 32, TRAIL_K = 220, TRAIL_D = 23, TRAIL_DELAY = 85;

        function paint(l, r, scaleY = 1) {
            const width = Math.max(24, r - l);
            indicatorEl.style.width = `${width.toFixed(2)}px`;
            indicatorEl.style.transform = `translate3d(${l.toFixed(2)}px, 0, 0) scaleY(${scaleY.toFixed(4)})`;
        }

        function tick(now) {
            const dt = Math.min(0.032, Math.max(0.001, (now - lastFrame) / 1000));
            lastFrame = now;
            const elapsed = now - moveStart;

            const stepL = !movingRight || elapsed >= TRAIL_DELAY;
            const stepR = movingRight || elapsed >= TRAIL_DELAY;

            if (stepL) {
                const k = movingRight ? TRAIL_K : LEAD_K;
                const d = movingRight ? TRAIL_D : LEAD_D;
                velL += ((targetL - curL) * k - velL * d) * dt;
                curL += velL * dt;
            }
            if (stepR) {
                const k = movingRight ? LEAD_K : TRAIL_K;
                const d = movingRight ? LEAD_D : TRAIL_D;
                velR += ((targetR - curR) * k - velR * d) * dt;
                curR += velR * dt;
            }

            const safeR = Math.max(curL + 24, curR);
            const restW = Math.max(startW, targetR - targetL);
            const stretch = Math.max(0, (safeR - curL - restW) / 200);
            const scaleY = Math.max(0.91, 1 - stretch * 0.095);
            paint(curL, safeR, scaleY);

            if (elapsed >= TRAIL_DELAY && Math.abs(targetL - curL) < 0.15 && Math.abs(targetR - curR) < 0.15 && Math.abs(velL) < 0.6 && Math.abs(velR) < 0.6) {
                curL = targetL; curR = targetR; velL = 0; velR = 0;
                paint(curL, curR, 1);
                rafId = null;
                return;
            }
            rafId = requestAnimationFrame(tick);
        }

        function positionTo(btn, animate = true) {
            if (!btn || !railEl || !indicatorEl) return;
            const nextL = btn.offsetLeft;
            const nextR = nextL + btn.offsetWidth;

            if (!animate || !initialized) {
                if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
                curL = targetL = nextL; curR = targetR = nextR; velL = 0; velR = 0;
                paint(curL, curR, 1);
                initialized = true;
                return;
            }
            if (Math.abs(nextL - targetL) < 0.5 && Math.abs(nextR - targetR) < 0.5) return;

            movingRight = (nextL + nextR) >= (curL + curR);
            startW = Math.max(24, curR - curL);
            targetL = nextL; targetR = nextR;
            moveStart = performance.now();
            lastFrame = moveStart;

            indicatorEl.classList.remove("is-gliding");
            void indicatorEl.offsetWidth;
            indicatorEl.classList.add("is-gliding");
            if (!rafId) rafId = requestAnimationFrame(tick);
        }

        if (hoverEl) {
            railEl.addEventListener("pointermove", (e) => {
                const btn = e.target.closest("button");
                if (!btn || !railEl.contains(btn)) return;
                hoverEl.style.width = `${btn.offsetWidth}px`;
                hoverEl.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
                hoverEl.style.opacity = btn.classList.contains("active") ? "0" : "1";
            });
            railEl.addEventListener("pointerleave", () => { hoverEl.style.opacity = "0"; });
        }

        new ResizeObserver(() => {
            const activeBtn = railEl.querySelector("button.active");
            if (activeBtn) positionTo(activeBtn, false);
        }).observe(railEl);

        return { positionTo };
    }

    const primaryRail = document.getElementById("primaryPillRail");
    const primaryPill = createSlidingPill(
        primaryRail,
        document.getElementById("primaryActivePill"),
        document.getElementById("primaryHoverPill")
    );
    const workshopRail = document.getElementById("workshopPillRail");
    const workshopPill = createSlidingPill(
        workshopRail,
        document.getElementById("workshopActivePill"),
        null
    );
    const loreRail = document.getElementById("loreFilterGroup");
    const lorePill = createSlidingPill(
        loreRail,
        document.getElementById("loreActivePill"),
        document.getElementById("loreHoverPill")
    );

    /* =================================================================
       ACTIVE QUEUE COMPUTATIONS (Static Goal - Completed = Remaining)
       Checking items off keeps Calculator goals intact while subtracting
       completed crafts from remaining time & Materials Dock totals.
       ================================================================= */
    function computeActiveQueue() {
        const totals = {};
        const durations = [];
        let remainingCount = 0;
        let doneCount = 0;
        let totalGoal = 0;

        allItems.forEach(item => {
            const goal = Math.max(0, state.quantities[item.id] || 0);
            const done = Math.min(goal, Math.max(0, state.completed[item.id] || 0));
            const rem = Math.max(0, goal - done);

            totalGoal += goal;
            doneCount += done;
            remainingCount += rem;

            if (rem > 0) {
                if (item.mats) {
                    Object.entries(item.mats).forEach(([mat, count]) => {
                        totals[mat] = (totals[mat] || 0) + count * rem;
                    });
                }
                for (let i = 0; i < rem; i++) durations.push(item.timeMinutes || 0);
            }
        });

        durations.sort((a, b) => b - a);
        const slots = new Array(CRAFT_SLOTS).fill(0);
        durations.forEach(d => {
            let minIdx = 0;
            for (let i = 1; i < CRAFT_SLOTS; i++) {
                if (slots[i] < slots[minIdx]) minIdx = i;
            }
            slots[minIdx] += d;
        });

        return {
            totals,
            parallelMins: Math.max(...slots, 0),
            remainingCount,
            doneCount,
            totalGoal
        };
    }

    function updateCountdown() {
        const pill = document.getElementById("eventCountdownPill");
        const txt = document.getElementById("eventCountdown");
        const archived = typeof isArchivedEvent === "function" && isArchivedEvent(activeEvent);
        pill.classList.toggle("is-archived", archived);
        if (archived) {
            pill.classList.remove("ending-soon");
            txt.textContent = activeEvent.eventPeriod ? `Archived · ${activeEvent.eventPeriod}` : "Archived Event";
            pill.title = `${activeEvent.name} (${activeEvent.eventPeriod || "Archived Event"})`;
            return;
        }
        if (!activeEvent.endUtcISO) {
            pill.classList.remove("ending-soon");
            txt.textContent = activeEvent.statusLabel || "Seasonal Workshop";
            return;
        }
        const endDate = new Date(activeEvent.endUtcISO);
        const diffMs = endDate.getTime() - Date.now();
        pill.title = `Ends ${endDate.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} (local time)`;
        if (diffMs <= 0) {
            txt.textContent = "Event Ended";
            pill.classList.add("ending-soon");
            return;
        }
        const days = Math.floor(diffMs / 86400000);
        const hrs = Math.floor((diffMs % 86400000) / 3600000);
        const mins = Math.floor((diffMs % 3600000) / 60000);
        txt.textContent = days > 0 ? `${days}d ${hrs}h ${mins}m left` : `${hrs}h ${mins}m left`;
        pill.classList.toggle("ending-soon", days < 2);
    }

    /* =================================================================
       RENDER: FLOATING BOTTOM MATERIALS DOCK (GROUPED + OWNED STOCK)
       ================================================================= */
    let lastNavBadgeKey = null;

    let dockDrawerDirty = true;
    let lastDockQueueSnapshot = null;

    function renderDockDrawerContent(q, exceedsEvent) {
        const inner = document.getElementById("dockMaterialsInner");
        if (!inner) return;
        dockDrawerDirty = false;
        const entries = Object.entries(q.totals)
            .filter(([, count]) => count > 0)
            .map(([name, totalNeeded]) => {
                const owned = state.owned[name] || 0;
                const remaining = Math.max(0, totalNeeded - owned);
                return {
                    name, totalNeeded, owned, remaining,
                    ready: remaining === 0,
                    meta: glossaryMap.get(name) || null,
                    cat: getMaterialCategory(name)
                };
            })
            .sort((a, b) => a.cat.order - b.cat.order || b.remaining - a.remaining || b.totalNeeded - a.totalNeeded);

        if (!entries.length) {
            inner.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; padding:6px 0;">Select items on Calculator to see required materials and track what you already own.</div>`;
            return;
        }

        const hasAnyOwned = Object.values(state.owned).some(v => v > 0);
        let html = `
            <div class="dock-meta-bar">
                ${exceedsEvent
                    ? `<span class="dock-warn-text">Queue (${esc(fmtDuration(q.parallelMins))}) exceeds remaining event time</span>`
                    : `<span>Tap any material to enter what you already own</span>`
                }
                ${hasAnyOwned ? `<button type="button" class="dock-clear-owned" id="clearOwnedBtn">Clear Owned</button>` : ""}
            </div>
        `;

        const grouped = new Map();
        entries.forEach(item => {
            if (!grouped.has(item.cat.group)) grouped.set(item.cat.group, []);
            grouped.get(item.cat.group).push(item);
        });

        grouped.forEach((groupItems, groupName) => {
            const isSingle = groupItems.length === 1;
            html += `
                <div class="dock-group">
                    <div class="dock-group-label">${esc(groupName)}</div>
                    <div class="dock-mat-grid">
                        ${groupItems.map(m => `
                            <div class="dock-mat-card ${m.ready ? "is-ready" : ""} ${isSingle ? "full-row" : ""}" data-open-material="${esc(m.name)}" role="button" tabindex="0">
                                <div class="dock-mat-left">
                                    ${m.meta && m.meta.image ? `<img src="${esc(m.meta.image)}" alt="" loading="lazy">` : ""}
                                    <div style="min-width:0;">
                                        <div class="dock-mat-name" title="${esc(getMatName(m.name))}">${esc(getMatName(m.name))}</div>
                                        <div class="dock-mat-sub tabular" style="color:${m.owned > 0 ? "var(--text-muted)" : m.cat.color};">
                                            ${m.owned > 0 ? `Have ${m.owned.toLocaleString()} / ${m.totalNeeded.toLocaleString()}` : esc(m.cat.badge)}
                                        </div>
                                    </div>
                                </div>
                                <span class="dock-mat-qty tabular">${m.ready ? "✓ Ready" : m.remaining.toLocaleString()}</span>
                            </div>
                        `).join("")}
                    </div>
                </div>
            `;
        });

        inner.innerHTML = html;
    }

    function renderDockAndBadge() {
        const q = computeActiveQueue();

        const badge = document.getElementById("navChecklistCount");
        const nextBadgeKey = q.remainingCount > 0 ? String(q.remainingCount) : "";
        badge.textContent = String(q.remainingCount);
        badge.style.display = q.remainingCount > 0 ? "inline-flex" : "none";

        const remEventMins = getEventRemainingMinutes();
        const exceedsEvent = remEventMins !== null && remEventMins > 0 && q.parallelMins > remEventMins;

        const dockEl = document.getElementById("materialsDock");
        const timeStat = document.getElementById("dockTimeStat");
        dockEl.classList.toggle("time-warning", exceedsEvent);
        timeStat.classList.toggle("warn", exceedsEvent);
        document.getElementById("dockParallelTime").textContent = fmtDuration(q.parallelMins);
        document.getElementById("dockRemainingCount").textContent = `${q.remainingCount} ${q.remainingCount === 1 ? "Item" : "Items"}`;

        // Glanceable Event Currency Pill (in-place DOM update so the icon never reloads/flickers)
        const currEl = document.getElementById("dockCurrencyPill");
        const currName = activeEvent.eventCurrency;
        const totalCurr = q.totals[currName] || 0;
        if (totalCurr > 0) {
            const ownedCurr = state.owned[currName] || 0;
            const remCurr = Math.max(0, totalCurr - ownedCurr);
            const meta = glossaryMap.get(currName);
            const imgSrc = meta && meta.image ? meta.image : "";
            currEl.classList.toggle("is-ready", remCurr === 0);
            let imgEl = currEl.querySelector("img");
            let spanEl = currEl.querySelector("span");
            if (imgSrc) {
                if (!imgEl) {
                    imgEl = document.createElement("img");
                    imgEl.alt = "";
                    currEl.prepend(imgEl);
                }
                if (imgEl.getAttribute("src") !== imgSrc) imgEl.src = imgSrc;
            } else if (imgEl) {
                imgEl.remove();
            }
            if (!spanEl) {
                spanEl = document.createElement("span");
                currEl.appendChild(spanEl);
            }
            spanEl.textContent = remCurr === 0 ? "✓ 0" : remCurr.toLocaleString();
            currEl.title = `${getMatName(currName)}: ${remCurr.toLocaleString()} remaining (Need ${totalCurr.toLocaleString()}, Have ${ownedCurr.toLocaleString()})`;
            currEl.style.display = "inline-flex";
        } else {
            currEl.style.display = "none";
        }

        // Only rebuild hidden dock drawer cards when open (prevents 25+ hidden image reloads on every +/- tap)
        lastDockQueueSnapshot = { q, exceedsEvent };
        if (dockEl.classList.contains("open")) {
            renderDockDrawerContent(q, exceedsEvent);
        } else {
            dockDrawerDirty = true;
        }

        if (nextBadgeKey !== lastNavBadgeKey) {
            lastNavBadgeKey = nextBadgeKey;
            requestAnimationFrame(() => {
                const activeBtn = primaryRail.querySelector(".pill-nav-btn.active");
                if (activeBtn) primaryPill.positionTo(activeBtn, false);
            });
        }
    }

    /* =================================================================
       RENDER: CALCULATOR TAB (Cross-Workshop Search)
       ================================================================= */
    function renderCalculator() {
        const qText = state.search.trim().toLowerCase();
        const isCrossSearch = qText.length > 0;
        let list = isCrossSearch
            ? [...allItems]
            : (state.category === "furniture" ? [...dataset.items] : [...dataset.pets]);

        if (isCrossSearch) {
            list = list.filter(it =>
                it.name.toLowerCase().includes(qText) ||
                getItemName(it).toLowerCase().includes(qText) ||
                Object.keys(it.mats || {}).some(m => m.toLowerCase().includes(qText) || getMatName(m).toLowerCase().includes(qText))
            );
        }
        if (state.selectedOnly) {
            list = list.filter(it => (state.quantities[it.id] || 0) > 0);
        }
        if (state.sort === "longest") list.sort((a, b) => (b.timeMinutes || 0) - (a.timeMinutes || 0));
        if (state.sort === "shortest") list.sort((a, b) => (a.timeMinutes || 0) - (b.timeMinutes || 0));
        if (state.sort === "keys") {
            list.sort((a, b) => ((b.mats && b.mats[activeEvent.eventCurrency]) || 0) - ((a.mats && a.mats[activeEvent.eventCurrency]) || 0));
        }

        const grid = document.getElementById("calculatorGrid");
        if (!list.length) {
            grid.innerHTML = `<div class="section-card" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">${state.selectedOnly ? "No queued items match your filter yet. Toggle Selected off to browse all crafts." : "No matching crafts found across any workshop."}</div>`;
            return;
        }

        const bannerHtml = isCrossSearch
            ? `<div class="search-scope-banner"><span>Searching <strong>all workshops</strong> for "${esc(state.search.trim())}"</span><span class="tabular"><strong>${list.length}</strong> ${list.length === 1 ? "match" : "matches"}</span></div>`
            : "";

        const currencyShort = activeEvent.eventCurrencyShort || "Keys";
        grid.innerHTML = bannerHtml + list.map(item => {
            const goal = state.quantities[item.id] || 0;
            const done = Math.min(goal, state.completed[item.id] || 0);
            const allDone = goal > 0 && done >= goal;
            const keys = (item.mats && item.mats[activeEvent.eventCurrency]) || 0;
            const otherMats = Object.entries(item.mats || {}).filter(([m]) => m !== activeEvent.eventCurrency);
            const wsName = item.type === "pet" ? activeEvent.petWorkshopTitle : activeEvent.workshopTitle;

            return `
                <article class="craft-card ${goal > 0 ? "has-qty" : ""} ${allDone ? "is-all-crafted" : ""} ${item.type === "pet" ? "is-pet" : ""}" data-id="${esc(item.id)}">
                    <div class="craft-stage" data-inspect-item="${esc(item.id)}">
                        <div class="craft-stage-badges">
                            <span class="meta-tag stage-pill tabular">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>
                                ${esc(fmtDuration(item.timeMinutes))}
                            </span>
                            <span class="meta-tag key-tag stage-pill tabular">${keys.toLocaleString()} ${esc(currencyShort)}</span>
                        </div>
                        <img class="craft-stage-img" src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" decoding="async">
                    </div>

                    <div class="craft-body">
                        ${isCrossSearch ? `<span class="craft-workshop-tag">${esc(wsName)}</span>` : ""}
                        <h3 class="craft-name" data-inspect-item="${esc(item.id)}">${esc(getItemName(item))}</h3>
                        <div class="mat-preview-row">
                            ${otherMats.map(([mName, mAmt]) => {
                                const g = glossaryMap.get(mName);
                                const mLabel = getMatName(mName);
                                return `
                                    <span class="mat-mini-chip tabular" data-open-material="${esc(mName)}" title="Tap to track owned ${esc(mLabel)}">
                                        ${g && g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy" decoding="async">` : ""}
                                        <span>${esc(mLabel)}</span>
                                        <strong style="color:var(--text-primary);">×${mAmt}</strong>
                                    </span>
                                `;
                            }).join("")}
                        </div>
                    </div>

                    <div class="craft-footer">
                        <div class="craft-footer-left">
                            <button type="button" class="info-icon-btn" data-inspect-item="${esc(item.id)}" aria-label="View details for ${esc(item.name)}" title="Details &amp; recipe">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="12" y1="16" x2="12" y2="12"></line>
                                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                                </svg>
                            </button>
                            ${done > 0 ? `<span class="crafted-status-pill tabular">${allDone ? "✓ Done" : `${done}/${goal} done`}</span>` : ""}
                        </div>
                        <div class="qty-stepper" role="group" aria-label="Goal quantity for ${esc(item.name)}">
                            <button type="button" class="step-btn" data-step="-1" data-item="${esc(item.id)}" aria-label="Decrease ${esc(item.name)}">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                            </button>
                            <input type="number" min="0" inputmode="numeric" class="qty-input tabular" data-qty-input="${esc(item.id)}" value="${goal}" aria-label="Goal quantity for ${esc(item.name)}">
                            <button type="button" class="step-btn plus" data-step="1" data-item="${esc(item.id)}" aria-label="Increase ${esc(item.name)}">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                            </button>
                        </div>
                    </div>
                </article>
            `;
        }).join("");
        clearMobileScrollSheen();
        requestAnimationFrame(updateMobileScrollSheen);
    }

    function updateCalculatorCardEl(card) {
        if (!card) return;
        const id = card.dataset.id;
        const goal = state.quantities[id] || 0;
        const done = Math.min(goal, state.completed[id] || 0);
        const allDone = goal > 0 && done >= goal;

        card.classList.toggle("has-qty", goal > 0);
        card.classList.toggle("is-all-crafted", allDone);

        const input = card.querySelector(".qty-input");
        if (input && input.value !== String(goal)) {
            input.value = String(goal);
        }

        const footerLeft = card.querySelector(".craft-footer-left");
        if (footerLeft) {
            let pill = footerLeft.querySelector(".crafted-status-pill");
            if (done > 0) {
                if (!pill) {
                    pill = document.createElement("span");
                    pill.className = "crafted-status-pill tabular";
                    footerLeft.appendChild(pill);
                }
                pill.textContent = allDone ? "✓ Done" : `${done}/${goal} done`;
            } else if (pill) {
                pill.remove();
            }
        }
    }

    function updateCalculatorInPlace(changedItemId) {
        const grid = document.getElementById("calculatorGrid");
        if (!grid) return;

        // When filtering by Selected Only, adding/removing a 0<->1 item changes card membership
        if (state.selectedOnly) {
            if (changedItemId) {
                const card = Array.from(grid.querySelectorAll(".craft-card")).find(c => c.dataset.id === changedItemId);
                const goal = state.quantities[changedItemId] || 0;
                if (card && goal > 0) {
                    updateCalculatorCardEl(card);
                    return;
                }
            }
            renderCalculator();
            return;
        }

        const cards = grid.querySelectorAll(".craft-card");
        if (!cards.length) {
            renderCalculator();
            return;
        }

        if (changedItemId) {
            for (const card of cards) {
                if (card.dataset.id === changedItemId) {
                    updateCalculatorCardEl(card);
                    return;
                }
            }
            return;
        }

        cards.forEach(updateCalculatorCardEl);
    }

    /* =================================================================
       RENDER: CHECKLIST TAB (Static Goal + True In-Place #8 Checkmark Draw)
       Items stay in their workshop section so the circular progress ring
       sweeps smoothly closed in place and draws the emerald tick!
       ================================================================= */
    const CHECK_CIRC = 87.96;

    function updateChecklistProgressHeader() {
        const q = computeActiveQueue();
        const progressCard = document.getElementById("checklistProgressCard");

        if (q.totalGoal === 0) {
            progressCard.style.display = "none";
            hasCelebratedCompletion = false;
            return;
        }

        progressCard.style.display = "block";
        const pct = Math.round((q.doneCount / q.totalGoal) * 100);
        const complete = pct === 100;
        progressCard.classList.toggle("goal-completed", complete);
        document.getElementById("progressRatioText").textContent = `${q.doneCount} / ${q.totalGoal} crafted`;
        document.getElementById("progressPctText").textContent = complete ? "100% Complete" : `${pct}%`;
        document.getElementById("progressBarFill").style.width = `${pct}%`;
        document.getElementById("progressBarTrack").setAttribute("aria-valuenow", String(pct));

        const badge = document.getElementById("allDoneCheckBadge");
        badge.style.display = complete ? "inline-flex" : "none";
        if (complete) {
            if (!badge.classList.contains("is-checked")) {
                badge.classList.remove("just-completed");
                void badge.offsetWidth;
                badge.classList.add("is-checked", "just-completed");
            }
            if (!hasCelebratedCompletion && state.tab === "checklist") {
                hasCelebratedCompletion = true;
                launchConfetti();
            }
        } else {
            hasCelebratedCompletion = false;
            badge.classList.remove("is-checked", "just-completed");
        }
    }

    function renderChecklist() {
        updateChecklistProgressHeader();

        const container = document.getElementById("checklistSections");
        const planned = allItems.filter(it => (state.quantities[it.id] || 0) > 0);
        if (!planned.length) {
            container.innerHTML = `<div class="section-card" style="text-align:center; color:var(--text-muted);">No active crafting plan yet. Add items on <strong>Calculator</strong> (or tap <strong>+1 All</strong>) to track your crafts here.</div>`;
            return;
        }

        let html = "";
        const buildSection = (list, heading, accentColor, sectionKey) => {
            const items = list.filter(it => (state.quantities[it.id] || 0) > 0);
            if (!items.length) return;
            const doneSum = items.reduce((s, i) => s + Math.min(state.quantities[i.id] || 0, state.completed[i.id] || 0), 0);
            const goalSum = items.reduce((s, i) => s + (state.quantities[i.id] || 0), 0);

            html += `
                <div class="section-card" data-section-key="${sectionKey}">
                    <button type="button" class="checklist-group-toggle" data-collapse-section>
                        <span class="section-title" style="color:${accentColor};">${esc(heading)} <span class="tabular" data-section-count="${sectionKey}" style="font-size:0.82rem; color:var(--text-muted); font-weight:600;">(${doneSum}/${goalSum} done)</span></span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                    </button>
                    <div class="checklist-list">
                        ${items.map(item => {
                            const goal = state.quantities[item.id] || 0;
                            const done = Math.min(goal, state.completed[item.id] || 0);
                            const complete = goal > 0 && done >= goal;
                            const offset = CHECK_CIRC * (1 - done / goal);
                            return `
                                <div class="checklist-row ${complete ? "is-complete" : ""} ${goal > 1 ? "is-multi" : ""}" data-check-item="${esc(item.id)}" role="button" tabindex="0" aria-pressed="${complete}" aria-label="${esc(item.name)}: ${done} of ${goal} crafted">
                                    <div class="checklist-left">
                                        <span class="checklist-thumb" data-inspect-item="${esc(item.id)}" title="Inspect ${esc(item.name)} recipe">
                                            <img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" decoding="async">
                                        </span>
                                        <div>
                                            <div class="checklist-name">${esc(getItemName(item))}</div>
                                            <div class="checklist-sub tabular" data-row-sub="${esc(item.id)}">
                                                ${goal > 1 ? `${done} of ${goal} crafted · ` : (complete ? "Crafted · " : "")}${esc(fmtDuration(item.timeMinutes))}${complete && goal > 1 ? " · Tap ✓ to step back" : ""}
                                            </div>
                                        </div>
                                    </div>
                                    <button type="button" class="check-draw-btn ${complete ? "is-checked" : ""}" data-check-item="${esc(item.id)}" aria-label="${complete ? (goal > 1 ? `Step back ${esc(item.name)} to ${goal - 1} of ${goal}` : `Uncheck ${esc(item.name)}`) : `Check off ${esc(item.name)}`}">
                                        <span class="check-frac-label tabular" data-row-frac="${esc(item.id)}" style="${!complete && goal > 1 && done > 0 ? "" : "opacity:0;"}">${done}/${goal}</span>
                                        <svg class="check-draw-svg" viewBox="0 0 36 36" aria-hidden="true">
                                            <circle class="check-ring-track" cx="18" cy="18" r="14"></circle>
                                            <circle class="check-ring-fill" cx="18" cy="18" r="14" style="stroke-dashoffset:${offset.toFixed(2)};"></circle>
                                            <path class="check-tick-path" d="M11.5 18.5 L16 23 L25 13.5"></path>
                                        </svg>
                                    </button>
                                </div>
                            `;
                        }).join("")}
                    </div>
                </div>
            `;
        };

        buildSection(dataset.items, activeEvent.workshopTitle, "var(--accent-gold)", "furn");
        buildSection(dataset.pets, activeEvent.petWorkshopTitle, "var(--accent-pet)", "pets");

        container.innerHTML = html;
    }

    // Live in-place DOM update for a single checklist row so the ring sweeps smoothly
    // from its previous arc (e.g. 50% -> 100% or 0% -> 100%) and draws the tick in place!
    function updateChecklistRowInPlace(itemId) {
        const item = allItems.find(i => i.id === itemId);
        const row = document.querySelector(`.checklist-row[data-check-item="${itemId}"]`);
        if (!item || !row) {
            renderChecklist();
            return;
        }

        const goal = state.quantities[itemId] || 0;
        const done = Math.min(goal, state.completed[itemId] || 0);
        const complete = goal > 0 && done >= goal;
        const offset = goal > 0 ? CHECK_CIRC * (1 - done / goal) : CHECK_CIRC;

        row.classList.toggle("is-complete", complete);
        row.classList.toggle("is-multi", goal > 1);
        row.setAttribute("aria-pressed", String(complete));
        row.setAttribute("aria-label", `${item.name}: ${done} of ${goal} crafted`);

        const subEl = row.querySelector(`[data-row-sub="${itemId}"]`);
        if (subEl) {
            subEl.textContent = `${goal > 1 ? `${done} of ${goal} crafted · ` : (complete ? "Crafted · " : "")}${fmtDuration(item.timeMinutes)}${complete && goal > 1 ? " · Tap ✓ to step back" : ""}`;
        }

        const fracEl = row.querySelector(`[data-row-frac="${itemId}"]`);
        if (fracEl) {
            fracEl.textContent = `${done}/${goal}`;
            fracEl.style.opacity = (!complete && goal > 1 && done > 0) ? "1" : "0";
        }

        const btn = row.querySelector(".check-draw-btn");
        const ring = row.querySelector(".check-ring-fill");
        if (ring) {
            ring.style.strokeDashoffset = offset.toFixed(2);
        }
        if (btn) {
            btn.classList.toggle("is-checked", complete);
            btn.classList.remove("just-completed");
            if (complete) {
                void btn.offsetWidth;
                btn.classList.add("just-completed");
            }
        }

        // Update section header counter cleanly without rebuilding rows
        const updateSecCount = (list, key) => {
            const el = document.querySelector(`[data-section-count="${key}"]`);
            if (!el) return;
            const items = list.filter(it => (state.quantities[it.id] || 0) > 0);
            const d = items.reduce((s, i) => s + Math.min(state.quantities[i.id] || 0, state.completed[i.id] || 0), 0);
            const g = items.reduce((s, i) => s + (state.quantities[i.id] || 0), 0);
            el.textContent = `(${d}/${g} done)`;
        };
        updateSecCount(dataset.items, "furn");
        updateSecCount(dataset.pets, "pets");

        updateChecklistProgressHeader();
    }

    /* =================================================================
       RENDER: EVENT SUMMARY TAB (Forward-Looking Queue + Completed Stats)
       ================================================================= */
    function renderStats() {
        const q = computeActiveQueue();
        let totalItems = 0, totalFurn = 0, totalPets = 0, totalTime = 0;
        let goalFurn = 0, goalPets = 0, uniqueFurnCrafted = 0;
        const craftsList = [];
        const spentMap = {};

        allItems.forEach(item => {
            const goal = Math.max(0, state.quantities[item.id] || 0);
            const count = Math.min(goal, Math.max(0, state.completed[item.id] || 0));
            const isPet = item.type === "pet";

            if (isPet) goalPets += goal;
            else goalFurn += goal;

            if (count <= 0) return;
            totalItems += count;
            totalTime += (item.timeMinutes || 0) * count;
            if (isPet) totalPets += count;
            else {
                totalFurn += count;
                uniqueFurnCrafted += 1;
            }

            craftsList.push({ name: item.name, count, image: item.image });
            if (item.mats) {
                Object.entries(item.mats).forEach(([mat, qty]) => {
                    spentMap[mat] = (spentMap[mat] || 0) + qty * count;
                });
            }
        });

        const totalUniqueFurn = dataset.items.length;
        const uniqueFurnLeft = Math.max(0, totalUniqueFurn - uniqueFurnCrafted);

        const pct = q.totalGoal > 0 ? Math.round((q.doneCount / q.totalGoal) * 100) : 0;
        const remEventMins = getEventRemainingMinutes();
        const exceedsEvent = remEventMins !== null && remEventMins > 0 && q.parallelMins > remEventMins;
        let deadlineSub = "No plan yet";
        let deadlineColor = "var(--text-primary)";
        if (q.parallelMins > 0) {
            if (remEventMins === null) {
                deadlineSub = "Parallel estimate";
            } else if (remEventMins <= 0) {
                deadlineSub = "Event ended";
                deadlineColor = "var(--accent-danger)";
            } else if (exceedsEvent) {
                deadlineSub = "Over deadline";
                deadlineColor = "var(--accent-warn)";
            } else {
                deadlineSub = "On track";
                deadlineColor = "var(--accent-mint)";
            }
        } else if (q.totalGoal > 0) {
            deadlineSub = "All crafted!";
            deadlineColor = "var(--accent-mint)";
        }

        const currName = activeEvent.eventCurrency;
        const totalCurrNeed = q.totals[currName] || 0;
        const ownedCurr = state.owned[currName] || 0;
        const remCurr = Math.max(0, totalCurrNeed - ownedCurr);
        const currReady = totalCurrNeed > 0 && remCurr === 0;

        document.getElementById("statsKpiGrid").innerHTML = `
            <div class="kpi-card">
                <div class="kpi-label">Furniture Collected</div>
                <div class="kpi-num tabular" style="color:${uniqueFurnLeft === 0 && totalUniqueFurn > 0 ? "var(--accent-mint)" : "var(--accent-gold)"};">${uniqueFurnCrafted} / ${totalUniqueFurn}</div>
                <div class="kpi-sub tabular">${uniqueFurnLeft === 0 && totalUniqueFurn > 0 ? "✓ Full set crafted!" : `${uniqueFurnLeft} left to craft`}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">Craft Time Left</div>
                <div class="kpi-num tabular" style="color:${deadlineColor};">${esc(fmtDuration(q.parallelMins))}</div>
                <div class="kpi-sub tabular">${esc(deadlineSub)}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">Total Crafted</div>
                <div class="kpi-num tabular" style="color:var(--accent-mint);">${totalItems.toLocaleString()}</div>
                <div class="kpi-sub tabular">${totalTime > 0 ? `${esc(fmtDuration(totalTime))} completed` : "Check off items on Checklist"}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">${esc(activeEvent.eventCurrencyShort || "Keys")} Needed</div>
                <div class="kpi-num tabular" style="color:${currReady ? "var(--accent-mint)" : "var(--accent-gold)"};">${currReady ? "✓ Ready" : remCurr.toLocaleString()}</div>
                <div class="kpi-sub tabular">${ownedCurr > 0 ? `${ownedCurr.toLocaleString()} owned in bag` : "Remaining for your plan"}</div>
            </div>
        `;

        // Forward-looking remaining materials needed (after Owned in Bag, clickable!)
        const bottlenecks = Object.entries(q.totals)
            .filter(([name, need]) => name !== currName && need > 0)
            .map(([name, need]) => {
                const owned = state.owned[name] || 0;
                const remaining = Math.max(0, need - owned);
                return { name, need, owned, remaining, image: (glossaryMap.get(name) || {}).image };
            })
            .filter(m => m.remaining > 0)
            .sort((a, b) => b.remaining - a.remaining)
            .slice(0, 8);

        craftsList.sort((a, b) => b.count - a.count);
        const sortedSpent = Object.entries(spentMap)
            .map(([name, count]) => ({ name, count, image: (glossaryMap.get(name) || {}).image }))
            .sort((a, b) => b.count - a.count);

        const collectionCard = `
            <div class="section-card" style="margin-bottom:0;">
                <div class="collection-card-head">
                    <h3 class="section-title">Event Collection</h3>
                    <span class="collection-count-pill tabular ${uniqueFurnLeft === 0 && totalUniqueFurn > 0 ? "is-full" : ""}">${uniqueFurnLeft === 0 && totalUniqueFurn > 0 ? "✓ " : ""}${uniqueFurnCrafted} / ${totalUniqueFurn}</span>
                </div>
                <div class="collection-stamp-grid">
                    ${dataset.items.map(item => {
                        const goal = Math.max(0, state.quantities[item.id] || 0);
                        const done = Math.min(goal, Math.max(0, state.completed[item.id] || 0));
                        const collected = done > 0;
                        const planned = !collected && goal > 0;
                        const statusNote = collected
                            ? `${item.name} — Crafted (${done})`
                            : (planned ? `${item.name} — In your plan (tap to inspect)` : `${item.name} — Not crafted yet (tap to inspect or add)`);
                        return `
                            <button type="button" class="collection-stamp ${collected ? "is-collected" : (planned ? "is-planned" : "")}" data-inspect-item="${esc(item.id)}" title="${esc(statusNote)}" aria-label="${esc(statusNote)}">
                                <img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" decoding="async">
                                ${collected ? `<span class="collection-check-dot" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></span>` : ""}
                            </button>
                        `;
                    }).join("")}
                </div>
            </div>
        `;

        const bottlenecksCard = `
            <div class="section-card" style="margin-bottom:0;">
                <h3 class="section-title" style="margin-bottom:10px;">Materials Needed</h3>
                ${bottlenecks.length ? bottlenecks.map(m => `
                    <div class="stat-list-row is-clickable" data-open-material="${esc(m.name)}" role="button" tabindex="0" title="Tap to update owned ${esc(getMatName(m.name))}">
                        <span class="stat-list-left">
                            ${m.image ? `<img src="${esc(m.image)}" alt="" loading="lazy">` : ""}
                            <span>${esc(getMatName(m.name))}</span>
                        </span>
                        <span class="stat-list-val tabular" style="color:var(--accent-gold);">${m.remaining.toLocaleString()}</span>
                    </div>
                `).join("") : `<div style="color:var(--text-muted); font-size:0.84rem; padding:6px 0;">${q.totalGoal > 0 ? "All materials in your plan are ready!" : "Add items on Calculator to see required materials."}</div>`}
            </div>
        `;

        const buildCard = (title, rows, emptyMsg) => `
            <div class="section-card" style="margin-bottom:0;">
                <h3 class="section-title" style="margin-bottom:10px;">${esc(title)}</h3>
                ${rows.length ? rows.map(r => `
                    <div class="stat-list-row">
                        <span class="stat-list-left">
                            ${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy">` : ""}
                            <span>${esc(r.name)}</span>
                        </span>
                        <span class="stat-list-val tabular">${r.count.toLocaleString()}</span>
                    </div>
                `).join("") : `<div style="color:var(--text-muted); font-size:0.84rem; padding:6px 0;">${esc(emptyMsg)}</div>`}
            </div>
        `;

        document.getElementById("statsCardsGrid").innerHTML =
            collectionCard +
            bottlenecksCard +
            buildCard("Crafted So Far", craftsList, "Check off items on Checklist as you finish crafting them.") +
            buildCard("Materials Used", sortedSpent, "Resources spent on completed crafts appear here.");
    }

    /* =================================================================
       RENDER: MATERIALS & LORE (Full Event Collection + Crafting Index)
       ================================================================= */
    function getCollectionMeta(colKey) {
        const custom = (activeEvent.collectionMeta && activeEvent.collectionMeta[colKey]) || {};
        const fallback = DEFAULT_COLLECTION_META[colKey] || {
            pill: colKey.charAt(0).toUpperCase() + colKey.slice(1),
            heading: `${colKey.charAt(0).toUpperCase() + colKey.slice(1)} Collection`,
            accent: "var(--accent-gold)"
        };
        return { ...fallback, ...custom };
    }

    function getEventCollectionKeys() {
        const seen = [];
        dataset.glossary.forEach(entry => {
            const col = entry && entry.collection;
            if (!col || col === "currency" || col === "material") return;
            if (!seen.includes(col)) seen.push(col);
        });
        return seen;
    }

    function renderLoreFilterPills() {
        const colKeys = getEventCollectionKeys();
        const filters = [{ key: "all", label: "All" }];

        if (colKeys.length > 0) {
            filters.push({ key: "crafting_mats", label: "Crafting Mats" });
            colKeys.forEach(colKey => {
                const meta = getCollectionMeta(colKey);
                filters.push({ key: `col_${colKey}`, label: meta.pill });
            });
        } else {
            filters.push({ key: "ev_mats", label: "Event Materials" });
            filters.push({ key: "core_used", label: "Core Materials" });
        }

        if (dataset.items.length > 0) {
            filters.push({ key: "ev_furn", label: `${activeEvent.shortName || activeEvent.workshopTitle} Lore` });
        }
        if (dataset.pets.length > 0) {
            filters.push({ key: "ev_pets", label: activeEvent.petWorkshopTitle || "Pet Workshop" });
        }

        if (!filters.some(f => f.key === state.loreFilter)) {
            state.loreFilter = "all";
        }

        loreRail.querySelectorAll("[data-lore-filter]").forEach(b => b.remove());
        filters.forEach(f => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", "tab");
            const active = state.loreFilter === f.key;
            btn.setAttribute("aria-selected", String(active));
            btn.className = `sub-pill-btn${active ? " active" : ""}`;
            btn.dataset.loreFilter = f.key;
            btn.textContent = f.label;
            loreRail.appendChild(btn);
        });

        requestAnimationFrame(() => {
            const activeBtn = loreRail.querySelector(".sub-pill-btn.active");
            if (activeBtn) lorePill.positionTo(activeBtn, false);
        });
    }

    function renderLore() {
        const eventGlossaryNames = new Set(dataset.glossary.map(g => g.name));
        const usedCore = (typeof coreGlossary !== "undefined" ? coreGlossary : []).filter(
            c => usedMaterialNames.has(c.name) && !eventGlossaryNames.has(c.name)
        );
        const colKeys = getEventCollectionKeys();

        let sections = [];
        if (state.loreFilter === "crafting_mats") {
            const craftingEventMats = dataset.glossary.filter(
                g => usedMaterialNames.has(g.name) || g.collection === "currency"
            );
            sections = [
                { key: "crafting_ev", title: "Event Crafting Materials", color: "var(--accent-gold)", list: craftingEventMats, isCraft: false, showCraftTag: false },
                { key: "core_used", title: "Core Materials Used in This Event", color: "var(--accent-mint)", list: usedCore, isCraft: false, showCraftTag: false }
            ];
        } else if (colKeys.length > 0) {
            const currencyAndGeneral = dataset.glossary.filter(
                g => !g.collection || g.collection === "currency" || g.collection === "material"
            );
            const allSections = [];
            if (currencyAndGeneral.length > 0) {
                allSections.push({
                    key: "ev_currency",
                    title: currencyAndGeneral.length === 1 && currencyAndGeneral[0].collection === "currency"
                        ? "Event Currency"
                        : "Event Currency & Materials",
                    color: "var(--accent-gold)",
                    list: currencyAndGeneral,
                    isCraft: false,
                    showCraftTag: false
                });
            }
            colKeys.forEach(colKey => {
                const meta = getCollectionMeta(colKey);
                allSections.push({
                    key: `col_${colKey}`,
                    title: meta.heading,
                    color: meta.accent || "var(--accent-gold)",
                    list: dataset.glossary.filter(g => g.collection === colKey),
                    isCraft: false,
                    isPetStyle: Boolean(meta.isPet),
                    showCraftTag: true
                });
            });
            allSections.push(
                { key: "core_used", title: "Core Materials Used in This Event", color: "var(--accent-mint)", list: usedCore, isCraft: false, showCraftTag: false },
                { key: "ev_furn", title: `${activeEvent.workshopTitle} Lore`, color: "var(--accent-gold)", list: dataset.items, isCraft: true },
                { key: "ev_pets", title: `${activeEvent.petWorkshopTitle} Lore`, color: "var(--accent-pet)", list: dataset.pets, isCraft: true, isPetStyle: true }
            );
            sections = allSections.filter(sec => state.loreFilter === "all" || state.loreFilter === sec.key);
        } else {
            sections = [
                { key: "ev_mats", title: "Event Currency & Materials", color: "var(--accent-gold)", list: dataset.glossary, isCraft: false, showCraftTag: false },
                { key: "core_used", title: "Core Materials Used in This Event", color: "var(--accent-mint)", list: usedCore, isCraft: false, showCraftTag: false },
                { key: "ev_furn", title: `${activeEvent.workshopTitle} Lore`, color: "var(--accent-gold)", list: dataset.items, isCraft: true },
                { key: "ev_pets", title: `${activeEvent.petWorkshopTitle} Lore`, color: "var(--accent-pet)", list: dataset.pets, isCraft: true, isPetStyle: true }
            ].filter(sec => state.loreFilter === "all" || state.loreFilter === sec.key);
        }

        const container = document.getElementById("loreSectionsContainer");
        container.innerHTML = sections.map(sec => {
            if (!sec.list.length) return "";
            return `
                <h2 class="lore-section-heading" style="color:${sec.color};">${esc(sec.title)} (${sec.list.length})</h2>
                <div class="lore-grid">
                    ${sec.list.map(entry => {
                        const isCraftingMat = !sec.isCraft && (usedMaterialNames.has(entry.name) || entry.name === activeEvent.eventCurrency);
                        const owned = isCraftingMat ? (state.owned[entry.name] || 0) : 0;
                        const dataAttr = sec.isCraft
                            ? `data-inspect-item="${esc(entry.id)}"`
                            : (isCraftingMat
                                ? `data-open-material="${esc(entry.name)}"`
                                : `data-inspect-collection="${esc(entry.name)}"`);
                        const pedestalPet = sec.isPetStyle || sec.key === "ev_pets" || entry.collection === "pet";
                        return `
                            <article class="lore-card" ${dataAttr} role="button" tabindex="0">
                                ${entry.image ? `<div class="lore-pedestal ${pedestalPet ? "is-pet" : ""}"><img src="${esc(entry.image)}" alt="${esc(entry.name)}" loading="lazy" decoding="async"></div>` : ""}
                                <div style="min-width:0; flex:1;">
                                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                        <div style="font-family:var(--font-display); font-weight:600; font-size:0.98rem;">${esc(sec.isCraft ? getItemName(entry) : getMatName(entry.name))}</div>
                                        ${owned > 0
                                            ? `<span class="meta-tag tabular" style="color:var(--accent-mint); background:var(--accent-mint-soft);">Own ${owned.toLocaleString()}</span>`
                                            : (sec.showCraftTag && isCraftingMat ? `<span class="lore-mat-chip">Craft Mat</span>` : "")
                                        }
                                    </div>
                                    ${entry.source ? `<span class="lore-source">${esc(entry.source)}</span>` : ""}
                                    ${entry.timeMinutes ? `<span class="lore-source tabular">${esc(fmtDuration(entry.timeMinutes))}</span>` : ""}
                                    ${entry.lore ? `<p class="lore-text">${esc(sec.isCraft ? getItemLore(entry) : getMatLore(entry))}</p>` : ""}
                                </div>
                            </article>
                        `;
                    }).join("")}
                </div>
            `;
        }).join("");
        clearMobileScrollSheen();
        requestAnimationFrame(updateMobileScrollSheen);
    }

    /* =================================================================
       INSPECTOR & OWNED-IN-BAG MODAL (Full Live Parity)
       ================================================================= */
    const scrim = document.getElementById("overlayScrim");
    const drawer = document.getElementById("sideDrawer");
    const modal = document.getElementById("itemModal");

    function closeOverlays() {
        scrim.classList.remove("open");
        drawer.classList.remove("open");
        modal.classList.remove("open", "is-summary-modal");
        inspectedItemId = null;
        inspectedMaterialName = null;
    }

    function openItemModal(itemId) {
        const item = allItems.find(i => i.id === itemId);
        if (!item) return;
        inspectedItemId = item.id;
        inspectedMaterialName = null;
        const qty = state.quantities[item.id] || 0;

        document.getElementById("modalBody").innerHTML = `
            <button type="button" class="glass-icon-btn modal-close-corner" id="modalCloseBtn" aria-label="Close modal">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
            <div class="modal-hero">
                <div class="modal-sprite-pedestal ${item.type === "pet" ? "is-pet" : ""}">
                    <img src="${esc(item.image)}" alt="${esc(item.name)}">
                </div>
                <h2 class="modal-hero-title">${esc(getItemName(item))}</h2>
                <span class="meta-tag tabular">${esc(fmtDuration(item.timeMinutes))} craft time</span>
            </div>
            ${item.lore ? `<p class="modal-lore-quote">"${esc(getItemLore(item))}"</p>` : ""}
            <div class="drawer-label" style="margin-bottom:8px;">Required Materials (Tap any to track owned stock)</div>
            <div style="display:grid; gap:7px;">
                ${Object.entries(item.mats || {}).map(([mName, amt]) => {
                    const g = glossaryMap.get(mName);
                    const cat = getMaterialCategory(mName);
                    const owned = state.owned[mName] || 0;
                    return `
                        <div class="dock-mat-card" data-open-material="${esc(mName)}" role="button" tabindex="0">
                            <div class="dock-mat-left">
                                ${g && g.image ? `<img src="${esc(g.image)}" alt="">` : ""}
                                <div style="min-width:0;">
                                    <div class="dock-mat-name">${esc(getMatName(mName))}</div>
                                    <div class="dock-mat-sub" style="color:${cat.color};">${owned > 0 ? `Owned: ${owned.toLocaleString()} · ` : ""}${esc(cat.group)}</div>
                                </div>
                            </div>
                            <span class="dock-mat-qty tabular">×${amt.toLocaleString()}</span>
                        </div>
                    `;
                }).join("")}
            </div>
            <div class="modal-control-box" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                <span style="font-size:0.86rem; font-weight:700;">Queue Quantity</span>
                <div class="qty-stepper">
                    <button type="button" class="step-btn" data-step="-1" data-item="${esc(item.id)}" aria-label="Decrease">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    </button>
                    <input type="number" min="0" inputmode="numeric" id="modalQtyInput" class="qty-input tabular" data-qty-input="${esc(item.id)}" value="${qty}">
                    <button type="button" class="step-btn plus" data-step="1" data-item="${esc(item.id)}" aria-label="Increase">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    </button>
                </div>
            </div>
        `;
        document.getElementById("modalCloseBtn").addEventListener("click", closeOverlays);
        scrim.classList.add("open");
        modal.classList.add("open");
    }

    function openCollectionModal(entryName) {
        const entry = glossaryMap.get(entryName);
        if (!entry) return;
        inspectedItemId = null;
        inspectedMaterialName = null;
        const isPet = entry.collection === "pet";
        const noteText = isPet
            ? `${activeEvent.name} Pet Collection · Hatched from event egg`
            : `${activeEvent.name} Event Collection · Not required for workshop recipes`;

        document.getElementById("modalBody").innerHTML = `
            <button type="button" class="glass-icon-btn modal-close-corner" id="modalCloseBtn" aria-label="Close modal">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
            <div class="modal-hero">
                <div class="modal-sprite-pedestal ${isPet ? "is-pet" : ""}">
                    ${entry.image ? `<img src="${esc(entry.image)}" alt="${esc(entry.name)}">` : ""}
                </div>
                <h2 class="modal-hero-title">${esc(getMatName(entry.name))}</h2>
                ${entry.source ? `<span class="lore-source" style="margin:0;">${esc(entry.source)}</span>` : ""}
            </div>
            ${entry.lore ? `<p class="modal-lore-quote">"${esc(getMatLore(entry))}"</p>` : ""}
            <div class="lore-collection-note">${esc(noteText)}</div>
        `;
        document.getElementById("modalCloseBtn").addEventListener("click", closeOverlays);
        scrim.classList.add("open");
        modal.classList.add("open");
    }

    function openMaterialModal(matName) {
        const entry = glossaryMap.get(matName) || { name: matName, source: getMaterialCategory(matName).group, lore: "" };
        inspectedMaterialName = entry.name;
        inspectedItemId = null;

        const { totals } = computeActiveQueue();
        const needed = totals[entry.name] || 0;
        const owned = state.owned[entry.name] || 0;
        const rem = Math.max(0, needed - owned);
        const isLarge = entry.name === activeEvent.eventCurrency || needed >= 100;

        const steps = isLarge ? [-500, 100, 500, 1000] : [-5, -1, 1, 5];

        document.getElementById("modalBody").innerHTML = `
            <button type="button" class="glass-icon-btn modal-close-corner" id="modalCloseBtn" aria-label="Close modal">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
            <div class="modal-hero">
                <div class="modal-sprite-pedestal">
                    ${entry.image ? `<img src="${esc(entry.image)}" alt="${esc(entry.name)}">` : ""}
                </div>
                <h2 class="modal-hero-title">${esc(getMatName(entry.name))}</h2>
                ${entry.source ? `<span class="lore-source" style="margin:0;">${esc(entry.source)}</span>` : ""}
            </div>
            ${entry.lore ? `<p class="modal-lore-quote">"${esc(getMatLore(entry))}"</p>` : ""}

            <div class="modal-control-box">
                <div style="font-size:0.86rem; font-weight:700;">Owned in Bag</div>
                <div id="modalOwnedStatus" class="tabular" style="font-size:0.78rem; color:${rem === 0 && needed > 0 ? "var(--accent-mint)" : "var(--text-muted)"}; margin-top:3px;">
                    ${needed > 0
                        ? (rem === 0 ? `✓ Ready! (Need ${needed.toLocaleString()})` : `${rem.toLocaleString()} more needed (of ${needed.toLocaleString()})`)
                        : "Not currently in your active queue"
                    }
                </div>

                <input
                    type="number"
                    inputmode="numeric"
                    min="0"
                    id="modalOwnedInput"
                    class="owned-input-field tabular"
                    placeholder="0"
                    value="${owned > 0 ? owned : ""}"
                    aria-label="Owned ${esc(entry.name)} in bag"
                >

                <div class="quick-steps-row">
                    ${steps.map(d => `
                        <button type="button" class="quick-step-chip tabular" data-owned-delta="${d}">
                            ${d > 0 ? `+${d.toLocaleString()}` : `−${Math.abs(d).toLocaleString()}`}
                        </button>
                    `).join("")}
                </div>

                ${needed > 0 ? `
                    <div class="owned-shortcuts-row">
                        <button type="button" class="shortcut-btn ready tabular" data-owned-set="${needed}">✓ Mark All Owned (${needed.toLocaleString()})</button>
                        <button type="button" class="shortcut-btn" data-owned-set="0">Clear</button>
                    </div>
                ` : ""}
            </div>
        `;

        document.getElementById("modalCloseBtn").addEventListener("click", closeOverlays);
        const ownedInput = document.getElementById("modalOwnedInput");
        ownedInput.addEventListener("input", () => setOwned(entry.name, ownedInput.value, true));
        ownedInput.addEventListener("focus", () => ownedInput.select());

        scrim.classList.add("open");
        modal.classList.add("open");
    }

    function refreshOwnedModal(matName, fromTyping) {
        if (inspectedMaterialName !== matName) return;
        const owned = state.owned[matName] || 0;
        const input = document.getElementById("modalOwnedInput");
        if (input && !fromTyping) input.value = owned > 0 ? String(owned) : "";
        const status = document.getElementById("modalOwnedStatus");
        if (status) {
            const { totals } = computeActiveQueue();
            const needed = totals[matName] || 0;
            const rem = Math.max(0, needed - owned);
            status.style.color = rem === 0 && needed > 0 ? "var(--accent-mint)" : "var(--text-muted)";
            status.textContent = needed > 0
                ? (rem === 0 ? `✓ Ready! (Need ${needed.toLocaleString()})` : `${rem.toLocaleString()} more needed (of ${needed.toLocaleString()})`)
                : "Not currently in your active queue";
        }
    }

    function setOwned(matName, rawVal, fromTyping) {
        const val = Math.max(0, parseInt(rawVal, 10) || 0);
        if (val === 0) delete state.owned[matName];
        else state.owned[matName] = val;
        saveState();
        renderDockAndBadge();
        if (state.tab === "lore") renderLore();
        if (state.tab === "stats") renderStats();
        refreshOwnedModal(matName, Boolean(fromTyping));
    }

    function syncAll() {
        saveState();
        renderDockAndBadge();
        if (state.tab === "calculator") renderCalculator();
        else if (state.tab === "checklist") renderChecklist();
        else if (state.tab === "stats") renderStats();
        else if (state.tab === "lore") renderLore();
        if (inspectedItemId) {
            const input = document.getElementById("modalQtyInput");
            if (input) input.value = state.quantities[inspectedItemId] || 0;
        }
    }

    function syncQuantitiesInPlace(changedItemId) {
        saveState();
        renderDockAndBadge();
        if (state.tab === "calculator") updateCalculatorInPlace(changedItemId || null);
        else if (state.tab === "checklist") renderChecklist();
        else if (state.tab === "stats") renderStats();
        else if (state.tab === "lore") renderLore();
        if (inspectedItemId) {
            const input = document.getElementById("modalQtyInput");
            if (input) input.value = state.quantities[inspectedItemId] || 0;
        }
    }

    /* =================================================================
       NAVIGATION & EVENT DELEGATION
       ================================================================= */
    const heroCard = document.getElementById("eventHeroCard");
    const dockEl = document.getElementById("materialsDock");

    function switchTab(tabKey) {
        state.tab = tabKey;
        heroCard.classList.toggle("is-compact", tabKey !== "calculator");

        const showDock = tabKey === "calculator" || tabKey === "checklist";
        dockEl.style.display = showDock ? "block" : "none";
        document.body.classList.toggle("no-dock", !showDock);

        const btns = Array.from(primaryRail.querySelectorAll(".pill-nav-btn"));
        let activeBtn = null;
        btns.forEach(btn => {
            const match = btn.dataset.tab === tabKey;
            btn.classList.toggle("active", match);
            btn.setAttribute("aria-selected", String(match));
            if (match) activeBtn = btn;
        });
        primaryPill.positionTo(activeBtn, true);

        document.querySelectorAll(".tab-panel").forEach(p => {
            p.classList.toggle("active", p.id === `panel-${tabKey}`);
        });

        if (tabKey === "calculator") {
            renderCalculator();
            requestAnimationFrame(() => {
                const subBtn = workshopRail.querySelector(".sub-pill-btn.active");
                if (subBtn) workshopPill.positionTo(subBtn, false);
            });
        }
        if (tabKey === "checklist") renderChecklist();
        if (tabKey === "stats") renderStats();
        if (tabKey === "lore") {
            renderLore();
            requestAnimationFrame(() => {
                const activeLoreBtn = loreRail.querySelector(".sub-pill-btn.active");
                if (activeLoreBtn) lorePill.positionTo(activeLoreBtn, false);
            });
        }
        requestAnimationFrame(() => {
            updateScrollTopButton();
            updateMobileScrollSheen();
        });
    }

    primaryRail.addEventListener("click", e => {
        const btn = e.target.closest(".pill-nav-btn");
        if (btn) switchTab(btn.dataset.tab);
    });

    primaryRail.addEventListener("keydown", e => {
        const btns = Array.from(primaryRail.querySelectorAll(".pill-nav-btn"));
        const idx = btns.findIndex(b => b.classList.contains("active"));
        let nextIdx = idx;
        if (e.key === "ArrowRight") nextIdx = (idx + 1) % btns.length;
        else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + btns.length) % btns.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = btns.length - 1;
        else return;
        e.preventDefault();
        btns[nextIdx].focus();
        switchTab(btns[nextIdx].dataset.tab);
    });

    workshopRail.addEventListener("click", e => {
        const btn = e.target.closest(".sub-pill-btn");
        if (!btn) return;
        state.category = btn.dataset.cat;
        workshopRail.querySelectorAll(".sub-pill-btn").forEach(b => {
            const active = b === btn;
            b.classList.toggle("active", active);
            b.setAttribute("aria-selected", String(active));
        });
        workshopPill.positionTo(btn, true);
        renderCalculator();
    });

    // Global delegation for steppers, modals, material stock, and checklist
    document.addEventListener("click", e => {
        const stepBtn = e.target.closest("[data-step]");
        if (stepBtn) {
            const id = stepBtn.dataset.item;
            const nextGoal = Math.max(0, (state.quantities[id] || 0) + Number(stepBtn.dataset.step));
            state.quantities[id] = nextGoal;
            if ((state.completed[id] || 0) > nextGoal) state.completed[id] = nextGoal;
            syncQuantitiesInPlace(id);
            return;
        }

        const ownedDelta = e.target.closest("[data-owned-delta]");
        if (ownedDelta && inspectedMaterialName) {
            const next = Math.max(0, (state.owned[inspectedMaterialName] || 0) + Number(ownedDelta.dataset.ownedDelta));
            setOwned(inspectedMaterialName, next, false);
            return;
        }

        const ownedSet = e.target.closest("[data-owned-set]");
        if (ownedSet && inspectedMaterialName) {
            setOwned(inspectedMaterialName, Number(ownedSet.dataset.ownedSet), false);
            return;
        }

        if (e.target.closest("#clearOwnedBtn")) {
            const snap = { ...state.owned };
            state.owned = {};
            saveState();
            renderDockAndBadge();
            if (state.tab === "lore") renderLore();
            if (state.tab === "stats") renderStats();
            showToast("Cleared owned material counts", () => {
                state.owned = snap;
                saveState();
                renderDockAndBadge();
                if (state.tab === "lore") renderLore();
                if (state.tab === "stats") renderStats();
            });
            return;
        }

        const colTarget = e.target.closest("[data-inspect-collection]");
        if (colTarget) {
            openCollectionModal(colTarget.dataset.inspectCollection);
            return;
        }

        const matTarget = e.target.closest("[data-open-material]");
        if (matTarget) {
            openMaterialModal(matTarget.dataset.openMaterial);
            return;
        }

        const inspectTarget = e.target.closest("[data-inspect-item]");
        if (inspectTarget && !e.target.closest("[data-open-material]")) {
            openItemModal(inspectTarget.dataset.inspectItem);
            return;
        }

        const collapseBtn = e.target.closest("[data-collapse-section]");
        if (collapseBtn) {
            collapseBtn.closest(".section-card").classList.toggle("collapsed");
            return;
        }

        const checkItemEl = e.target.closest("[data-check-item]");
        if (checkItemEl && !e.target.closest("[data-inspect-item]")) {
            const id = checkItemEl.dataset.checkItem;
            const goal = state.quantities[id] || 0;
            if (goal <= 0) return;
            const item = allItems.find(i => i.id === id);
            const prevDone = Math.min(goal, state.completed[id] || 0);
            const clickedCheckBtn = Boolean(e.target.closest(".check-draw-btn"));

            // Protect completed multi-craft items from accidental row-tap resets while scrolling:
            // tapping the check circle steps down cleanly by 1 instead of wiping all crafts to 0.
            let nextDone;
            if (prevDone >= goal) {
                if (goal > 1 && !clickedCheckBtn) return;
                nextDone = goal > 1 ? prevDone - 1 : 0;
            } else {
                nextDone = prevDone + 1;
            }

            const prevOwned = { ...state.owned };
            let deductedBag = false;
            if (nextDone > prevDone && item && item.mats) {
                Object.entries(item.mats).forEach(([mat, qty]) => {
                    const curOwned = state.owned[mat] || 0;
                    if (curOwned > 0 && qty > 0) {
                        const rem = Math.max(0, curOwned - qty);
                        if (rem === 0) delete state.owned[mat];
                        else state.owned[mat] = rem;
                        deductedBag = true;
                    }
                });
            }

            state.completed[id] = nextDone;
            saveState();
            updateChecklistRowInPlace(id);
            renderDockAndBadge();

            let msg;
            if (nextDone < prevDone) {
                msg = nextDone === 0
                    ? `Unchecked ${item ? item.name : "item"}`
                    : `Stepped back ${item ? item.name : "item"} (${nextDone}/${goal})`;
            } else {
                const base = nextDone >= goal
                    ? `Completed ${item ? item.name : "item"}`
                    : `Crafted ${item ? item.name : "item"} (${nextDone}/${goal})`;
                msg = deductedBag ? `${base} · bag updated` : base;
            }

            showToast(msg, () => {
                state.completed[id] = prevDone;
                state.owned = prevOwned;
                saveState();
                updateChecklistRowInPlace(id);
                renderDockAndBadge();
            });
        }
    });

    // Keyboard support for Checklist rows & Lore cards (Enter / Space)
    document.addEventListener("keydown", e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const row = e.target.closest(".checklist-row[data-check-item]");
        if (row) {
            e.preventDefault();
            const btn = row.querySelector(".check-draw-btn");
            if (btn) btn.click();
            else row.click();
            return;
        }
        const loreCard = e.target.closest(".lore-card[role='button']");
        if (loreCard) {
            e.preventDefault();
            loreCard.click();
        }
    });

    // Direct typed quantity inputs (cards + item modal)
    document.addEventListener("change", e => {
        const qtyInput = e.target.closest("[data-qty-input]");
        if (!qtyInput) return;
        const id = qtyInput.dataset.qtyInput;
        const nextGoal = Math.max(0, parseInt(qtyInput.value, 10) || 0);
        state.quantities[id] = nextGoal;
        if ((state.completed[id] || 0) > nextGoal) state.completed[id] = nextGoal;
        syncQuantitiesInPlace(id);
    });
    document.addEventListener("focusin", e => {
        if (e.target.matches("[data-qty-input]")) e.target.select();
    });

    // Spotlight hover glow on Calculator cards (desktop mouse only — avoids touch scroll reflow)
    document.getElementById("calculatorGrid").addEventListener("pointermove", e => {
        if (e.pointerType !== "mouse") return;
        const card = e.target.closest(".craft-card");
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }, { passive: true });

    // Mobile Scroll-Center Focal Sheen (single-column touch phones only) + Smart Floating Jump-to-Top
    const scrollTopBtn = document.getElementById("scrollTopBtn");
    const brandScrollTopBtn = document.getElementById("brandScrollTopBtn");
    const mobileSheenMedia = window.matchMedia("(hover: none) and (pointer: coarse) and (max-width: 600px)");
    const reducedMotionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    let activeScrollLitCard = null;
    let scrollFramePending = false;

    function smoothScrollToTop() {
        window.scrollTo({
            top: 0,
            behavior: reducedMotionMedia.matches ? "auto" : "smooth"
        });
    }

    function updateScrollTopButton() {
        if (!scrollTopBtn) return;
        const allowedTab = state.tab === "calculator" || state.tab === "checklist" || state.tab === "lore";
        const dockOpen = dockEl && dockEl.classList.contains("open");
        const shouldShow = allowedTab && !dockOpen && window.scrollY > 360;
        scrollTopBtn.classList.toggle("visible", shouldShow);
    }

    function clearMobileScrollSheen() {
        if (activeScrollLitCard) {
            activeScrollLitCard.classList.remove("is-scroll-lit");
            activeScrollLitCard = null;
        }
    }

    function updateMobileScrollSheen() {
        if (!mobileSheenMedia.matches) {
            clearMobileScrollSheen();
            return;
        }
        const selector = state.tab === "calculator"
            ? "#calculatorGrid .craft-card"
            : (state.tab === "lore" ? "#loreSectionsContainer .lore-card" : null);
        if (!selector) {
            clearMobileScrollSheen();
            return;
        }
        const cards = document.querySelectorAll(selector);
        if (!cards.length) {
            clearMobileScrollSheen();
            return;
        }

        const focusY = window.innerHeight * 0.44;
        const maxDist = window.innerHeight * 0.30;
        let bestCard = null;
        let bestDist = Infinity;

        for (let i = 0; i < cards.length; i++) {
            const rect = cards[i].getBoundingClientRect();
            if (rect.bottom < 80 || rect.top > window.innerHeight - 60) continue;
            const center = rect.top + rect.height * 0.5;
            const dist = Math.abs(center - focusY);
            if (dist < bestDist) {
                bestDist = dist;
                bestCard = cards[i];
            }
        }

        if (bestDist > maxDist) bestCard = null;
        if (bestCard !== activeScrollLitCard) {
            if (activeScrollLitCard) activeScrollLitCard.classList.remove("is-scroll-lit");
            activeScrollLitCard = bestCard;
            if (activeScrollLitCard) activeScrollLitCard.classList.add("is-scroll-lit");
        }
    }

    function onViewportScroll() {
        if (scrollFramePending) return;
        scrollFramePending = true;
        requestAnimationFrame(() => {
            scrollFramePending = false;
            updateScrollTopButton();
            updateMobileScrollSheen();
        });
    }

    window.addEventListener("scroll", onViewportScroll, { passive: true });
    window.addEventListener("resize", onViewportScroll, { passive: true });
    if (mobileSheenMedia.addEventListener) {
        mobileSheenMedia.addEventListener("change", () => {
            if (!mobileSheenMedia.matches) clearMobileScrollSheen();
            else updateMobileScrollSheen();
        });
    }
    if (scrollTopBtn) scrollTopBtn.addEventListener("click", smoothScrollToTop);
    if (brandScrollTopBtn) brandScrollTopBtn.addEventListener("click", smoothScrollToTop);

    // Toolbar actions (including mobile Search Expand pill)
    const calcToolbarControls = document.getElementById("calcToolbarControls");
    const itemSearchInput = document.getElementById("itemSearchInput");
    const searchExpandBtn = document.getElementById("searchExpandBtn");
    const searchCloseBtn = document.getElementById("searchCloseBtn");

    function setMobileSearchOpen(open) {
        if (!calcToolbarControls) return;
        calcToolbarControls.classList.toggle("search-open", open);
        if (searchExpandBtn) searchExpandBtn.setAttribute("aria-expanded", String(open));
        if (open) {
            setTimeout(() => itemSearchInput.focus(), 80);
        } else {
            if (itemSearchInput.value) {
                itemSearchInput.value = "";
                state.search = "";
                renderCalculator();
            }
        }
    }

    if (searchExpandBtn) {
        searchExpandBtn.addEventListener("click", () => setMobileSearchOpen(true));
    }
    if (searchCloseBtn) {
        searchCloseBtn.addEventListener("click", () => setMobileSearchOpen(false));
    }
    itemSearchInput.addEventListener("input", e => {
        state.search = e.target.value;
        renderCalculator();
    });
    itemSearchInput.addEventListener("keydown", e => {
        if (e.key === "Escape" && calcToolbarControls && calcToolbarControls.classList.contains("search-open")) {
            setMobileSearchOpen(false);
        }
    });
    document.getElementById("addAllBtn").addEventListener("click", () => {
        const list = state.category === "furniture" ? dataset.items : dataset.pets;
        const snap = { ...state.quantities };
        list.forEach(it => { state.quantities[it.id] = (state.quantities[it.id] || 0) + 1; });
        syncQuantitiesInPlace(null);
        const label = state.category === "furniture" ? activeEvent.workshopTitle : activeEvent.petWorkshopTitle;
        showToast(`Added +1 of each in ${label}`, () => {
            state.quantities = snap;
            syncQuantitiesInPlace(null);
        });
    });
    document.getElementById("selectedOnlyBtn").addEventListener("click", e => {
        state.selectedOnly = !state.selectedOnly;
        e.currentTarget.classList.toggle("is-on", state.selectedOnly);
        e.currentTarget.setAttribute("aria-pressed", String(state.selectedOnly));
        renderCalculator();
    });
    document.getElementById("sortSelect").addEventListener("change", e => {
        state.sort = e.target.value;
        renderCalculator();
    });
    // Hold-to-Reset Progress Button (fills bar while holding; triggers reset on release when full + keeps Undo toast)
    (function initHoldToReset() {
        const btn = document.getElementById("resetEventBtn");
        const fillBar = document.getElementById("resetFillBar");
        const labelEl = document.getElementById("resetBtnLabel");
        if (!btn || !fillBar || !labelEl) return;

        const HOLD_MS = 1150;
        const IDLE_LABEL = "Hold to Reset Progress";
        let holdRaf = null;
        let holdStart = 0;
        let isHolding = false;
        let isArmed = false;
        let activePointerId = null;
        let emptyMsgTimer = null;

        function hasAnyProgress() {
            return Object.values(state.quantities).some(v => v > 0)
                || Object.values(state.completed).some(v => v > 0)
                || Object.values(state.owned).some(v => v > 0);
        }

        function executeEventReset() {
            const snapQ = { ...state.quantities };
            const snapD = { ...state.completed };
            const snapO = { ...state.owned };
            if (!hasAnyProgress()) return;
            state.quantities = {};
            state.completed = {};
            state.owned = {};
            hasCelebratedCompletion = false;
            syncQuantitiesInPlace(null);
            showToast(`Reset ${activeEvent.name} progress`, () => {
                state.quantities = snapQ;
                state.completed = snapD;
                state.owned = snapO;
                syncQuantitiesInPlace(null);
            });
        }

        function resetVisual(smooth = true) {
            if (holdRaf) {
                cancelAnimationFrame(holdRaf);
                holdRaf = null;
            }
            isHolding = false;
            isArmed = false;
            activePointerId = null;
            btn.classList.remove("is-holding", "is-armed");
            fillBar.style.transition = smooth ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
            fillBar.style.transform = "scaleX(0)";
            labelEl.textContent = IDLE_LABEL;
        }

        function tickHold(now) {
            if (!isHolding) return;
            const progress = Math.min(1, (now - holdStart) / HOLD_MS);
            fillBar.style.transform = `scaleX(${progress.toFixed(4)})`;

            if (progress >= 1) {
                if (!isArmed) {
                    isArmed = true;
                    btn.classList.add("is-armed");
                    labelEl.textContent = "Release to Reset";
                    if (navigator.vibrate) {
                        try { navigator.vibrate(25); } catch {}
                    }
                }
                holdRaf = null;
                return;
            }
            holdRaf = requestAnimationFrame(tickHold);
        }

        function startHold(pointerId) {
            if (isHolding) return;
            if (!hasAnyProgress()) {
                if (emptyMsgTimer) clearTimeout(emptyMsgTimer);
                labelEl.textContent = "Nothing to Reset";
                emptyMsgTimer = setTimeout(() => {
                    labelEl.textContent = IDLE_LABEL;
                }, 1100);
                return;
            }
            if (emptyMsgTimer) {
                clearTimeout(emptyMsgTimer);
                emptyMsgTimer = null;
            }
            isHolding = true;
            isArmed = false;
            activePointerId = pointerId;
            holdStart = performance.now();
            btn.classList.add("is-holding");
            btn.classList.remove("is-armed");
            fillBar.style.transition = "none";
            fillBar.style.transform = "scaleX(0)";
            labelEl.textContent = "Keep Holding...";
            holdRaf = requestAnimationFrame(tickHold);
        }

        function finishHold(shouldTrigger) {
            if (!isHolding) return;
            const readyToReset = shouldTrigger && isArmed;
            resetVisual(true);
            if (readyToReset) executeEventReset();
        }

        btn.addEventListener("pointerdown", e => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            e.preventDefault();
            try { btn.setPointerCapture(e.pointerId); } catch {}
            startHold(e.pointerId);
        });

        btn.addEventListener("pointerup", e => {
            if (activePointerId !== null && e.pointerId !== activePointerId) return;
            finishHold(true);
            try { btn.releasePointerCapture(e.pointerId); } catch {}
        });

        btn.addEventListener("pointercancel", () => finishHold(false));
        btn.addEventListener("lostpointercapture", () => {
            if (isHolding) finishHold(false);
        });
        btn.addEventListener("contextmenu", e => e.preventDefault());

        // Keyboard accessibility: hold Space or Enter until filled, then release
        btn.addEventListener("keydown", e => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                startHold(null);
            } else if (e.key === "Escape" && isHolding) {
                finishHold(false);
            }
        });
        btn.addEventListener("keyup", e => {
            if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                finishHold(true);
            }
        });
        btn.addEventListener("blur", () => finishHold(false));
    })();

    // Disable iOS Safari pinch-to-zoom & double-tap zoom without blocking rapid +/- taps
    document.addEventListener("gesturestart", e => e.preventDefault(), { passive: false });
    document.addEventListener("gesturechange", e => e.preventDefault(), { passive: false });
    document.addEventListener("gestureend", e => e.preventDefault(), { passive: false });
    document.addEventListener("touchmove", e => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    document.addEventListener("dblclick", e => e.preventDefault(), { passive: false });

    loreRail.addEventListener("click", e => {
        const btn = e.target.closest("[data-lore-filter]");
        if (!btn) return;
        state.loreFilter = btn.dataset.loreFilter;
        loreRail.querySelectorAll("[data-lore-filter]").forEach(b => {
            const active = b === btn;
            b.classList.toggle("active", active);
            b.setAttribute("aria-selected", String(active));
        });
        lorePill.positionTo(btn, true);
        btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        renderLore();
    });

    loreRail.addEventListener("keydown", e => {
        const btns = Array.from(loreRail.querySelectorAll("[data-lore-filter]"));
        const idx = btns.findIndex(b => b.classList.contains("active"));
        let nextIdx = idx;
        if (e.key === "ArrowRight") nextIdx = (idx + 1) % btns.length;
        else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + btns.length) % btns.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = btns.length - 1;
        else return;
        e.preventDefault();
        btns[nextIdx].focus();
        btns[nextIdx].click();
    });

    // Dock & Drawer & Discord Copy
    const dockToggleBtn = document.getElementById("dockToggleBtn");
    dockToggleBtn.addEventListener("click", () => {
        const open = dockEl.classList.toggle("open");
        if (open && dockDrawerDirty && lastDockQueueSnapshot) {
            renderDockDrawerContent(lastDockQueueSnapshot.q, lastDockQueueSnapshot.exceedsEvent);
        }
        dockToggleBtn.setAttribute("aria-expanded", String(open));
        document.getElementById("dockToggleText").textContent = open ? "Hide" : "Materials";
        updateScrollTopButton();
    });

    document.getElementById("drawerOpenBtn").addEventListener("click", () => {
        renderDrawerEventIndex();
        scrim.classList.add("open");
        drawer.classList.add("open");
    });
    document.getElementById("drawerCloseBtn").addEventListener("click", closeOverlays);
    scrim.addEventListener("click", closeOverlays);
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeOverlays(); });

    // Collapsible Event Index / Archive Menu inside Sidebar
    const drawerEventAccordion = document.getElementById("drawerEventAccordion");
    const drawerEventToggle = document.getElementById("drawerEventToggle");
    const drawerEventList = document.getElementById("drawerEventList");
    const drawerEventCountBadge = document.getElementById("drawerEventCountBadge");
    const archiveBanner = document.getElementById("archiveBanner");
    const archiveBannerText = document.getElementById("archiveBannerText");
    const returnActiveEventBtn = document.getElementById("returnActiveEventBtn");

    function getSavedEventProgressSummary(ev) {
        if (!ev) return "";
        const evData = getEventDataset(ev);
        const totalFurn = evData.items.length;
        if (!totalFurn) return "";
        const keys = getEventStorageKeys(ev.id);
        const rawQty = loadJson(keys.qty, {});
        const rawDone = loadJson(keys.done, {});
        let craftedFurn = 0;
        let plannedCount = 0;
        evData.items.forEach(item => {
            const g = Math.max(0, parseInt(rawQty[item.id], 10) || 0);
            const d = Math.min(g, Math.max(0, parseInt(rawDone[item.id], 10) || 0));
            if (d > 0) craftedFurn++;
            if (g > 0) plannedCount += g;
        });
        if (craftedFurn > 0) {
            return craftedFurn >= totalFurn ? `${craftedFurn}/${totalFurn} ✓` : `${craftedFurn}/${totalFurn} crafted`;
        }
        return plannedCount > 0 ? `${plannedCount} queued` : "";
    }

    function renderDrawerEventIndex() {
        if (!drawerEventList) return;
        const events = Array.isArray(PT_EVENTS) ? PT_EVENTS : [];
        if (drawerEventCountBadge) {
            drawerEventCountBadge.textContent = String(events.length);
        }

        const activeEventsList = events.filter(ev => !(typeof isArchivedEvent === "function" && isArchivedEvent(ev)));
        const archivedEventsList = events.filter(ev => typeof isArchivedEvent === "function" && isArchivedEvent(ev));

        const renderRow = (ev, archived) => {
            const selected = ev.id === activeEvent.id;
            const iconSrc = ev.appIcon180 || ev.eventEmblem || ev.appIcon512 || "apple-touch-icon.png";
            const progress = getSavedEventProgressSummary(ev);
            const subParts = [ev.eventPeriod || ev.statusLabel || ""];
            if (progress) subParts.push(progress);
            const subLine = subParts.filter(Boolean).join(" · ");
            const badgeClass = archived ? "archive" : "mint";
            const badgeText = selected ? (archived ? "Viewing" : "Active") : (archived ? "Archive" : "Active");
            return `
                <button type="button" class="drawer-event-item ${selected ? "is-selected" : ""}" data-select-event="${esc(ev.id)}" aria-current="${selected ? "true" : "false"}">
                    <img src="${esc(iconSrc)}" alt="" class="drawer-event-icon" loading="lazy">
                    <span class="drawer-event-meta">
                        <span class="drawer-event-title">${esc(ev.name)}</span>
                        <span class="drawer-event-sub tabular">${esc(subLine)}</span>
                    </span>
                    <span class="drawer-pill-badge ${badgeClass}">${esc(badgeText)}</span>
                </button>
            `;
        };

        let html = "";
        if (activeEventsList.length) {
            html += `<div class="drawer-event-subhead">Active Event</div>`;
            html += activeEventsList.map(ev => renderRow(ev, false)).join("");
        }
        if (archivedEventsList.length) {
            html += `<div class="drawer-event-subhead">Archived Events (${archivedEventsList.length})</div>`;
            html += archivedEventsList.map(ev => renderRow(ev, true)).join("");
        } else {
            html += `<div class="drawer-event-hint">Past events stay preserved here as new seasonal events arrive.</div>`;
        }
        drawerEventList.innerHTML = html;
    }

    if (drawerEventToggle && drawerEventAccordion) {
        drawerEventToggle.addEventListener("click", () => {
            const open = drawerEventAccordion.classList.toggle("is-open");
            drawerEventToggle.setAttribute("aria-expanded", String(open));
        });
    }

    if (drawerEventList) {
        drawerEventList.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-select-event]");
            if (!btn) return;
            const targetId = btn.dataset.selectEvent;
            closeOverlays();
            if (targetId && targetId !== activeEvent.id) {
                switchEvent(targetId);
            }
        });
    }

    /* =================================================================
       OFFICIAL 22-LANGUAGE PICKER (Sidebar Accordion + Auto-Detect)
       ================================================================= */
    const drawerLangAccordion = document.getElementById("drawerLangAccordion");
    const drawerLangToggle = document.getElementById("drawerLangToggle");
    const drawerLangBadge = document.getElementById("drawerLangBadge");
    const drawerLangList = document.getElementById("drawerLangList");

    function renderDrawerLangPicker() {
        if (!window.PT_I18N || !drawerLangList) return;
        const activeCode = window.PT_I18N.getLang();
        const activeMeta = window.PT_I18N.getMeta();
        if (drawerLangBadge) drawerLangBadge.textContent = activeMeta.badge;

        drawerLangList.innerHTML = window.PT_I18N.LANGUAGES.map(lang => {
            const selected = lang.code === activeCode;
            return `
                <button type="button" class="drawer-lang-btn ${selected ? "is-selected" : ""}" data-select-lang="${esc(lang.code)}" aria-current="${selected ? "true" : "false"}" title="${esc(lang.english)}">
                    <span class="drawer-lang-name">${esc(lang.native)}</span>
                    <span class="drawer-lang-code">${esc(lang.badge)}</span>
                </button>
            `;
        }).join("");
    }

    function applyStaticI18n() {
        if (!window.PT_I18N) return;
        document.querySelectorAll("[data-i18n]").forEach(el => {
            const key = el.getAttribute("data-i18n");
            if (key) el.textContent = t(key, el.textContent);
        });
        document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
            const key = el.getAttribute("data-i18n-placeholder");
            if (key) el.setAttribute("placeholder", t(key, el.getAttribute("placeholder") || ""));
        });
    }

    async function switchLanguage(langCode, { silent = false, persist = true } = {}) {
        if (!window.PT_I18N) return;
        const meta = await window.PT_I18N.setLang(langCode, persist);
        applyStaticI18n();
        renderDrawerLangPicker();
        syncAll();
        requestAnimationFrame(() => {
            syncPillsInitial();
            const activeLoreBtn = loreRail.querySelector(".sub-pill-btn.active");
            if (activeLoreBtn) lorePill.positionTo(activeLoreBtn, false);
        });
        if (!silent) {
            showToast(t("toast.langAuto", "Language set to {lang}").replace("{lang}", meta.native));
        }
    }

    if (drawerLangToggle && drawerLangAccordion) {
        drawerLangToggle.addEventListener("click", () => {
            const open = drawerLangAccordion.classList.toggle("is-open");
            drawerLangToggle.setAttribute("aria-expanded", String(open));
        });
    }

    if (drawerLangList) {
        drawerLangList.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-select-lang]");
            if (!btn) return;
            const code = btn.dataset.selectLang;
            if (!code) return;
            closeOverlays();
            switchLanguage(code);
        });
    }

    (async function initLanguage() {
        if (!window.PT_I18N) return;
        renderDrawerLangPicker();
        const saved = window.PT_I18N.getSavedLang();
        if (saved) {
            if (saved !== "en") await switchLanguage(saved, { silent: true, persist: false });
            return;
        }
        const detected = window.PT_I18N.detectBrowserLang();
        if (detected && detected !== "en") {
            const meta = await window.PT_I18N.setLang(detected, true);
            applyStaticI18n();
            renderDrawerLangPicker();
            syncAll();
            requestAnimationFrame(syncPillsInitial);
            showToast(
                t("toast.langAuto", "Language set to {lang}").replace("{lang}", meta.native),
                () => switchLanguage("en"),
                t("toast.switchEnglish", "English")
            );
        }
    })();

    if (returnActiveEventBtn) {
        returnActiveEventBtn.addEventListener("click", () => {
            switchEvent(PT_ACTIVE_EVENT_ID);
        });
    }

    document.getElementById("copyDiscordBtn").addEventListener("click", (e) => {
        const btn = e.currentTarget;
        const label = document.getElementById("discordCopyLabel");
        const done = () => {
            btn.classList.add("is-copied");
            if (label) label.textContent = "Copied!";
            showToast("Copied Discord: Benni1433");
            setTimeout(() => {
                btn.classList.remove("is-copied");
                if (label) label.textContent = "Discord";
            }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText("Benni1433").then(done).catch(done);
        } else {
            done();
        }
    });

    /* =================================================================
       CROSS-DEVICE PROGRESS TRANSFER (PT2: URL-SAFE BASE64 CODEC)
       Encodes goals (q), checkoffs (c), and owned bag stock (o).
       ================================================================= */
    const syncCard = document.getElementById("syncTransferCard");
    const copySyncLinkBtn = document.getElementById("copySyncLinkBtn");
    const copySyncLinkLabel = document.getElementById("copySyncLinkLabel");
    const copySyncBtn = document.getElementById("copySyncCodeBtn");
    const copySyncLabel = document.getElementById("copySyncCodeLabel");
    const toggleImportBtn = document.getElementById("toggleImportBtn");
    const syncCodeInput = document.getElementById("syncCodeInput");
    const applySyncBtn = document.getElementById("applySyncCodeBtn");
    const syncFeedback = document.getElementById("syncFeedback");

    function compactPositiveMap(obj) {
        const out = {};
        Object.entries(obj || {}).forEach(([k, v]) => {
            const n = Math.max(0, parseInt(v, 10) || 0);
            if (n > 0) out[k] = n;
        });
        return out;
    }

    function utf8ToBase64Url(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = "";
        bytes.forEach(b => { bin += String.fromCharCode(b); });
        return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    function base64UrlToUtf8(b64) {
        const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
        const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
        const bin = atob(norm + pad);
        const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    }

    function exportSaveCode() {
        const payload = {
            v: 2,
            e: activeEvent.id,
            q: compactPositiveMap(state.quantities),
            c: compactPositiveMap(state.completed),
            o: compactPositiveMap(state.owned)
        };
        return `PT2:${utf8ToBase64Url(JSON.stringify(payload))}`;
    }

    function exportShareLink() {
        const code = exportSaveCode();
        const url = new URL(window.location.href);
        url.search = "";
        url.hash = "";
        url.searchParams.set("sync", code);
        return url.toString();
    }

    function parseSaveCode(rawInput) {
        let trimmed = String(rawInput || "").trim();
        if (!trimmed) return { empty: true };
        try {
            // Also accept full ?sync=PT2:... share URLs pasted directly into the input
            if (/^https?:\/\//i.test(trimmed) || trimmed.includes("sync=")) {
                try {
                    const parsedUrl = new URL(trimmed, window.location.href);
                    const fromParam = parsedUrl.searchParams.get("sync");
                    if (fromParam) trimmed = fromParam.trim();
                } catch {}
            }
            let jsonText = trimmed;
            if (trimmed.toUpperCase().startsWith("PT2:")) {
                jsonText = base64UrlToUtf8(trimmed.slice(4).replace(/\s+/g, ""));
            }
            const parsed = JSON.parse(jsonText);
            if (!parsed || typeof parsed !== "object") {
                return { error: "Unrecognized save code format." };
            }
            if (parsed.e && parsed.e !== activeEvent.id) {
                const targetEv = PT_EVENTS.find(ev => ev.id === parsed.e);
                return {
                    error: targetEv
                        ? `This code is for "${targetEv.name}" — select it in Event Index (sidebar) to import.`
                        : `This code is for "${parsed.e}", not ${activeEvent.name}.`
                };
            }

            const nextQ = {};
            const nextC = {};
            const nextO = {};

            Object.entries(parsed.q || {}).forEach(([id, val]) => {
                if (!validItemIds.has(id)) return;
                const n = Math.max(0, parseInt(val, 10) || 0);
                if (n > 0) nextQ[id] = n;
            });
            Object.entries(parsed.c || {}).forEach(([id, val]) => {
                if (!validItemIds.has(id)) return;
                const cap = nextQ[id] || 0;
                const n = Math.min(cap, Math.max(0, parseInt(val, 10) || 0));
                if (n > 0) nextC[id] = n;
            });
            Object.entries(parsed.o || {}).forEach(([mat, val]) => {
                if (typeof mat !== "string" || !mat.trim()) return;
                const n = Math.max(0, parseInt(val, 10) || 0);
                if (n > 0) nextO[mat] = n;
            });

            const goalTotal = Object.values(nextQ).reduce((a, b) => a + b, 0);
            const doneTotal = Object.values(nextC).reduce((a, b) => a + b, 0);
            const ownedTypes = Object.keys(nextO).length;

            return {
                ok: true,
                quantities: nextQ,
                completed: nextC,
                owned: nextO,
                summary: `${goalTotal} planned · ${doneTotal} crafted · ${ownedTypes} owned ${ownedTypes === 1 ? "material" : "materials"}`
            };
        } catch {
            return { error: "Invalid save code — make sure you copied the full PT2:... string." };
        }
    }

    let pendingParsedImport = null;

    function updateImportPreview() {
        const res = parseSaveCode(syncCodeInput.value);
        if (res.empty) {
            pendingParsedImport = null;
            syncFeedback.className = "sync-feedback tabular";
            syncFeedback.textContent = "";
            applySyncBtn.disabled = true;
            applySyncBtn.style.opacity = "0.5";
            return;
        }
        if (res.error) {
            pendingParsedImport = null;
            syncFeedback.className = "sync-feedback is-error";
            syncFeedback.textContent = res.error;
            applySyncBtn.disabled = true;
            applySyncBtn.style.opacity = "0.5";
            return;
        }
        pendingParsedImport = res;
        syncFeedback.className = "sync-feedback is-valid tabular";
        syncFeedback.textContent = `Ready to import: ${res.summary}`;
        applySyncBtn.disabled = false;
        applySyncBtn.style.opacity = "1";
    }

    function setImportOpen(open) {
        syncCard.classList.toggle("is-open", open);
        toggleImportBtn.setAttribute("aria-expanded", String(open));
        if (open) {
            setTimeout(() => syncCodeInput.focus(), 140);
        } else {
            syncCodeInput.value = "";
            updateImportPreview();
        }
    }

    if (copySyncLinkBtn) {
        copySyncLinkBtn.addEventListener("click", () => {
            const shareUrl = exportShareLink();
            const markCopied = () => {
                copySyncLinkBtn.classList.add("copied");
                if (copySyncLinkLabel) copySyncLinkLabel.textContent = "Copied!";
                showToast("Transfer link copied — open it on your other device");
                setTimeout(() => {
                    copySyncLinkBtn.classList.remove("copied");
                    if (copySyncLinkLabel) copySyncLinkLabel.textContent = "Copy Link";
                }, 1800);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).then(markCopied).catch(() => {
                    setImportOpen(true);
                    syncCodeInput.value = shareUrl;
                    syncCodeInput.select();
                    markCopied();
                });
            } else {
                setImportOpen(true);
                syncCodeInput.value = shareUrl;
                syncCodeInput.select();
                markCopied();
            }
        });
    }

    copySyncBtn.addEventListener("click", () => {
        const code = exportSaveCode();
        const markCopied = () => {
            copySyncBtn.classList.add("copied");
            copySyncLabel.textContent = "Copied!";
            showToast("Save code copied — paste it on your other device");
            setTimeout(() => {
                copySyncBtn.classList.remove("copied");
                copySyncLabel.textContent = "Copy Code";
            }, 1800);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(code).then(markCopied).catch(() => {
                setImportOpen(true);
                syncCodeInput.value = code;
                syncCodeInput.select();
                markCopied();
            });
        } else {
            setImportOpen(true);
            syncCodeInput.value = code;
            syncCodeInput.select();
            markCopied();
        }
    });

    toggleImportBtn.addEventListener("click", () => {
        setImportOpen(!syncCard.classList.contains("is-open"));
    });

    syncCodeInput.addEventListener("input", updateImportPreview);
    syncCodeInput.addEventListener("keydown", e => {
        if (e.key === "Enter" && pendingParsedImport) {
            e.preventDefault();
            applySyncBtn.click();
        }
    });

    applySyncBtn.addEventListener("click", () => {
        if (!pendingParsedImport) return;
        const snapQ = { ...state.quantities };
        const snapC = { ...state.completed };
        const snapO = { ...state.owned };
        const imported = pendingParsedImport;

        state.quantities = imported.quantities;
        state.completed = imported.completed;
        state.owned = imported.owned;
        hasCelebratedCompletion = false;
        syncAll();
        setImportOpen(false);

        showToast(`Imported progress (${imported.summary})`, () => {
            state.quantities = snapQ;
            state.completed = snapC;
            state.owned = snapO;
            syncAll();
        });
    });

    // Sidebar shortcut jumps cleanly to Checklist -> Transfer Progress -> Import open
    document.getElementById("drawerTransferBtn").addEventListener("click", () => {
        closeOverlays();
        switchTab("checklist");
        setImportOpen(true);
        setTimeout(() => {
            syncCard.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 160);
    });

    /* =================================================================
       EXPORTABLE EVENT SUMMARY CARD (1080x1350 Pure Canvas PNG Generator)
       Timeless keepsake card using official event hero art + Snowglobe emblem,
       completed craft totals & time spent, and binary Event Collection stamps.
       Sized for bold mobile readability in Discord & Instagram.
       ================================================================= */
    const openSummaryCardBtn = document.getElementById("openSummaryCardBtn");
    const summaryImageCache = new Map();
    let selectedSummaryBackdropId = null;

    function getSummaryBackdrops() {
        if (Array.isArray(activeEvent.summaryBackdrops) && activeEvent.summaryBackdrops.length) {
            return activeEvent.summaryBackdrops;
        }
        return [{
            id: "default",
            label: "Event Hero",
            image: activeEvent.summaryImage || activeEvent.heroImage,
            posY: activeEvent.summaryPosY != null ? activeEvent.summaryPosY : 0.68
        }];
    }

    function loadCanvasImage(src) {
        if (!src) return Promise.resolve(null);
        if (summaryImageCache.has(src)) return summaryImageCache.get(src);
        const p = new Promise((resolve) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
        summaryImageCache.set(src, p);
        return p;
    }

    function drawRoundRectPath(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    function drawCoverImage(ctx, img, x, y, w, h, posX = 0.5, posY = 0.5) {
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        const imgRatio = img.naturalWidth / img.naturalHeight;
        const boxRatio = w / h;
        let dw, dh;
        if (imgRatio > boxRatio) {
            dh = h;
            dw = h * imgRatio;
        } else {
            dw = w;
            dh = w / imgRatio;
        }
        const dx = x + (w - dw) * posX;
        const dy = y + (h - dh) * posY;
        ctx.drawImage(img, dx, dy, dw, dh);
    }

    function drawContainImage(ctx, img, x, y, w, h) {
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    function fitEllipsisText(ctx, text, maxW) {
        const str = String(text || "");
        if (ctx.measureText(str).width <= maxW) return str;
        let cut = str;
        while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxW) {
            cut = cut.slice(0, -1);
        }
        return `${cut}…`;
    }

    async function renderSummaryCardCanvas(canvas, backdrop) {
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        const W = 1080;

        if (document.fonts && document.fonts.ready) {
            try { await document.fonts.ready; } catch {}
        }

        const currName = activeEvent.eventCurrency;
        // Data-driven material buckets from event_registry.js (supports Critters, Relics, Fish, Mining, etc.)
        const bucketDefs = Array.isArray(activeEvent.summaryBuckets) && activeEvent.summaryBuckets.length
            ? activeEvent.summaryBuckets.slice(0, 2).map(b => {
                const rawList = Array.isArray(b.mats) ? b.mats : (b.sourceKey && Array.isArray(activeEvent[b.sourceKey]) ? activeEvent[b.sourceKey] : []);
                return { label: b.label, color: b.color || "#D6CEF0", set: new Set(rawList), total: 0 };
            })
            : [];

        let totalCrafted = 0;
        let totalCompletedMins = 0;
        let keysUsed = 0;
        let otherMatsUsed = 0;

        const craftedFurn = [];
        const craftedPets = [];

        allItems.forEach(item => {
            const goal = Math.max(0, state.quantities[item.id] || 0);
            const done = Math.min(goal, Math.max(0, state.completed[item.id] || 0));
            if (done <= 0) return;

            totalCrafted += done;
            totalCompletedMins += (item.timeMinutes || 0) * done;
            if (item.type === "pet") {
                craftedPets.push({ name: item.name, count: done, image: item.image });
            } else {
                craftedFurn.push({ name: item.name, count: done, image: item.image });
            }

            if (item.mats) {
                Object.entries(item.mats).forEach(([mat, qty]) => {
                    const sum = qty * done;
                    if (mat === currName) {
                        keysUsed += sum;
                        return;
                    }
                    const matched = bucketDefs.find(b => b.set.has(mat));
                    if (matched) matched.total += sum;
                    else otherMatsUsed += sum;
                });
            }
        });

        const totalUniqueFurn = dataset.items.length;
        const uniqueFurnCrafted = craftedFurn.length;
        const fullSet = totalUniqueFurn > 0 && uniqueFurnCrafted >= totalUniqueFurn;
        const totalFurnCrafts = craftedFurn.reduce((s, f) => s + f.count, 0);
        const totalPetCrafts = craftedPets.reduce((s, p) => s + p.count, 0);

        // Preload all needed images in parallel (backdrop -> summaryImage -> heroImage fallback)
        const activeBgSrc = (backdrop && backdrop.image) || activeEvent.summaryImage || activeEvent.heroImage;
        const activePosY = (backdrop && backdrop.posY != null)
            ? backdrop.posY
            : (activeEvent.summaryPosY != null ? activeEvent.summaryPosY : 0.68);
        const brandIconSrc = activeEvent.appIcon180 || activeEvent.appIcon512 || "apple-touch-icon.png";
        const urls = new Set([
            activeBgSrc,
            activeEvent.eventEmblem || activeEvent.appIcon512,
            brandIconSrc
        ]);
        craftedFurn.forEach(f => f.image && urls.add(f.image));
        craftedPets.forEach(p => p.image && urls.add(p.image));

        const loadedPairs = await Promise.all(
            Array.from(urls).filter(Boolean).map(async (u) => [u, await loadCanvasImage(u)])
        );
        const imgMap = new Map(loadedPairs);

        const fontDisp = "'Fredoka', 'Segoe UI', sans-serif";
        const fontSans = "'Plus Jakarta Sans', 'Segoe UI', sans-serif";

        // Tight 4:5 Poster Geometry (adapts automatically to 3x2 buckets OR 4-across single row if no custom buckets)
        const padX = 48;
        const innerW = W - padX * 2; // 984
        const heroH = 510;

        const hasTwoKpiRows = bucketDefs.length > 0;
        const kpiTopY = 356;
        const kpiRowH = 114;
        const kpiGap = 16;
        const kpiBlockH = hasTwoKpiRows ? (kpiRowH * 2 + kpiGap) : kpiRowH;

        const colCardY = kpiTopY + kpiBlockH + 26;

        // Crafted-only Furniture rows (1 centered row for 1-5 items, 2 balanced rows for 6+)
        let furnRow1 = [];
        let furnRow2 = [];
        let fTileW = 148;
        let fTileH = 132;
        const fGap = 16;

        if (craftedFurn.length > 0 && craftedFurn.length <= 5) {
            furnRow1 = craftedFurn;
            fTileW = 152;
            fTileH = 138;
        } else if (craftedFurn.length > 5) {
            const perRow = Math.min(6, Math.ceil(craftedFurn.length / 2));
            furnRow1 = craftedFurn.slice(0, perRow);
            furnRow2 = craftedFurn.slice(perRow);
            fTileW = Math.min(140, Math.floor((innerW - 56 - fGap * (perRow - 1)) / perRow));
            fTileH = 124;
        }

        const furnGridH = craftedFurn.length === 0
            ? 84
            : (furnRow2.length ? (fTileH * 2 + fGap) : fTileH);

        // Compact square stamp row for Mouse Workshop / Pet Workshop items (fits up to 6 cleanly, never overflows!)
        const petCols = Math.min(6, Math.max(1, craftedPets.length));
        const petRow1 = craftedPets.slice(0, petCols);
        const petRow2 = craftedPets.slice(petCols);
        const pTileW = 116;
        const pTileH = 104;
        const pGap = 14;
        const petSectionH = craftedPets.length > 0
            ? (24 + 58 + (petRow2.length ? (pTileH * 2 + pGap) : pTileH))
            : 0;

        // Exact 28px bottom padding whether Mouse Workshop is shown or hidden (matches 28px side padding)
        const colCardH = 88 + furnGridH + petSectionH + 28;
        const footerY = colCardY + colCardH + 54;
        const H = Math.max(1180, footerY + 62);
        canvas.width = W;
        canvas.height = H;

        // 1. Base Canvas & Full-Bleed Atmospheric Hero Art
        ctx.fillStyle = "#0A0812";
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, heroH);
        ctx.clip();
        const heroImg = imgMap.get(activeBgSrc);
        if (heroImg) {
            drawCoverImage(ctx, heroImg, 0, 0, W, heroH, 0.5, activePosY);
        }
        // Smooth editorial fade keeping the upper-middle artwork bright before melting into #0A0812
        const heroFade = ctx.createLinearGradient(0, 0, 0, heroH);
        heroFade.addColorStop(0.00, "rgba(10, 8, 18, 0.16)");
        heroFade.addColorStop(0.45, "rgba(10, 8, 18, 0.14)");
        heroFade.addColorStop(0.72, "rgba(10, 8, 18, 0.78)");
        heroFade.addColorStop(0.91, "rgba(10, 8, 18, 0.97)");
        heroFade.addColorStop(1.00, "#0A0812");
        ctx.fillStyle = heroFade;
        ctx.fillRect(0, 0, W, heroH);

        const leftFade = ctx.createLinearGradient(0, 0, W * 0.62, 0);
        leftFade.addColorStop(0, "rgba(10, 8, 18, 0.58)");
        leftFade.addColorStop(1, "rgba(10, 8, 18, 0)");
        ctx.fillStyle = leftFade;
        ctx.fillRect(0, 0, W, heroH);
        ctx.restore();

        // Soft bottom aurora glow
        const bGlow = ctx.createRadialGradient(W * 0.5, H - 60, 0, W * 0.5, H - 60, 540);
        bGlow.addColorStop(0, "rgba(124, 58, 237, 0.16)");
        bGlow.addColorStop(1, "rgba(10, 8, 18, 0)");
        ctx.fillStyle = bGlow;
        ctx.fillRect(0, heroH - 120, W, H - heroH + 120);

        // Subtle outer collector card hairline frame
        drawRoundRectPath(ctx, 18, 18, W - 36, H - 36, 38);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
        ctx.lineWidth = 2;
        ctx.stroke();

        // 2. Top-Left Official Snowglobe "EVENT SUMMARY" Badge + Hero Title & Event Period
        const emblemImg = imgMap.get(activeEvent.eventEmblem || activeEvent.appIcon512);
        const badgeText = "EVENT SUMMARY";
        ctx.font = `700 22px ${fontSans}`;
        const badgeTextW = ctx.measureText(badgeText).width;
        const bx = padX, by = 42, bh = 54, bw = (emblemImg ? 48 : 0) + badgeTextW + 46;
        drawRoundRectPath(ctx, bx, by, bw, bh, 27);
        ctx.fillStyle = "rgba(14, 11, 24, 0.80)";
        ctx.fill();
        ctx.strokeStyle = "rgba(245, 196, 81, 0.44)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        if (emblemImg) {
            drawContainImage(ctx, emblemImg, bx + 12, by + 7, 40, 40);
        }
        ctx.fillStyle = "#F5C451";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeText, bx + (emblemImg ? 60 : 22), by + bh / 2 + 1);

        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 66px ${fontDisp}`;
        ctx.textBaseline = "alphabetic";
        ctx.fillText(activeEvent.name, padX, 276);
        ctx.restore();

        ctx.fillStyle = "#E2DDF2";
        ctx.font = `600 26px ${fontSans}`;
        const periodLabel = activeEvent.eventPeriod || activeEvent.statusLabel || "Seasonal Event";
        ctx.fillText(`Play Together  ·  ${periodLabel}`, padX + 2, 316);

        // 3. Data-Driven Frosted Stat Grid (3x2 with custom event buckets, or sleek 4-across fallback!)
        const kpiCols = hasTwoKpiRows ? 3 : 4;
        const kpiW = (innerW - kpiGap * (kpiCols - 1)) / kpiCols;
        const currencyLabelUpper = `${(activeEvent.eventCurrencyShort || "CURRENCY").toUpperCase()} USED`;
        const statsGrid = hasTwoKpiRows
            ? [
                { label: "CRAFTED TOTAL", val: totalCrafted.toLocaleString(), color: "#3EC99B" },
                { label: "CRAFT TIME", val: fmtDuration(totalCompletedMins), color: "#F8F7FC" },
                { label: currencyLabelUpper, val: keysUsed.toLocaleString(), color: "#F5C451" },
                ...bucketDefs.map(b => ({ label: b.label, val: b.total.toLocaleString(), color: b.color })),
                { label: "OTHER MATERIALS", val: otherMatsUsed.toLocaleString(), color: "#D6CEF0" }
            ]
            : [
                { label: "CRAFTED TOTAL", val: totalCrafted.toLocaleString(), color: "#3EC99B" },
                { label: "CRAFT TIME", val: fmtDuration(totalCompletedMins), color: "#F8F7FC" },
                { label: currencyLabelUpper, val: keysUsed.toLocaleString(), color: "#F5C451" },
                { label: "MATERIALS USED", val: otherMatsUsed.toLocaleString(), color: "#D6CEF0" }
            ];

        statsGrid.forEach((k, idx) => {
            const col = idx % kpiCols;
            const row = Math.floor(idx / kpiCols);
            const x = padX + col * (kpiW + kpiGap);
            const y = kpiTopY + row * (kpiRowH + kpiGap);

            drawRoundRectPath(ctx, x, y, kpiW, kpiRowH, 24);
            ctx.fillStyle = row === 0 ? "rgba(20, 16, 34, 0.84)" : "rgba(24, 20, 40, 0.88)";
            ctx.fill();
            ctx.strokeStyle = row === 0 ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.10)";
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.fillStyle = "#ADA5C8";
            ctx.font = `700 18px ${fontSans}`;
            ctx.textBaseline = "top";
            ctx.fillText(k.label, x + 24, y + 20);

            ctx.fillStyle = k.color;
            let kpiSize = 46;
            ctx.font = `700 ${kpiSize}px ${fontDisp}`;
            while (kpiSize > 28 && ctx.measureText(k.val).width > kpiW - 44) {
                kpiSize -= 2;
                ctx.font = `700 ${kpiSize}px ${fontDisp}`;
            }
            const yOff = Math.round((46 - kpiSize) * 0.42);
            ctx.fillText(k.val, x + 24, y + 48 + yOff);
        });

        // 4. Unified Workshop Crafts Panel (matching headers & crafted totals for both workshops!)
        drawRoundRectPath(ctx, padX, colCardY, innerW, colCardH, 28);
        ctx.fillStyle = "rgba(24, 20, 40, 0.88)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Furniture Workshop Header (matches Mouse Workshop header style + completionist pill)
        ctx.fillStyle = "#F5C451";
        ctx.font = `700 22px ${fontSans}`;
        ctx.textBaseline = "middle";
        ctx.fillText(activeEvent.workshopTitle, padX + 28, colCardY + 46);
        const wsTitleW = ctx.measureText(activeEvent.workshopTitle).width;

        const pillTxt = `${fullSet ? "✓ " : ""}${uniqueFurnCrafted} / ${totalUniqueFurn}`;
        ctx.font = `800 18px ${fontSans}`;
        const pillW = ctx.measureText(pillTxt).width + 26;
        const px = padX + 28 + wsTitleW + 14;
        const py = colCardY + 30;
        drawRoundRectPath(ctx, px, py, pillW, 32, 16);
        ctx.fillStyle = fullSet ? "rgba(62, 201, 155, 0.18)" : "rgba(245, 196, 81, 0.14)";
        ctx.fill();
        ctx.strokeStyle = fullSet ? "rgba(62, 201, 155, 0.48)" : "rgba(245, 196, 81, 0.36)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = fullSet ? "#3EC99B" : "#F5C451";
        ctx.textAlign = "center";
        ctx.fillText(pillTxt, px + pillW / 2, py + 17);
        ctx.textAlign = "left";

        ctx.fillStyle = "#A9A1C4";
        ctx.font = `600 19px ${fontSans}`;
        ctx.textAlign = "right";
        ctx.fillText(`${totalFurnCrafts} crafted`, padX + innerW - 28, colCardY + 46);
        ctx.textAlign = "left";

        const drawCraftedStamps = (rowItems, rowY, tw, th, gap, accentRgb, borderRgba, badgeColor) => {
            if (!rowItems.length) return;
            const totalW = rowItems.length * tw + (rowItems.length - 1) * gap;
            const startX = padX + (innerW - totalW) / 2;
            rowItems.forEach((entry, i) => {
                const tx = startX + i * (tw + gap);
                drawRoundRectPath(ctx, tx, rowY, tw, th, 20);
                const tg = ctx.createRadialGradient(tx + tw / 2, rowY + th / 2, 4, tx + tw / 2, rowY + th / 2, tw * 0.72);
                tg.addColorStop(0, accentRgb);
                tg.addColorStop(1, "rgba(255, 255, 255, 0.03)");
                ctx.fillStyle = tg;
                ctx.fill();
                ctx.strokeStyle = borderRgba;
                ctx.lineWidth = 1.7;
                ctx.stroke();

                const sprite = imgMap.get(entry.image);
                if (sprite) {
                    drawContainImage(ctx, sprite, tx + 14, rowY + 10, tw - 28, th - 20);
                }

                // Consistent ×N count pill across both Furniture & Mouse Workshop stamps
                const qLabel = `×${entry.count}`;
                ctx.font = `800 18px ${fontSans}`;
                const qW = Math.max(38, ctx.measureText(qLabel).width + 16);
                const qx = tx + tw - qW - 6;
                const qy = rowY + 6;
                drawRoundRectPath(ctx, qx, qy, qW, 26, 13);
                ctx.fillStyle = "rgba(14, 11, 24, 0.90)";
                ctx.fill();
                ctx.strokeStyle = badgeColor === "#F4B46C" ? "rgba(244, 180, 108, 0.55)" : "rgba(245, 196, 81, 0.55)";
                ctx.lineWidth = 1.4;
                ctx.stroke();
                ctx.fillStyle = badgeColor;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(qLabel, qx + qW / 2, qy + 13.5);
                ctx.textAlign = "left";
            });
        };

        if (craftedFurn.length === 0) {
            ctx.fillStyle = "#9E96B8";
            ctx.font = `500 22px ${fontSans}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("Check off completed furniture on Checklist to display it here.", padX + innerW / 2, colCardY + 88 + furnGridH / 2);
            ctx.textAlign = "left";
        } else {
            drawCraftedStamps(furnRow1, colCardY + 88, fTileW, fTileH, fGap, "rgba(62, 201, 155, 0.22)", "rgba(62, 201, 155, 0.48)", "#F5C451");
            if (furnRow2.length) {
                drawCraftedStamps(furnRow2, colCardY + 88 + fTileH + fGap, fTileW, fTileH, fGap, "rgba(62, 201, 155, 0.22)", "rgba(62, 201, 155, 0.48)", "#F5C451");
            }
        }

        // Compact Pet / Mouse Workshop Icon Stamp Sub-Row (fits all 5 Mouse crafts cleanly in 1 centered row!)
        if (craftedPets.length > 0) {
            const petDivY = colCardY + 88 + furnGridH + 24;
            ctx.beginPath();
            ctx.moveTo(padX + 28, petDivY);
            ctx.lineTo(padX + innerW - 28, petDivY);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.fillStyle = "#F4B46C";
            ctx.font = `700 22px ${fontSans}`;
            ctx.textBaseline = "middle";
            ctx.fillText(activeEvent.petWorkshopTitle, padX + 28, petDivY + 32);

            ctx.fillStyle = "#A9A1C4";
            ctx.font = `600 19px ${fontSans}`;
            ctx.textAlign = "right";
            ctx.fillText(`${totalPetCrafts} crafted`, padX + innerW - 28, petDivY + 32);
            ctx.textAlign = "left";

            drawCraftedStamps(petRow1, petDivY + 58, pTileW, pTileH, pGap, "rgba(244, 180, 108, 0.20)", "rgba(244, 180, 108, 0.42)", "#F4B46C");
            if (petRow2.length) {
                drawCraftedStamps(petRow2, petDivY + 58 + pTileH + pGap, pTileW, pTileH, pGap, "rgba(244, 180, 108, 0.20)", "rgba(244, 180, 108, 0.42)", "#F4B46C");
            }
        }

        // 5. Clean Branded Footer
        const brandImg = imgMap.get(brandIconSrc);
        if (brandImg) {
            ctx.save();
            drawRoundRectPath(ctx, padX, footerY - 20, 42, 42, 11);
            ctx.clip();
            ctx.drawImage(brandImg, padX, footerY - 20, 42, 42);
            ctx.restore();
            drawRoundRectPath(ctx, padX, footerY - 20, 42, 42, 11);
            ctx.strokeStyle = "rgba(245, 196, 81, 0.45)";
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }
        ctx.fillStyle = "#F8F7FC";
        ctx.font = `600 26px ${fontDisp}`;
        ctx.textBaseline = "middle";
        ctx.fillText("PT Companion", padX + 54, footerY + 1);

        ctx.fillStyle = "#A9A1C4";
        ctx.font = `600 21px ${fontSans}`;
        ctx.textAlign = "right";
        ctx.fillText("benni33.app", padX + innerW, footerY + 1);
        ctx.textAlign = "left";
    }

    function openSummaryExportModal() {
        inspectedItemId = null;
        inspectedMaterialName = null;
        const backdrops = getSummaryBackdrops();
        if (!selectedSummaryBackdropId || !backdrops.some(b => b.id === selectedSummaryBackdropId)) {
            selectedSummaryBackdropId = backdrops[0].id;
        }
        const safeSlug = (activeEvent.name || "Event").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
        const fileName = `${safeSlug}-Summary.png`;

        // Detect mobile/OS Web Share with file support so tapping primary opens native Share Sheet (Photos/Discord/Files)
        let supportsFileShare = false;
        try {
            if (typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
                const probe = new File([new Uint8Array([137, 80, 78, 71])], "test.png", { type: "image/png" });
                supportsFileShare = navigator.canShare({ files: [probe] });
            }
        } catch {}

        document.getElementById("modalBody").innerHTML = `
            <div class="summary-modal-head">
                <h2 class="summary-modal-title">Export Summary Card</h2>
                <button type="button" class="glass-icon-btn" id="modalCloseBtn" aria-label="Close modal" style="width:34px; height:34px;">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
            ${backdrops.length > 1 ? `
                <div class="summary-backdrop-pills" id="summaryThemePills" role="tablist" aria-label="Summary card banner">
                    ${backdrops.map(b => `
                        <button type="button" role="tab" aria-selected="${b.id === selectedSummaryBackdropId}" class="summary-theme-chip ${b.id === selectedSummaryBackdropId ? "active" : ""}" data-summary-bg="${esc(b.id)}">${esc(b.label)}</button>
                    `).join("")}
                </div>
            ` : ""}
            <div class="summary-canvas-frame">
                <canvas id="summaryCardCanvas" class="summary-canvas-preview" width="1080" height="1308"></canvas>
            </div>
            <div class="summary-export-actions">
                ${supportsFileShare ? `
                    <button type="button" class="summary-export-btn primary" id="shareSummaryBtn">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                            <polyline points="16 6 12 2 8 6"></polyline>
                            <line x1="12" y1="2" x2="12" y2="15"></line>
                        </svg>
                        <span>Share / Save Image</span>
                    </button>
                    <button type="button" class="summary-export-icon-btn" id="downloadSummaryBtn" aria-label="Download PNG file" title="Download PNG file">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                        </svg>
                    </button>
                ` : `
                    <button type="button" class="summary-export-btn primary" id="downloadSummaryBtn">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                        </svg>
                        <span>Save PNG</span>
                    </button>
                `}
            </div>
        `;

        modal.classList.add("is-summary-modal", "open");
        scrim.classList.add("open");

        const canvas = document.getElementById("summaryCardCanvas");
        const activeBg = () => backdrops.find(b => b.id === selectedSummaryBackdropId) || backdrops[0];

        // Pre-build the PNG File right after each render so iOS navigator.share() fires synchronously on tap!
        let cachedPngBlob = null;
        let cachedPngFile = null;
        let renderSeq = 0;

        async function renderAndPrepareShare() {
            const seq = ++renderSeq;
            cachedPngBlob = null;
            cachedPngFile = null;
            await renderSummaryCardCanvas(canvas, activeBg());
            if (seq !== renderSeq) return;
            canvas.toBlob((blob) => {
                if (seq !== renderSeq || !blob) return;
                cachedPngBlob = blob;
                try {
                    cachedPngFile = new File([blob], fileName, { type: "image/png" });
                } catch {}
            }, "image/png");
        }

        renderAndPrepareShare();

        document.getElementById("modalCloseBtn").addEventListener("click", closeOverlays);

        const themePills = document.getElementById("summaryThemePills");
        if (themePills) {
            themePills.addEventListener("click", (e) => {
                const btn = e.target.closest("[data-summary-bg]");
                if (!btn) return;
                selectedSummaryBackdropId = btn.dataset.summaryBg;
                themePills.querySelectorAll("[data-summary-bg]").forEach(b => {
                    const active = b === btn;
                    b.classList.toggle("active", active);
                    b.setAttribute("aria-selected", String(active));
                });
                renderAndPrepareShare();
            });
        }

        function triggerDirectDownload(blob) {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            showToast("Saved Event Summary PNG!");
        }

        const dlBtn = document.getElementById("downloadSummaryBtn");
        dlBtn.addEventListener("click", () => {
            try {
                if (cachedPngBlob) {
                    triggerDirectDownload(cachedPngBlob);
                    return;
                }
                canvas.toBlob((blob) => triggerDirectDownload(blob), "image/png");
            } catch {
                showToast("Could not export PNG in this browser");
            }
        });

        const shareBtn = document.getElementById("shareSummaryBtn");
        if (shareBtn) {
            shareBtn.addEventListener("click", () => {
                // Synchronous user-gesture invocation on iOS Safari using pre-built File!
                if (cachedPngFile) {
                    navigator.share({
                        files: [cachedPngFile],
                        title: `${activeEvent.name} Summary`
                    }).catch((err) => {
                        if (err && err.name === "AbortError") return;
                        triggerDirectDownload(cachedPngBlob);
                    });
                    return;
                }
                // Fallback if user tapped before pre-build finished
                canvas.toBlob(async (blob) => {
                    if (!blob) return;
                    try {
                        const file = new File([blob], fileName, { type: "image/png" });
                        await navigator.share({
                            files: [file],
                            title: `${activeEvent.name} Summary`
                        });
                    } catch (err) {
                        if (err && err.name === "AbortError") return;
                        triggerDirectDownload(blob);
                    }
                }, "image/png");
            });
        }
    }

    if (openSummaryCardBtn) {
        openSummaryCardBtn.addEventListener("click", openSummaryExportModal);
    }

    /* =================================================================
       IN-GAME BGM JUKEBOX (Loaded from js/bgm_catalog.js)
       Lazy-loaded (preload="none"), smooth fade-in/out, MediaSession API.
       Defaults to activeEvent.bgmId -> Kaia Plaza (Day) fallback.
       ================================================================= */
    const BGM_TRACKS = typeof PT_BGM_TRACKS !== "undefined" && Array.isArray(PT_BGM_TRACKS) ? PT_BGM_TRACKS : [];

    const BGM_VOL_KEY = "pt2_bgm_volume";
    const BGM_TRACK_KEY = "pt2_bgm_track";
    const BGM_BGPLAY_KEY = "pt2_bgm_bgplay";

    const bgmAudio = document.getElementById("bgmAudio");
    const bgmPill = document.getElementById("bgmPill");
    const bgmPlayToggle = document.getElementById("bgmPlayToggle");
    const bgmPillLabel = document.getElementById("bgmPillLabel");
    const bgmMenuToggle = document.getElementById("bgmMenuToggle");
    const bgmPopover = document.getElementById("bgmPopover");
    const bgmNowCat = document.getElementById("bgmNowCat");
    const bgmNowTitle = document.getElementById("bgmNowTitle");
    const bgmPopPlayBtn = document.getElementById("bgmPopPlayBtn");
    const bgmPopPlayIcon = document.getElementById("bgmPopPlayIcon");
    const bgmVolSlider = document.getElementById("bgmVolSlider");
    const bgmVolPct = document.getElementById("bgmVolPct");
    const bgmMuteBtn = document.getElementById("bgmMuteBtn");
    const bgmBgPlayToggle = document.getElementById("bgmBgPlayToggle");
    const bgmTrackList = document.getElementById("bgmTrackList");

    const defaultTrack =
        BGM_TRACKS.find(t => (activeEvent.bgmId && t.id === activeEvent.bgmId) || t.eventId === activeEvent.id) ||
        BGM_TRACKS.find(t => t.isMainDefault) ||
        BGM_TRACKS[0] ||
        null;

    if (!defaultTrack && bgmPill) {
        bgmPill.style.display = "none";
    }

    const savedTrackId = localStorage.getItem(BGM_TRACK_KEY);
    let currentTrack = BGM_TRACKS.find(t => t.id === savedTrackId) || defaultTrack;
    let bgmCategoryFilter = "all";
    let bgmVolume = Math.max(0, Math.min(1, parseFloat(localStorage.getItem(BGM_VOL_KEY) || "0.35")));
    let bgmBackgroundPlay = localStorage.getItem(BGM_BGPLAY_KEY) === "1";
    let prevVolumeBeforeMute = bgmVolume > 0 ? bgmVolume : 0.35;
    let isBgmPlaying = false;
    let wasAutoPausedByHide = false;
    let fadeRaf = null;
    let mediaSessionBound = false;

    function supportsProgrammaticVolume() {
        const ua = navigator.userAgent || "";
        const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        if (isIOS) return false;
        try {
            const probe = document.createElement("audio");
            probe.volume = 0.5;
            return Math.abs(probe.volume - 0.5) < 0.05;
        } catch {
            return true;
        }
    }
    const canControlVolume = supportsProgrammaticVolume();
    if (!canControlVolume && bgmPopover) {
        bgmPopover.classList.add("no-volume-slider");
    }

    if (bgmBgPlayToggle) {
        bgmBgPlayToggle.checked = bgmBackgroundPlay;
    }

    function cancelAudioFade() {
        if (fadeRaf) {
            cancelAnimationFrame(fadeRaf);
            fadeRaf = null;
        }
    }

    function fadeAudioTo(targetVol, durationMs, onComplete) {
        cancelAudioFade();
        // Skip rAF fades when backgrounded/locked or on iOS where audio.volume is OS-locked read-only
        if (!canControlVolume || document.hidden || durationMs <= 0) {
            if (canControlVolume) bgmAudio.volume = Math.max(0, Math.min(1, targetVol));
            if (onComplete) onComplete();
            return;
        }
        const startVol = bgmAudio.volume;
        const startTime = performance.now();
        function step(now) {
            if (document.hidden) {
                fadeRaf = null;
                bgmAudio.volume = Math.max(0, Math.min(1, targetVol));
                if (onComplete) onComplete();
                return;
            }
            const t = Math.min(1, (now - startTime) / Math.max(1, durationMs));
            const eased = 1 - Math.pow(1 - t, 2);
            bgmAudio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * eased));
            if (t < 1) {
                fadeRaf = requestAnimationFrame(step);
            } else {
                fadeRaf = null;
                if (onComplete) onComplete();
            }
        }
        fadeRaf = requestAnimationFrame(step);
    }

    function syncMediaSessionPlaybackState() {
        if (!("mediaSession" in navigator)) return;
        try {
            navigator.mediaSession.playbackState = isBgmPlaying ? "playing" : "paused";
            if (
                typeof navigator.mediaSession.setPositionState === "function" &&
                Number.isFinite(bgmAudio.duration) &&
                bgmAudio.duration > 0
            ) {
                navigator.mediaSession.setPositionState({
                    duration: bgmAudio.duration,
                    playbackRate: bgmAudio.playbackRate || 1,
                    position: Math.min(bgmAudio.currentTime || 0, bgmAudio.duration)
                });
            }
        } catch {}
    }

    function updateMediaSession() {
        if (!("mediaSession" in navigator) || !currentTrack) return;
        try {
            const artRel = activeEvent.appIcon512 || "apple-touch-icon.png";
            const artUrl = new URL(artRel, window.location.href).href;
            navigator.mediaSession.metadata = new MediaMetadata({
                title: currentTrack.title,
                artist: "Play Together",
                album: currentTrack.badge,
                artwork: [{ src: artUrl, sizes: "512x512", type: "image/png" }]
            });
            if (!mediaSessionBound) {
                mediaSessionBound = true;
                // Always execute OS lock-screen / Control Center / Android notification actions immediately
                navigator.mediaSession.setActionHandler("play", () => {
                    wasAutoPausedByHide = false;
                    startBgm(true);
                });
                navigator.mediaSession.setActionHandler("pause", () => {
                    wasAutoPausedByHide = false;
                    pauseBgm(true);
                });
                navigator.mediaSession.setActionHandler("stop", () => {
                    wasAutoPausedByHide = false;
                    pauseBgm(true);
                });
                navigator.mediaSession.setActionHandler("previoustrack", () => stepBgmTrack(-1, true));
                navigator.mediaSession.setActionHandler("nexttrack", () => stepBgmTrack(1, true));
            }
            syncMediaSessionPlaybackState();
        } catch {}
    }

    function renderBgmUI() {
        if (!currentTrack) return;
        bgmPill.classList.toggle("is-playing", isBgmPlaying);
        bgmPlayToggle.setAttribute("aria-pressed", String(isBgmPlaying));
        bgmPlayToggle.setAttribute("aria-label", isBgmPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`);
        bgmPillLabel.textContent = isBgmPlaying ? currentTrack.title : "BGM";

        bgmNowCat.textContent = currentTrack.badge;
        bgmNowTitle.textContent = currentTrack.title;
        bgmPopPlayIcon.innerHTML = isBgmPlaying
            ? `<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>`
            : `<polygon points="6 4 20 12 6 20 6 4"></polygon>`;

        const pct = Math.round(bgmVolume * 100);
        bgmVolSlider.value = String(pct);
        bgmVolPct.textContent = `${pct}%`;
        if (bgmBgPlayToggle) bgmBgPlayToggle.checked = bgmBackgroundPlay;

        const filtered = bgmCategoryFilter === "all"
            ? BGM_TRACKS
            : BGM_TRACKS.filter(t => t.category === bgmCategoryFilter);

        bgmTrackList.innerHTML = filtered.map(t => {
            const selected = t.id === currentTrack.id;
            return `
                <button type="button" class="bgm-track-item ${selected ? "is-selected" : ""}" data-bgm-id="${esc(t.id)}">
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(t.title)}</span>
                    <span class="bgm-track-tag">${selected && isBgmPlaying ? "Playing" : esc(t.badge)}</span>
                </button>
            `;
        }).join("");
    }

    function startBgm(immediate = false) {
        if (!currentTrack) return;
        cancelAudioFade();
        const instant = immediate || document.hidden || !canControlVolume;
        if (bgmAudio.getAttribute("data-loaded-src") !== currentTrack.src) {
            bgmAudio.src = currentTrack.src;
            bgmAudio.setAttribute("data-loaded-src", currentTrack.src);
        }
        bgmAudio.volume = instant ? bgmVolume : 0;
        const playPromise = bgmAudio.play();
        isBgmPlaying = true;
        updateMediaSession();
        renderBgmUI();
        if (playPromise && typeof playPromise.then === "function") {
            playPromise.then(() => {
                if (instant) bgmAudio.volume = bgmVolume;
                else fadeAudioTo(bgmVolume, 350);
                syncMediaSessionPlaybackState();
            }).catch(() => {
                isBgmPlaying = false;
                syncMediaSessionPlaybackState();
                renderBgmUI();
            });
        } else {
            if (instant) bgmAudio.volume = bgmVolume;
            else fadeAudioTo(bgmVolume, 350);
        }
    }

    function pauseBgm(immediate = false) {
        cancelAudioFade();
        isBgmPlaying = false;
        syncMediaSessionPlaybackState();
        renderBgmUI();
        if (immediate || document.hidden || !canControlVolume) {
            bgmAudio.pause();
            if (canControlVolume) bgmAudio.volume = bgmVolume;
            return;
        }
        fadeAudioTo(0, 220, () => {
            if (!isBgmPlaying) {
                bgmAudio.pause();
                bgmAudio.volume = bgmVolume;
            }
        });
    }

    function selectBgmTrack(trackId, autoStart = true, immediate = false) {
        const found = BGM_TRACKS.find(t => t.id === trackId);
        if (!found) return;
        const wasSame = found.id === currentTrack.id;
        currentTrack = found;
        try { localStorage.setItem(BGM_TRACK_KEY, found.id); } catch {}

        if (wasSame && autoStart) {
            if (isBgmPlaying) pauseBgm(immediate);
            else startBgm(immediate);
            return;
        }

        if (autoStart || isBgmPlaying) {
            if (immediate || document.hidden || !canControlVolume) {
                cancelAudioFade();
                bgmAudio.pause();
                startBgm(true);
            } else {
                fadeAudioTo(0, 140, () => {
                    bgmAudio.pause();
                    startBgm(false);
                });
            }
        } else {
            updateMediaSession();
            renderBgmUI();
        }
    }

    function stepBgmTrack(delta, immediate = false) {
        const idx = BGM_TRACKS.findIndex(t => t.id === currentTrack.id);
        const next = BGM_TRACKS[(idx + delta + BGM_TRACKS.length) % BGM_TRACKS.length];
        selectBgmTrack(next.id, true, immediate);
    }

    // Keep UI & OS lock-screen buttons strictly in sync with native <audio> state (calls, AirPods, OS pause)
    bgmAudio.addEventListener("play", () => {
        if (!isBgmPlaying) {
            isBgmPlaying = true;
            renderBgmUI();
        }
        syncMediaSessionPlaybackState();
    });
    bgmAudio.addEventListener("pause", () => {
        if (isBgmPlaying) {
            isBgmPlaying = false;
            renderBgmUI();
        }
        syncMediaSessionPlaybackState();
    });
    bgmAudio.addEventListener("loadedmetadata", syncMediaSessionPlaybackState);

    // Pause cleanly when leaving/locking unless user opted into Background Play
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (!bgmBackgroundPlay && isBgmPlaying) {
                wasAutoPausedByHide = true;
                pauseBgm(true);
            }
        } else if (wasAutoPausedByHide) {
            wasAutoPausedByHide = false;
            startBgm(false);
        }
    });

    function setBgmPopoverOpen(open) {
        bgmPopover.classList.toggle("open", open);
        bgmPill.classList.toggle("menu-open", open);
        bgmMenuToggle.setAttribute("aria-expanded", String(open));
    }

    bgmPlayToggle.addEventListener("click", () => {
        wasAutoPausedByHide = false;
        if (isBgmPlaying) pauseBgm();
        else startBgm();
    });
    bgmPopPlayBtn.addEventListener("click", () => {
        wasAutoPausedByHide = false;
        if (isBgmPlaying) pauseBgm();
        else startBgm();
    });
    document.getElementById("bgmPrevBtn").addEventListener("click", () => stepBgmTrack(-1));
    document.getElementById("bgmNextBtn").addEventListener("click", () => stepBgmTrack(1));

    if (bgmBgPlayToggle) {
        bgmBgPlayToggle.addEventListener("change", () => {
            bgmBackgroundPlay = bgmBgPlayToggle.checked;
            try { localStorage.setItem(BGM_BGPLAY_KEY, bgmBackgroundPlay ? "1" : "0"); } catch {}
        });
    }

    bgmMenuToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        setBgmPopoverOpen(!bgmPopover.classList.contains("open"));
    });

    document.addEventListener("click", (e) => {
        if (bgmPopover.classList.contains("open") && !e.target.closest(".nav-right")) {
            setBgmPopoverOpen(false);
        }
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && bgmPopover.classList.contains("open")) {
            setBgmPopoverOpen(false);
        }
    });

    bgmVolSlider.addEventListener("input", () => {
        bgmVolume = Math.max(0, Math.min(1, Number(bgmVolSlider.value) / 100));
        if (bgmVolume > 0) prevVolumeBeforeMute = bgmVolume;
        if (isBgmPlaying) bgmAudio.volume = bgmVolume;
        bgmVolPct.textContent = `${Math.round(bgmVolume * 100)}%`;
        try { localStorage.setItem(BGM_VOL_KEY, String(bgmVolume)); } catch {}
    });

    bgmMuteBtn.addEventListener("click", () => {
        if (bgmVolume > 0) {
            prevVolumeBeforeMute = bgmVolume;
            bgmVolume = 0;
        } else {
            bgmVolume = prevVolumeBeforeMute || 0.35;
        }
        if (isBgmPlaying) bgmAudio.volume = bgmVolume;
        try { localStorage.setItem(BGM_VOL_KEY, String(bgmVolume)); } catch {}
        renderBgmUI();
    });

    document.getElementById("bgmFilterRow").addEventListener("click", (e) => {
        const chip = e.target.closest("[data-bgm-cat]");
        if (!chip) return;
        bgmCategoryFilter = chip.dataset.bgmCat;
        document.querySelectorAll("[data-bgm-cat]").forEach(c => c.classList.toggle("active", c === chip));
        renderBgmUI();
    });

    bgmTrackList.addEventListener("click", (e) => {
        const item = e.target.closest("[data-bgm-id]");
        if (item) selectBgmTrack(item.dataset.bgmId, true);
    });

    bgmAudio.addEventListener("error", () => {
        const fallback = BGM_TRACKS.find(t => t.isMainDefault);
        if (fallback && currentTrack.id !== fallback.id) {
            currentTrack = fallback;
            startBgm();
        } else {
            isBgmPlaying = false;
            syncMediaSessionPlaybackState();
            renderBgmUI();
        }
    });

    renderBgmUI();

    /* =================================================================
       ADD TO HOME SCREEN / PWA INSTALL (1-Tap Android + Guided iOS Sheet)
       Auto-hidden whenever already launched as a Home Screen web app.
       ================================================================= */
    (function initInstallApp() {
        const installBtn = document.getElementById("installAppBtn");
        const installLabel = document.getElementById("installAppLabel");
        const installBadge = document.getElementById("installAppBadge");
        if (!installBtn) return;

        // Register minimal pass-through SW so Android/Chromium fires beforeinstallprompt
        if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
            navigator.serviceWorker.register("./sw.js").catch(() => {});
        }

        const isStandalone =
            (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
            window.navigator.standalone === true;
        if (isStandalone) return;

        const ua = navigator.userAgent || "";
        const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        const isInAppBrowser = /Instagram|FBAN|FBAV|Discord|Musical_ly|BytedanceWebview|TikTok|Line\/|MicroMessenger/i.test(ua);
        let deferredPrompt = null;

        function showIosInstallModal() {
            const modalBodyEl = document.getElementById("modalBody");
            const activeEvIcon = (getActiveEventConfig().appIcon180 || activeEvent.appIcon180 || "apple-touch-icon.png");
            modalBodyEl.innerHTML = `
                <div class="modal-head">
                    <div class="modal-title-row">
                        <img src="${esc(activeEvIcon)}" alt="" style="width:46px; height:46px; border-radius:12px; border:1px solid rgba(245,196,81,0.42);">
                        <div>
                            <h3 class="modal-name">Add to Home Screen</h3>
                            <div style="font-size:0.78rem; color:var(--text-muted); margin-top:2px;">Full-screen app experience on iOS</div>
                        </div>
                    </div>
                    <button type="button" class="glass-icon-btn" id="closeModalBtn" aria-label="Close install guide" style="width:34px; height:34px;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
                <div class="install-guide-list">
                    <div class="install-guide-step">
                        <span class="install-step-icon" aria-hidden="true">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                                <polyline points="16 6 12 2 8 6"></polyline>
                                <line x1="12" y1="2" x2="12" y2="15"></line>
                            </svg>
                        </span>
                        <div><strong>1.</strong> Tap the <strong>Share</strong> button in Safari's bottom bar.</div>
                    </div>
                    <div class="install-guide-step">
                        <span class="install-step-icon" aria-hidden="true">
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="4"></rect>
                                <line x1="12" y1="8" x2="12" y2="16"></line>
                                <line x1="8" y1="12" x2="16" y2="12"></line>
                            </svg>
                        </span>
                        <div><strong>2.</strong> Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</div>
                    </div>
                </div>
                ${isInAppBrowser ? `<div class="install-guide-note">It looks like you opened this inside an in-app browser. Tap the menu and choose <strong>Open in Safari</strong> first so iOS shows the Add to Home Screen option.</div>` : ""}
            `;
            scrim.classList.add("open");
            modal.classList.add("open");
            const closeBtn = document.getElementById("closeModalBtn");
            if (closeBtn) closeBtn.addEventListener("click", closeOverlays);
        }

        if (isIOS) {
            installBtn.style.display = "flex";
            if (installLabel) installLabel.textContent = "Add to Home Screen";
            if (installBadge) installBadge.textContent = "iOS";
        }

        window.addEventListener("beforeinstallprompt", (e) => {
            e.preventDefault();
            deferredPrompt = e;
            installBtn.style.display = "flex";
            if (installLabel) installLabel.textContent = "Install App";
            if (installBadge) installBadge.textContent = "1-Tap";
        });

        window.addEventListener("appinstalled", () => {
            deferredPrompt = null;
            installBtn.style.display = "none";
            showToast("Installed PT Companion to Home Screen!");
        });

        installBtn.addEventListener("click", async () => {
            closeOverlays();
            if (deferredPrompt) {
                try {
                    deferredPrompt.prompt();
                    const res = await deferredPrompt.userChoice;
                    if (res && res.outcome === "accepted") {
                        installBtn.style.display = "none";
                    }
                } catch {}
                deferredPrompt = null;
            } else if (isIOS) {
                showIosInstallModal();
            }
        });
    })();

    // Apply active/selected event metadata dynamically from event_registry.js
    const heroArtImg = document.getElementById("heroArtImg");
    const heroPatchLink = document.getElementById("heroPatchLink");
    const drawerEventName = document.getElementById("drawerEventName");
    const drawerBrandIcon = document.getElementById("drawerBrandIcon");
    const statsEmblemMini = document.getElementById("statsEmblemMini");
    const sortCurrencyOption = document.getElementById("sortCurrencyOption");

    function applyEventUI() {
        document.title = `PlayTogether Companion — ${activeEvent.name}`;
        if (heroArtImg && activeEvent.heroImage) {
            heroArtImg.src = activeEvent.heroImage;
            heroArtImg.alt = `${activeEvent.name} Key Art`;
        }
        if (heroPatchLink) {
            if (activeEvent.patchNotesUrl) {
                heroPatchLink.href = activeEvent.patchNotesUrl;
                heroPatchLink.style.display = "inline-flex";
            } else {
                heroPatchLink.style.display = "none";
            }
        }
        document.getElementById("heroTitle").textContent = activeEvent.name;
        if (drawerEventName) drawerEventName.textContent = activeEvent.name;
        if (drawerBrandIcon) {
            drawerBrandIcon.src = activeEvent.appIcon180 || activeEvent.eventEmblem || "apple-touch-icon.png";
        }
        if (statsEmblemMini) {
            if (activeEvent.eventEmblem) {
                statsEmblemMini.src = activeEvent.eventEmblem;
                statsEmblemMini.style.display = "";
            } else {
                statsEmblemMini.style.display = "none";
            }
        }
        if (activeEvent.tagline) document.getElementById("heroSub").textContent = activeEvent.tagline;
        document.getElementById("workshopFurnLabel").textContent = activeEvent.workshopTitle;
        document.getElementById("workshopPetLabel").textContent = activeEvent.petWorkshopTitle;
        if (sortCurrencyOption) {
            sortCurrencyOption.textContent = `Sort: Most ${activeEvent.eventCurrencyShort || "Keys"}`;
        }

        const archived = typeof isArchivedEvent === "function" && isArchivedEvent(activeEvent);
        if (archiveBanner) {
            archiveBanner.style.display = archived ? "flex" : "none";
            if (archived && archiveBannerText) {
                archiveBannerText.textContent = `Viewing Archived Event · ${activeEvent.name}`;
            }
        }

        renderLoreFilterPills();
        renderDrawerEventIndex();
        updateCountdown();
    }

    function switchEvent(nextEventId, silent = false) {
        if (!PT_EVENTS.some(ev => ev.id === nextEventId)) return;
        loadEventContext(nextEventId);

        // Reset transient view filters while preserving each event's saved progress
        state.category = "furniture";
        state.search = "";
        state.selectedOnly = false;
        state.sort = "default";
        state.loreFilter = "all";
        hasCelebratedCompletion = false;
        selectedSummaryBackdropId = null;

        itemSearchInput.value = "";
        if (calcToolbarControls) calcToolbarControls.classList.remove("search-open");
        document.getElementById("selectedOnlyBtn").classList.remove("is-on");
        document.getElementById("selectedOnlyBtn").setAttribute("aria-pressed", "false");
        document.getElementById("sortSelect").value = "default";

        workshopRail.querySelectorAll(".sub-pill-btn").forEach(b => {
            const isFurn = b.dataset.cat === "furniture";
            b.classList.toggle("active", isFurn);
            b.setAttribute("aria-selected", String(isFurn));
        });

        try {
            const url = new URL(window.location.href);
            if (activeEvent.id === PT_ACTIVE_EVENT_ID) url.searchParams.delete("event");
            else url.searchParams.set("event", activeEvent.id);
            window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        } catch {}

        applyEventUI();
        syncAll();
        requestAnimationFrame(() => {
            syncPillsInitial();
            const activeLoreBtn = loreRail.querySelector(".sub-pill-btn.active");
            if (activeLoreBtn) lorePill.positionTo(activeLoreBtn, false);
            updateScrollTopButton();
            updateMobileScrollSheen();
        });

        if (!silent) {
            const archived = typeof isArchivedEvent === "function" && isArchivedEvent(activeEvent);
            showToast(archived ? `Viewing Archive: ${activeEvent.name}` : `Switched to ${activeEvent.name}`);
        }
    }

    applyEventUI();
    setInterval(() => { updateCountdown(); renderDockAndBadge(); }, 60000);
    syncAll();
    updateScrollTopButton();
    requestAnimationFrame(updateMobileScrollSheen);

    // Handle incoming 1-tap share links (?sync=PT2:...) safely via preview + Apply
    (function checkIncomingSyncLink() {
        try {
            const url = new URL(window.location.href);
            const incoming = url.searchParams.get("sync");
            if (!incoming) return;
            url.searchParams.delete("sync");
            window.history.replaceState({}, "", url.pathname + url.search + url.hash);
            switchTab("checklist");
            setImportOpen(true);
            syncCodeInput.value = incoming.trim();
            updateImportPreview();
            setTimeout(() => {
                syncCard.scrollIntoView({ behavior: "smooth", block: "center" });
                if (!applySyncBtn.disabled) applySyncBtn.focus();
            }, 200);
        } catch {}
    })();

    function syncPillsInitial() {
        const activeNav = primaryRail.querySelector(".pill-nav-btn.active");
        const activeSub = workshopRail.querySelector(".sub-pill-btn.active");
        if (activeNav) primaryPill.positionTo(activeNav, false);
        if (activeSub) workshopPill.positionTo(activeSub, false);
    }
    syncPillsInitial();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncPillsInitial);
    window.addEventListener("load", syncPillsInitial);
})();
