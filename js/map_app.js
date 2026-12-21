/* =====================================================================
   PLAYTOGETHER COMPANION — INTERACTIVE MAP ENGINE
   - Smooth touch pinch-to-zoom, drag-to-pan & mouse-wheel zoom
   - Live Event Progress bridge (reads pt2_<event>_* from localStorage!)
   - Slide-up Bottom Sheet with official worldmap preview photos
   - Hidden ?pinhelper=1 mode for 1-click coordinate capture
   - Full 22-Language Support via window.PT_I18N
   ===================================================================== */

(function () {
    const zones = Array.isArray(window.PT_MAP_ZONES) ? window.PT_MAP_ZONES : [];
    if (!zones.length) return;

    const activeEvent = typeof getActiveEventConfig === "function" ? getActiveEventConfig() : null;
    const dataset = activeEvent && typeof getEventDataset === "function" ? getEventDataset(activeEvent) : { items: [], pets: [], glossary: [] };
    const allItems = [...(dataset.items || []), ...(dataset.pets || [])];
    const glossaryMap = new Map();
    if (typeof coreGlossary !== "undefined" && Array.isArray(coreGlossary)) {
        coreGlossary.forEach(g => glossaryMap.set(g.name, g));
    }
    (dataset.glossary || []).forEach(g => glossaryMap.set(g.name, g));

    const pinHelperMode = (() => {
        try { return new URL(window.location.href).searchParams.get("pinhelper") === "1"; } catch { return false; }
    })();

    let activeZoneId = zones[0].id;
    let activeCat = "all";
    let selectedPinId = null;

    // Pan & Zoom state
    const MAP_SIZE = 900;
    let scale = 1;
    let tx = 0;
    let ty = 0;

    const viewport = document.getElementById("mapViewport");
    const stage = document.getElementById("mapStage");
    const baseImg = document.getElementById("mapBaseImg");
    const pinsLayer = document.getElementById("mapPinsLayer");
    const sheet = document.getElementById("mapBottomSheet");
    const sheetBody = document.getElementById("mapSheetBody");
    const scrim = document.getElementById("overlayScrim");
    const drawer = document.getElementById("sideDrawer");

    if (pinHelperMode) {
        document.getElementById("pinHelperPill").style.display = "block";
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

    function getMatName(canonicalName) {
        const g = glossaryMap.get(canonicalName);
        if (g && g.stringKey && window.PT_I18N) return window.PT_I18N.str(g.stringKey, canonicalName);
        return canonicalName;
    }

    function fmtDuration(mins) {
        const m = Math.max(0, Math.round(mins || 0));
        const h = Math.floor(m / 60);
        const rem = m % 60;
        if (h === 0) return `${rem}m`;
        if (rem === 0) return `${h}h`;
        return `${h}h ${rem}m`;
    }

    // -----------------------------------------------------------------
    // Live Event Progress Bridge (reads Workshop Planner localStorage!)
    // -----------------------------------------------------------------
    function computeLiveEventNeeds() {
        if (!activeEvent) return { remainingCrafts: 0, parallelMins: 0, matRemaining: {} };
        let quantities = {}, completed = {}, owned = {};
        try {
            quantities = JSON.parse(localStorage.getItem(`pt2_${activeEvent.id}_quantities`) || "{}") || {};
            completed = JSON.parse(localStorage.getItem(`pt2_${activeEvent.id}_completed`) || "{}") || {};
            owned = JSON.parse(localStorage.getItem(`pt2_${activeEvent.id}_owned`) || "{}") || {};
        } catch {}

        const totals = {};
        let remainingCrafts = 0;
        const jobTimes = [];

        allItems.forEach(item => {
            const goal = Math.max(0, Number(quantities[item.id]) || 0);
            const done = Math.min(goal, Math.max(0, Number(completed[item.id]) || 0));
            const rem = Math.max(0, goal - done);
            if (rem <= 0) return;
            remainingCrafts += rem;
            for (let i = 0; i < rem; i++) jobTimes.push(item.timeMinutes || 0);
            Object.entries(item.mats || {}).forEach(([mat, qty]) => {
                totals[mat] = (totals[mat] || 0) + qty * rem;
            });
        });

        // 4-slot parallel time estimate
        const slots = [0, 0, 0, 0];
        jobTimes.sort((a, b) => b - a).forEach(mins => {
            let minIdx = 0;
            for (let i = 1; i < 4; i++) if (slots[i] < slots[minIdx]) minIdx = i;
            slots[minIdx] += mins;
        });
        const parallelMins = Math.max(...slots, 0);

        const matRemaining = {};
        Object.entries(totals).forEach(([mat, need]) => {
            const own = Math.max(0, Number(owned[mat]) || 0);
            matRemaining[mat] = { need, owned: own, rem: Math.max(0, need - own) };
        });

        return { remainingCrafts, parallelMins, matRemaining };
    }

    const MINING_MATS = new Set(["Stone", "Iron Ore", "Copper Ore", "Silver Ore", "Gold Ore"]);
    const GATHERING_MATS = new Set(["Tree Branch"]);
    const MEGAMART_MATS = new Set(["Turkey Meat", "Water", "Cheese", "Lettuce", "Onion", "Salt"]);
    const FURNSHOP_MATS = new Set(["Glass Greenhouse Cube", "Bright Grass Cube"]);

    function getPinLiveProgress(pin, live) {
        if (!pin.progressType || !activeEvent) return null;
        if (pin.progressType === "workshop_all") {
            if (live.remainingCrafts <= 0) return null;
            return {
                badge: `${live.remainingCrafts} left`,
                ready: false,
                heading: `${activeEvent.name} Workshop Queue`,
                summary: `${live.remainingCrafts} planned ${live.remainingCrafts === 1 ? "craft" : "crafts"} remaining (~${fmtDuration(live.parallelMins)} parallel)`,
                mats: [],
            };
        }

        let targetSet = null;
        let heading = "Needed for Your Workshop Plan";
        if (pin.progressType === "excavation") {
            targetSet = new Set(activeEvent.excavation || []);
            heading = "Excavation Relics Needed";
        } else if (pin.progressType === "critters") {
            targetSet = new Set(activeEvent.critters || []);
            heading = "Wind-Up Toys (Net) Needed";
        } else if (pin.progressType === "mining") {
            targetSet = MINING_MATS;
            heading = "Ores Needed for Active Event";
        } else if (pin.progressType === "gathering") {
            targetSet = GATHERING_MATS;
            heading = "Gathering Materials Needed";
        } else if (pin.progressType === "megamart") {
            targetSet = MEGAMART_MATS;
            heading = "Mega Mart Items Needed";
        } else if (pin.progressType === "furniture_shop") {
            targetSet = FURNSHOP_MATS;
            heading = "Furniture Shop Items Needed";
        }
        if (!targetSet) return null;

        const rows = Object.entries(live.matRemaining)
            .filter(([mat]) => targetSet.has(mat))
            .map(([mat, info]) => ({ mat, ...info, image: (glossaryMap.get(mat) || {}).image || "" }))
            .sort((a, b) => b.rem - a.rem);

        if (!rows.length) return null;
        const totalRem = rows.reduce((s, r) => s + r.rem, 0);
        return {
            badge: totalRem === 0 ? "✓ Ready" : `${totalRem} left`,
            ready: totalRem === 0,
            heading,
            summary: null,
            mats: rows,
        };
    }

    // -----------------------------------------------------------------
    // Toast
    // -----------------------------------------------------------------
    const toastWrap = document.getElementById("toastWrap");
    const toastMsg = document.getElementById("toastMessage");
    const toastUndoBtn = document.getElementById("toastUndoBtn");
    let toastTimer = null;
    let pendingAction = null;

    function showToast(message, actionFn, actionLabel = "Undo") {
        if (toastTimer) clearTimeout(toastTimer);
        pendingAction = actionFn || null;
        toastMsg.textContent = message;
        toastUndoBtn.textContent = actionLabel || "Undo";
        toastUndoBtn.style.display = actionFn ? "inline-flex" : "none";
        toastWrap.classList.add("visible");
        toastTimer = setTimeout(() => {
            toastWrap.classList.remove("visible");
            pendingAction = null;
        }, 4500);
    }

    toastUndoBtn.addEventListener("click", () => {
        if (typeof pendingAction === "function") {
            const fn = pendingAction;
            pendingAction = null;
            if (toastTimer) clearTimeout(toastTimer);
            toastWrap.classList.remove("visible");
            fn();
        }
    });

    // -----------------------------------------------------------------
    // Pan & Zoom Transform
    // -----------------------------------------------------------------
    function applyTransform() {
        const vw = viewport.clientWidth || 360;
        const vh = viewport.clientHeight || 480;
        const minScale = Math.min(vw / MAP_SIZE, vh / MAP_SIZE) * 0.92;
        scale = Math.max(minScale, Math.min(2.8, scale));

        // Soft clamp so map never disappears offscreen
        const scaledW = MAP_SIZE * scale;
        const scaledH = MAP_SIZE * scale;
        const marginX = Math.min(vw * 0.4, 160);
        const marginY = Math.min(vh * 0.4, 160);
        tx = Math.min(vw - marginX, Math.max(-scaledW + marginX, tx));
        ty = Math.min(vh - marginY, Math.max(-scaledH + marginY, ty));

        stage.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
        pinsLayer.style.setProperty("--inv-scale", (1 / Math.max(0.65, scale)).toFixed(4));
    }

    function fitZoneView(zoomBoost = 1.0) {
        const vw = viewport.clientWidth || 360;
        const vh = viewport.clientHeight || 480;
        const baseFit = Math.min(vw / MAP_SIZE, vh / MAP_SIZE);
        scale = Math.max(0.42, baseFit * zoomBoost);
        tx = (vw - MAP_SIZE * scale) / 2;
        ty = (vh - MAP_SIZE * scale) / 2;
        applyTransform();
    }

    function zoomAround(factor, clientX, clientY) {
        const rect = viewport.getBoundingClientRect();
        const cx = clientX - rect.left;
        const cy = clientY - rect.top;
        const oldScale = scale;
        const nextScale = Math.max(0.38, Math.min(2.8, oldScale * factor));
        const ratio = nextScale / oldScale;
        tx = cx - (cx - tx) * ratio;
        ty = cy - (cy - ty) * ratio;
        scale = nextScale;
        applyTransform();
    }

    // Mouse / Touch Pan + Pinch-to-Zoom
    const activePointers = new Map();
    let dragMoved = false;
    let lastPinchDist = null;
    let lastPan = null;

    viewport.addEventListener("pointerdown", e => {
        if (e.target.closest(".map-pin") || e.target.closest(".map-zoom-controls")) return;
        viewport.setPointerCapture(e.pointerId);
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        dragMoved = false;
        viewport.classList.add("is-dragging");
        if (activePointers.size === 1) {
            lastPan = { x: e.clientX, y: e.clientY };
            lastPinchDist = null;
        }
    });

    viewport.addEventListener("pointermove", e => {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activePointers.size === 1 && lastPan) {
            const dx = e.clientX - lastPan.x;
            const dy = e.clientY - lastPan.y;
            if (Math.hypot(dx, dy) > 3) dragMoved = true;
            tx += dx;
            ty += dy;
            lastPan = { x: e.clientX, y: e.clientY };
            applyTransform();
        } else if (activePointers.size === 2) {
            const pts = [...activePointers.values()];
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;
            if (lastPinchDist && dist > 10) {
                zoomAround(dist / lastPinchDist, midX, midY);
                dragMoved = true;
            }
            lastPinchDist = dist;
        }
    });

    function endPointer(e) {
        if (!activePointers.has(e.pointerId)) return;
        const wasSingleClick = activePointers.size === 1 && !dragMoved;
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) lastPinchDist = null;
        if (activePointers.size === 1) {
            const rem = [...activePointers.values()][0];
            lastPan = { x: rem.x, y: rem.y };
        } else {
            lastPan = null;
            viewport.classList.remove("is-dragging");
        }

        if (wasSingleClick && pinHelperMode) {
            const rect = viewport.getBoundingClientRect();
            const mapX = ((e.clientX - rect.left - tx) / scale / MAP_SIZE) * 100;
            const mapY = ((e.clientY - rect.top - ty) / scale / MAP_SIZE) * 100;
            const snippet = `x: ${mapX.toFixed(1)}, y: ${mapY.toFixed(1)}`;
            navigator.clipboard?.writeText(snippet).catch(() => {});
            showToast(`Copied pin coords -> { ${snippet} }`);
        } else if (wasSingleClick) {
            closeSheet();
        }
    }

    viewport.addEventListener("pointerup", endPointer);
    viewport.addEventListener("pointercancel", endPointer);

    viewport.addEventListener("wheel", e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.14 : 0.88;
        zoomAround(factor, e.clientX, e.clientY);
    }, { passive: false });

    document.getElementById("zoomInBtn").addEventListener("click", () => {
        const rect = viewport.getBoundingClientRect();
        zoomAround(1.25, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    document.getElementById("zoomOutBtn").addEventListener("click", () => {
        const rect = viewport.getBoundingClientRect();
        zoomAround(0.8, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    document.getElementById("zoomResetBtn").addEventListener("click", () => {
        const z = getActiveZone();
        fitZoneView(z.defaultZoom || 1.05);
    });

    // -----------------------------------------------------------------
    // Render Zones, Pins & Slide-Up Bottom Sheet
    // -----------------------------------------------------------------
    function getActiveZone() {
        return zones.find(z => z.id === activeZoneId) || zones[0];
    }

    function renderZoneRail() {
        const rail = document.getElementById("mapZoneRail");
        rail.innerHTML = zones.map(z => `
            <button type="button" class="map-zone-pill ${z.id === activeZoneId ? "active" : ""}" data-zone-id="${esc(z.id)}" role="tab" aria-selected="${z.id === activeZoneId}">
                ${z.isEvent ? `<span class="map-zone-dot" aria-hidden="true"></span>` : ""}
                <span>${esc(z.name)}</span>
            </button>
        `).join("");
    }

    function renderPins() {
        const zone = getActiveZone();
        const live = computeLiveEventNeeds();

        const visiblePins = zone.pins.filter(p => activeCat === "all" || p.category === activeCat);
        pinsLayer.innerHTML = visiblePins.map(pin => {
            const prog = getPinLiveProgress(pin, live);
            const selected = pin.id === selectedPinId;
            return `
                <button type="button" class="map-pin cat-${esc(pin.category)} ${selected ? "is-selected" : ""}" style="left:${pin.x}%; top:${pin.y}%;" data-pin-id="${esc(pin.id)}">
                    <span class="map-pin-pill">
                        <span>${esc(pin.name)}</span>
                        ${prog ? `<span class="map-pin-need-badge ${prog.ready ? "is-ready" : ""} tabular">${esc(prog.badge)}</span>` : ""}
                    </span>
                    <span class="map-pin-stem" aria-hidden="true"></span>
                </button>
            `;
        }).join("");
    }

    function renderZone(resetView = true) {
        const zone = getActiveZone();
        renderZoneRail();
        viewport.style.background = zone.bgColor || "#98dcd6";
        baseImg.src = zone.mapImage;
        baseImg.alt = `${zone.name} Overhead Map`;
        document.getElementById("mapHudTitle").textContent = zone.name;
        document.getElementById("mapHudSub").textContent = zone.subtitle;
        renderPins();
        if (resetView) fitZoneView(zone.defaultZoom || 1.05);
    }

    function closeSheet() {
        sheet.classList.remove("open");
        selectedPinId = null;
        pinsLayer.querySelectorAll(".map-pin.is-selected").forEach(el => el.classList.remove("is-selected"));
    }

    function openPinSheet(pinId) {
        const zone = getActiveZone();
        const pin = zone.pins.find(p => p.id === pinId);
        if (!pin) return;
        selectedPinId = pin.id;
        renderPins();

        const live = computeLiveEventNeeds();
        const prog = getPinLiveProgress(pin, live);

        sheetBody.innerHTML = `
            ${pin.photo ? `<div class="sheet-photo-banner"><img src="${esc(pin.photo)}" alt="${esc(pin.name)}"></div>` : ""}
            <div class="sheet-head-row">
                <div>
                    <h2 class="sheet-title">${esc(pin.name)}</h2>
                    <span style="font-size:0.72rem; font-weight:700; color:var(--accent-gold); text-transform:uppercase; letter-spacing:0.05em;">${esc(zone.name)} · ${esc(pin.category)}</span>
                </div>
                <button type="button" class="glass-icon-btn" id="sheetCloseBtn" aria-label="Close details" style="width:32px; height:32px;">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
            <p class="sheet-desc">${esc(pin.desc)}</p>

            ${prog ? `
                <div class="sheet-progress-box">
                    <div class="sheet-progress-title">${esc(prog.heading)}</div>
                    ${prog.summary ? `<div style="font-size:0.84rem; font-weight:700; color:var(--text-primary); margin-bottom:8px;">${esc(prog.summary)}</div>` : ""}
                    ${prog.mats.length ? `
                        <div class="sheet-mat-list">
                            ${prog.mats.map(m => `
                                <div class="sheet-mat-row">
                                    <span class="sheet-mat-left">
                                        ${m.image ? `<img src="${esc(m.image)}" alt="">` : ""}
                                        <span>${esc(getMatName(m.mat))}</span>
                                    </span>
                                    <span class="sheet-mat-qty ${m.rem === 0 ? "is-ready" : ""} tabular">${m.rem === 0 ? "✓ Ready" : `${m.rem} left`}</span>
                                </div>
                            `).join("")}
                        </div>
                    ` : ""}
                    <a href="index.html" class="action-chip primary" style="margin-top:10px; width:100%; justify-content:center; text-decoration:none;">Open Workshop Planner →</a>
                </div>
            ` : ""}
        `;

        sheet.classList.add("open");
        document.getElementById("sheetCloseBtn").addEventListener("click", closeSheet);
    }

    // -----------------------------------------------------------------
    // Events & Sidebar Wiring
    // -----------------------------------------------------------------
    document.getElementById("mapZoneRail").addEventListener("click", e => {
        const btn = e.target.closest("[data-zone-id]");
        if (!btn) return;
        const nextId = btn.dataset.zoneId;
        if (nextId === activeZoneId) return;
        activeZoneId = nextId;
        closeSheet();
        renderZone(true);
    });

    document.getElementById("mapFilterRail").addEventListener("click", e => {
        const btn = e.target.closest("[data-cat]");
        if (!btn) return;
        activeCat = btn.dataset.cat;
        document.querySelectorAll("#mapFilterRail .map-filter-chip").forEach(b => b.classList.toggle("active", b === btn));
        closeSheet();
        renderPins();
    });

    pinsLayer.addEventListener("click", e => {
        const btn = e.target.closest("[data-pin-id]");
        if (!btn) return;
        e.stopPropagation();
        openPinSheet(btn.dataset.pinId);
    });

    function closeOverlays() {
        scrim.classList.remove("open");
        drawer.classList.remove("open");
    }

    document.getElementById("drawerOpenBtn").addEventListener("click", () => {
        scrim.classList.add("open");
        drawer.classList.add("open");
    });
    document.getElementById("drawerCloseBtn").addEventListener("click", closeOverlays);
    scrim.addEventListener("click", closeOverlays);
    document.addEventListener("keydown", e => { if (e.key === "Escape") { closeOverlays(); closeSheet(); } });

    // Language Picker (shared 22-language system)
    const drawerLangAccordion = document.getElementById("drawerLangAccordion");
    const drawerLangToggle = document.getElementById("drawerLangToggle");
    const drawerLangBadge = document.getElementById("drawerLangBadge");
    const drawerLangList = document.getElementById("drawerLangList");

    function renderDrawerLangPicker() {
        if (!window.PT_I18N || !drawerLangList) return;
        const activeCode = window.PT_I18N.getLang();
        if (drawerLangBadge) drawerLangBadge.textContent = window.PT_I18N.getMeta().badge;
        drawerLangList.innerHTML = window.PT_I18N.LANGUAGES.map(lang => `
            <button type="button" class="drawer-lang-btn ${lang.code === activeCode ? "is-selected" : ""}" data-select-lang="${esc(lang.code)}" title="${esc(lang.english)}">
                <span class="drawer-lang-name">${esc(lang.native)}</span>
                <span class="drawer-lang-code">${esc(lang.badge)}</span>
            </button>
        `).join("");
    }

    function applyStaticI18n() {
        if (!window.PT_I18N) return;
        document.querySelectorAll("[data-i18n]").forEach(el => {
            const key = el.getAttribute("data-i18n");
            if (key) el.textContent = t(key, el.textContent);
        });
    }

    async function switchLanguage(code, silent = false) {
        if (!window.PT_I18N) return;
        const meta = await window.PT_I18N.setLang(code, true);
        applyStaticI18n();
        renderDrawerLangPicker();
        if (selectedPinId) openPinSheet(selectedPinId);
        if (!silent) showToast(t("toast.langAuto", "Language set to {lang}").replace("{lang}", meta.native));
    }

    drawerLangToggle.addEventListener("click", () => {
        const open = drawerLangAccordion.classList.toggle("is-open");
        drawerLangToggle.setAttribute("aria-expanded", String(open));
    });
    drawerLangList.addEventListener("click", e => {
        const btn = e.target.closest("[data-select-lang]");
        if (!btn) return;
        closeOverlays();
        switchLanguage(btn.dataset.selectLang);
    });

    // Boot
    renderZone(true);
    window.addEventListener("resize", () => fitZoneView(getActiveZone().defaultZoom || 1.05));

    (async function initLang() {
        if (!window.PT_I18N) return;
        renderDrawerLangPicker();
        const saved = window.PT_I18N.getSavedLang();
        if (saved && saved !== "en") {
            await switchLanguage(saved, true);
        }
    })();
})();
