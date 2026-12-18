(function () {
    "use strict";

    const CRAFT_SLOTS = 4;
    const activeEvent = getEventById(PT_ACTIVE_EVENT_ID);
    const dataset = getEventDataset(activeEvent);
    const allItems = [...dataset.items, ...dataset.pets];

    // Build Material Metadata Index (event glossary + core glossary)
    const glossaryMap = new Map();
    [...dataset.glossary, ...(typeof coreGlossary !== "undefined" ? coreGlossary : [])].forEach(entry => {
        if (!entry || !entry.name) return;
        if (!glossaryMap.has(entry.name) || (!glossaryMap.get(entry.name).image && entry.image)) {
            glossaryMap.set(entry.name, entry);
        }
    });

    /* =================================================================
       PRODUCTION PERSISTENCE & LOSSLESS v2 -> v3 MIGRATION
       - Preserves existing live users' pt2_<event>_quantities, completed,
         and owned keys with ZERO data loss.
       - Legacy v2 stored `quantities` as "remaining" (decremented on craft).
         v3 stores `quantities` as static project goals (remaining = goal - done).
         One-time migration computes goal = legacyRemaining + legacyCompleted.
       ================================================================= */
    const STORE_QTY = `pt2_${activeEvent.id}_quantities`;
    const STORE_DONE = `pt2_${activeEvent.id}_completed`;
    const STORE_OWNED = `pt2_${activeEvent.id}_owned`;
    const STORE_SCHEMA = `pt2_${activeEvent.id}_schema_version`;
    const CURRENT_SCHEMA_VERSION = "3";

    function loadJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function loadAndMigrateState() {
        const rawQty = loadJson(STORE_QTY, {});
        const rawDone = loadJson(STORE_DONE, {});
        const rawOwned = loadJson(STORE_OWNED, {});
        let schemaVer = null;
        try { schemaVer = localStorage.getItem(STORE_SCHEMA); } catch {}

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
                localStorage.setItem(STORE_QTY, JSON.stringify(quantities));
                localStorage.setItem(STORE_DONE, JSON.stringify(completed));
                localStorage.setItem(STORE_OWNED, JSON.stringify(owned));
                localStorage.setItem(STORE_SCHEMA, CURRENT_SCHEMA_VERSION);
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
            try { localStorage.setItem(STORE_SCHEMA, CURRENT_SCHEMA_VERSION); } catch {}
        }

        return { quantities, completed, owned };
    }

    const migrated = loadAndMigrateState();
    const state = {
        tab: "calculator",
        category: "furniture",
        search: "",
        selectedOnly: false,
        sort: "default",
        loreFilter: "all",
        quantities: migrated.quantities,
        completed: migrated.completed,
        owned: migrated.owned
    };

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

    function showToast(message, undoFn) {
        if (toastTimer) clearTimeout(toastTimer);
        pendingUndoAction = undoFn || null;
        toastMsg.textContent = message;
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
        if (!activeEvent.endUtcISO) {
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

        // Glanceable Event Currency Pill (subtracts owned!)
        const currEl = document.getElementById("dockCurrencyPill");
        const currName = activeEvent.eventCurrency;
        const totalCurr = q.totals[currName] || 0;
        if (totalCurr > 0) {
            const ownedCurr = state.owned[currName] || 0;
            const remCurr = Math.max(0, totalCurr - ownedCurr);
            const meta = glossaryMap.get(currName);
            currEl.classList.toggle("is-ready", remCurr === 0);
            currEl.innerHTML = `${meta && meta.image ? `<img src="${esc(meta.image)}" alt="">` : ""}<span>${remCurr === 0 ? "✓ 0" : remCurr.toLocaleString()}</span>`;
            currEl.title = `${currName}: ${remCurr.toLocaleString()} remaining (Need ${totalCurr.toLocaleString()}, Have ${ownedCurr.toLocaleString()})`;
            currEl.style.display = "inline-flex";
        } else {
            currEl.style.display = "none";
        }

        // Grouped Material Tiles inside expandable drawer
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

        const inner = document.getElementById("dockMaterialsInner");
        if (!entries.length) {
            inner.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; padding:6px 0;">Select items on Calculator to see required materials and track what you already own.</div>`;
        } else {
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
                                            <div class="dock-mat-name" title="${esc(m.name)}">${esc(m.name)}</div>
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

        if (nextBadgeKey !== lastNavBadgeKey) {
            lastNavBadgeKey = nextBadgeKey;
            requestAnimationFrame(() => {
                const activeBtn = primaryRail.querySelector(".pill-nav-btn.active");
                if (activeBtn) primaryPill.positionTo(activeBtn, false);
            });
        }
    }

    /* =================================================================
       RENDER: CALCULATOR TAB
       ================================================================= */
    function renderCalculator() {
        document.getElementById("furnitureCountBadge").textContent = dataset.items.length;
        document.getElementById("petsCountBadge").textContent = dataset.pets.length;

        let list = state.category === "furniture" ? [...dataset.items] : [...dataset.pets];
        const qText = state.search.trim().toLowerCase();

        if (qText) {
            list = list.filter(it =>
                it.name.toLowerCase().includes(qText) ||
                Object.keys(it.mats || {}).some(m => m.toLowerCase().includes(qText))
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
            grid.innerHTML = `<div class="section-card" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">${state.selectedOnly ? "No queued items in this workshop yet. Toggle Selected Only off to browse all crafts." : "No matching crafts found."}</div>`;
            return;
        }

        grid.innerHTML = list.map(item => {
            const goal = state.quantities[item.id] || 0;
            const done = Math.min(goal, state.completed[item.id] || 0);
            const allDone = goal > 0 && done >= goal;
            const keys = (item.mats && item.mats[activeEvent.eventCurrency]) || 0;
            const otherMats = Object.entries(item.mats || {}).filter(([m]) => m !== activeEvent.eventCurrency);

            return `
                <article class="craft-card ${goal > 0 ? "has-qty" : ""} ${allDone ? "is-all-crafted" : ""} ${item.type === "pet" ? "is-pet" : ""}" data-id="${esc(item.id)}">
                    <div class="craft-stage" data-inspect-item="${esc(item.id)}">
                        <div class="craft-stage-badges">
                            <span class="meta-tag stage-pill tabular">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>
                                ${esc(fmtDuration(item.timeMinutes))}
                            </span>
                            <span class="meta-tag key-tag stage-pill tabular">${keys.toLocaleString()} Keys</span>
                        </div>
                        <img class="craft-stage-img" src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" decoding="async">
                    </div>

                    <div class="craft-body">
                        <h3 class="craft-name" data-inspect-item="${esc(item.id)}">${esc(item.name)}</h3>
                        <div class="mat-preview-row">
                            ${otherMats.map(([mName, mAmt]) => {
                                const g = glossaryMap.get(mName);
                                return `
                                    <span class="mat-mini-chip tabular" data-open-material="${esc(mName)}" title="Tap to track owned ${esc(mName)}">
                                        ${g && g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy" decoding="async">` : ""}
                                        <span>${esc(mName)}</span>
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
                                <div class="checklist-row ${complete ? "is-complete" : ""}" data-check-item="${esc(item.id)}" role="button" tabindex="0" aria-pressed="${complete}" aria-label="${esc(item.name)}: ${done} of ${goal} crafted">
                                    <div class="checklist-left">
                                        <span class="checklist-thumb" data-inspect-item="${esc(item.id)}">
                                            <img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" decoding="async">
                                        </span>
                                        <div>
                                            <div class="checklist-name">${esc(item.name)}</div>
                                            <div class="checklist-sub tabular" data-row-sub="${esc(item.id)}">
                                                ${goal > 1 ? `${done} of ${goal} crafted · ` : (complete ? "Crafted · " : "")}${esc(fmtDuration(item.timeMinutes))}
                                            </div>
                                        </div>
                                    </div>
                                    <button type="button" class="check-draw-btn ${complete ? "is-checked" : ""}" data-check-item="${esc(item.id)}" aria-label="${complete ? `Reset ${esc(item.name)} check` : `Check off ${esc(item.name)}`}">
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
        row.setAttribute("aria-pressed", String(complete));
        row.setAttribute("aria-label", `${item.name}: ${done} of ${goal} crafted`);

        const subEl = row.querySelector(`[data-row-sub="${itemId}"]`);
        if (subEl) {
            subEl.textContent = `${goal > 1 ? `${done} of ${goal} crafted · ` : (complete ? "Crafted · " : "")}${fmtDuration(item.timeMinutes)}`;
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
       RENDER: LIFETIME STATS TAB (Full Live Parity)
       ================================================================= */
    function renderStats() {
        let totalItems = 0, totalFurn = 0, totalPets = 0, totalTime = 0;
        const craftsList = [];
        const crittersUsed = {};
        const matsUsed = {};

        allItems.forEach(item => {
            const count = state.completed[item.id] || 0;
            if (count <= 0) return;
            totalItems += count;
            totalTime += (item.timeMinutes || 0) * count;
            const isPet = dataset.pets.some(p => p.id === item.id);
            if (isPet) totalPets += count;
            else totalFurn += count;

            craftsList.push({ name: item.name, count, image: item.image });
            if (item.mats) {
                Object.entries(item.mats).forEach(([mat, qty]) => {
                    const sum = qty * count;
                    if (Array.isArray(activeEvent.critters) && activeEvent.critters.includes(mat)) {
                        crittersUsed[mat] = (crittersUsed[mat] || 0) + sum;
                    } else {
                        matsUsed[mat] = (matsUsed[mat] || 0) + sum;
                    }
                });
            }
        });

        const totalCritters = Object.values(crittersUsed).reduce((a, b) => a + b, 0);
        const totalMats = Object.values(matsUsed).reduce((a, b) => a + b, 0);

        document.getElementById("statsKpiGrid").innerHTML = `
            <div class="kpi-card"><div class="kpi-label">Items Crafted</div><div class="kpi-num tabular" style="color:var(--accent-gold);">${totalItems.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-label">Total Craft Time</div><div class="kpi-num tabular">${esc(fmtDuration(totalTime))}</div></div>
            <div class="kpi-card"><div class="kpi-label">Critters Used</div><div class="kpi-num tabular" style="color:var(--accent-rose);">${totalCritters.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-label">Materials Used</div><div class="kpi-num tabular" style="color:var(--accent-mint);">${totalMats.toLocaleString()}</div></div>
        `;

        craftsList.sort((a, b) => b.count - a.count);
        const sortedCritters = Object.entries(crittersUsed).map(([name, count]) => ({ name, count, image: (glossaryMap.get(name) || {}).image })).sort((a, b) => b.count - a.count);
        const sortedMats = Object.entries(matsUsed).map(([name, count]) => ({ name, count, image: (glossaryMap.get(name) || {}).image })).sort((a, b) => b.count - a.count);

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

        const overviewCard = `
            <div class="section-card" style="margin-bottom:0;">
                <h3 class="section-title" style="margin-bottom:10px;">Workshop Overview</h3>
                <div class="stat-list-row"><span class="stat-list-left">Furniture Crafted</span><span class="stat-list-val tabular">${totalFurn.toLocaleString()}</span></div>
                <div class="stat-list-row"><span class="stat-list-left">Pets &amp; Supplements</span><span class="stat-list-val tabular">${totalPets.toLocaleString()}</span></div>
                <div class="stat-list-row"><span class="stat-list-left">Active Event</span><span class="stat-list-val">${esc(activeEvent.name)}</span></div>
            </div>
        `;

        document.getElementById("statsCardsGrid").innerHTML =
            overviewCard +
            buildCard("Crafts Breakdown", craftsList, "Check off items in Checklist to track stats.") +
            buildCard("Critters Caught", sortedCritters, "No critters consumed yet.") +
            buildCard("Resources Consumed", sortedMats, "No materials consumed yet.");
    }

    /* =================================================================
       RENDER: MATERIALS & LORE (Full 4-Section Clickable Catalog)
       ================================================================= */
    function renderLore() {
        const usedNames = new Set();
        allItems.forEach(item => {
            if (item.mats) Object.keys(item.mats).forEach(m => usedNames.add(m));
        });
        const eventGlossaryNames = new Set(dataset.glossary.map(g => g.name));
        const usedCore = (typeof coreGlossary !== "undefined" ? coreGlossary : []).filter(
            c => usedNames.has(c.name) && !eventGlossaryNames.has(c.name)
        );

        const sections = [
            { key: "ev_mats", title: "Event Currency, Critters & Relics", color: "var(--accent-gold)", list: dataset.glossary, isCraft: false },
            { key: "core_used", title: "Core Materials Used in This Event", color: "var(--accent-mint)", list: usedCore, isCraft: false },
            { key: "ev_furn", title: `${activeEvent.workshopTitle} Lore`, color: "var(--accent-gold)", list: dataset.items, isCraft: true },
            { key: "ev_pets", title: `${activeEvent.petWorkshopTitle} Lore`, color: "var(--accent-pet)", list: dataset.pets, isCraft: true }
        ].filter(sec => state.loreFilter === "all" || state.loreFilter === sec.key);

        const container = document.getElementById("loreSectionsContainer");
        container.innerHTML = sections.map(sec => {
            if (!sec.list.length) return "";
            return `
                <h2 class="lore-section-heading" style="color:${sec.color};">${esc(sec.title)} (${sec.list.length})</h2>
                <div class="lore-grid">
                    ${sec.list.map(entry => {
                        const owned = !sec.isCraft ? (state.owned[entry.name] || 0) : 0;
                        return `
                            <article class="lore-card" ${sec.isCraft ? `data-inspect-item="${esc(entry.id)}"` : `data-open-material="${esc(entry.name)}"`} role="button" tabindex="0">
                                ${entry.image ? `<div class="lore-pedestal ${sec.key === "ev_pets" ? "is-pet" : ""}"><img src="${esc(entry.image)}" alt="${esc(entry.name)}" loading="lazy" decoding="async"></div>` : ""}
                                <div style="min-width:0; flex:1;">
                                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                        <div style="font-family:var(--font-display); font-weight:600; font-size:0.98rem;">${esc(entry.name)}</div>
                                        ${owned > 0 ? `<span class="meta-tag tabular" style="color:var(--accent-mint); background:var(--accent-mint-soft);">Own ${owned.toLocaleString()}</span>` : ""}
                                    </div>
                                    ${entry.source ? `<span class="lore-source">${esc(entry.source)}</span>` : ""}
                                    ${entry.timeMinutes ? `<span class="lore-source tabular">${esc(fmtDuration(entry.timeMinutes))}</span>` : ""}
                                    ${entry.lore ? `<p class="lore-text">${esc(entry.lore)}</p>` : ""}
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
        modal.classList.remove("open");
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
                <h2 class="modal-hero-title">${esc(item.name)}</h2>
                <span class="meta-tag tabular">${esc(fmtDuration(item.timeMinutes))} craft time</span>
            </div>
            ${item.lore ? `<p class="modal-lore-quote">"${esc(item.lore)}"</p>` : ""}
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
                                    <div class="dock-mat-name">${esc(mName)}</div>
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
                <h2 class="modal-hero-title">${esc(entry.name)}</h2>
                ${entry.source ? `<span class="lore-source" style="margin:0;">${esc(entry.source)}</span>` : ""}
            </div>
            ${entry.lore ? `<p class="modal-lore-quote">"${esc(entry.lore)}"</p>` : ""}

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
            syncAll();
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
            showToast("Cleared owned material counts", () => {
                state.owned = snap;
                saveState();
                renderDockAndBadge();
                if (state.tab === "lore") renderLore();
            });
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
            const nextDone = prevDone >= goal ? 0 : prevDone + 1;

            state.completed[id] = nextDone;
            saveState();
            updateChecklistRowInPlace(id);
            renderDockAndBadge();

            const msg = nextDone === 0
                ? `Unchecked ${item ? item.name : "item"}`
                : (nextDone >= goal ? `Completed ${item ? item.name : "item"}` : `Crafted ${item ? item.name : "item"} (${nextDone}/${goal})`);

            showToast(msg, () => {
                state.completed[id] = prevDone;
                saveState();
                updateChecklistRowInPlace(id);
                renderDockAndBadge();
            });
        }
    });

    // Keyboard support for Checklist rows (Enter / Space)
    document.addEventListener("keydown", e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const row = e.target.closest(".checklist-row[data-check-item]");
        if (row) {
            e.preventDefault();
            row.click();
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
        syncAll();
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
        syncAll();
        const label = state.category === "furniture" ? activeEvent.workshopTitle : activeEvent.petWorkshopTitle;
        showToast(`Added +1 of each in ${label}`, () => {
            state.quantities = snap;
            syncAll();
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
            syncAll();
            showToast(`Reset ${activeEvent.name} progress`, () => {
                state.quantities = snapQ;
                state.completed = snapD;
                state.owned = snapO;
                syncAll();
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
        dockToggleBtn.setAttribute("aria-expanded", String(open));
        document.getElementById("dockToggleText").textContent = open ? "Hide" : "Materials";
        updateScrollTopButton();
    });

    document.getElementById("drawerOpenBtn").addEventListener("click", () => {
        scrim.classList.add("open");
        drawer.classList.add("open");
    });
    document.getElementById("drawerCloseBtn").addEventListener("click", closeOverlays);
    scrim.addEventListener("click", closeOverlays);
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeOverlays(); });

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
    const validItemIds = new Set(allItems.map(i => i.id));
    const syncCard = document.getElementById("syncTransferCard");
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

    function parseSaveCode(rawInput) {
        const trimmed = String(rawInput || "").trim();
        if (!trimmed) return { empty: true };
        try {
            let jsonText = trimmed;
            if (trimmed.toUpperCase().startsWith("PT2:")) {
                jsonText = base64UrlToUtf8(trimmed.slice(4).replace(/\s+/g, ""));
            }
            const parsed = JSON.parse(jsonText);
            if (!parsed || typeof parsed !== "object") {
                return { error: "Unrecognized save code format." };
            }
            if (parsed.e && parsed.e !== activeEvent.id) {
                return { error: `This code is for "${parsed.e}", not ${activeEvent.name}.` };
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
            modalBody.innerHTML = `
                <div class="modal-head">
                    <div class="modal-title-row">
                        <img src="${esc(activeEvent.appIcon180 || "Images/MusicBoxVillage/app-icon-180.png")}" alt="" style="width:46px; height:46px; border-radius:12px; border:1px solid rgba(245,196,81,0.42);">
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

    // Init active event metadata dynamically from event_registry.js
    const heroArtImg = document.getElementById("heroArtImg");
    const heroPatchLink = document.getElementById("heroPatchLink");
    if (heroArtImg && activeEvent.heroImage) {
        heroArtImg.src = activeEvent.heroImage;
        heroArtImg.alt = `${activeEvent.name} Key Art`;
        if (activeEvent.heroPosition) heroArtImg.style.objectPosition = activeEvent.heroPosition;
    }
    if (heroPatchLink && activeEvent.patchNotesUrl) {
        heroPatchLink.href = activeEvent.patchNotesUrl;
    }
    document.getElementById("heroTitle").textContent = activeEvent.name;
    const drawerEventName = document.getElementById("drawerEventName");
    if (drawerEventName) drawerEventName.textContent = activeEvent.name;
    if (activeEvent.tagline) document.getElementById("heroSub").textContent = activeEvent.tagline;
    document.getElementById("workshopFurnLabel").textContent = activeEvent.workshopTitle;
    document.getElementById("workshopPetLabel").textContent = activeEvent.petWorkshopTitle;
    updateCountdown();
    setInterval(() => { updateCountdown(); renderDockAndBadge(); }, 60000);
    syncAll();
    updateScrollTopButton();
    requestAnimationFrame(updateMobileScrollSheen);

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
