/* =====================================================================
   PLAYTOGETHER COMPANION 2.0 — CORE APPLICATION ENGINE
   Zero-dependency vanilla ES6+ (compatible with file:// & GitHub Pages)
   ===================================================================== */

(function () {
    "use strict";

    // --- STATE ---
    const activeEvent = getEventById(PT_ACTIVE_EVENT_ID);
    const activeData = getEventDataset(activeEvent);

    let quantities = {};
    let completedCrafts = {};
    let ownedMaterials = {};
    let workshopSlots = 4;
    let currentCategory = "furniture";
    let currentTab = "calculatorTab";
    let selectedOnlyFilter = false;
    let currentSort = "default";
    let hasCelebratedCompletion = false;
    let inspectedItemId = null;
    let inspectedMaterialName = null;

    // Undo toast state
    let toastTimer = null;
    let pendingUndoAction = null;

    // Material metadata index (name -> { name, lore, source, image })
    const materialMetaMap = new Map();

    function indexMaterialList(list) {
        if (!Array.isArray(list)) return;
        list.forEach(entry => {
            if (!entry || !entry.name) return;
            if (!materialMetaMap.has(entry.name) || (!materialMetaMap.get(entry.name).image && entry.image)) {
                materialMetaMap.set(entry.name, entry);
            }
        });
    }

    function buildMaterialIndex() {
        materialMetaMap.clear();
        indexMaterialList(activeData.glossary);
        if (typeof coreGlossary !== "undefined") {
            indexMaterialList(coreGlossary);
        }
    }

    // --- UTILITIES ---
    function escapeHtml(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function escapeJsAttr(str) {
        return escapeHtml(
            String(str == null ? "" : str)
                .replace(/\\/g, "\\\\")
                .replace(/'/g, "\\'")
        );
    }

    function formatTime(minutes) {
        const total = Math.max(0, Math.round(minutes || 0));
        const days = Math.floor(total / 1440);
        const hrs = Math.floor((total % 1440) / 60);
        const mins = total % 60;
        if (days > 0) {
            return hrs > 0 ? `${days}d ${hrs}h ${mins}m` : `${days}d ${mins}m`;
        }
        if (hrs === 0) return `${mins}m`;
        if (mins === 0) return `${hrs}h`;
        return `${hrs}h ${mins}m`;
    }

    function formatFinishEta(minutesFromNow) {
        if (!minutesFromNow || minutesFromNow <= 0) return null;
        const now = new Date();
        const finish = new Date(now.getTime() + minutesFromNow * 60000);
        const sameDay =
            now.getFullYear() === finish.getFullYear() &&
            now.getMonth() === finish.getMonth() &&
            now.getDate() === finish.getDate();

        const tomorrow = new Date(now);
        tomorrow.setDate(now.getDate() + 1);
        const isTomorrow =
            tomorrow.getFullYear() === finish.getFullYear() &&
            tomorrow.getMonth() === finish.getMonth() &&
            tomorrow.getDate() === finish.getDate();

        const timeStr = finish.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        if (sameDay) return `Today, ${timeStr}`;
        if (isTomorrow) return `Tomorrow, ${timeStr}`;
        const dateStr = finish.toLocaleDateString([], { month: "short", day: "numeric" });
        return `${dateStr}, ${timeStr}`;
    }

    function getEventRemainingMinutes() {
        if (!activeEvent.endUtcISO) return null;
        const diffMs = new Date(activeEvent.endUtcISO).getTime() - Date.now();
        return Math.floor(diffMs / 60000);
    }

    function calculateParallelTime(durations, maxSlots) {
        if (!durations.length) return 0;
        const slotsCount = Math.max(1, Math.min(4, maxSlots || 4));
        const sorted = [...durations].sort((a, b) => b - a);
        const slots = new Array(slotsCount).fill(0);
        sorted.forEach(duration => {
            let earliest = 0;
            for (let i = 1; i < slotsCount; i++) {
                if (slots[i] < slots[earliest]) earliest = i;
            }
            slots[earliest] += duration;
        });
        return Math.max(...slots);
    }

    function getAllActiveCraftables() {
        return [...activeData.items, ...activeData.pets];
    }

    function computeActiveMaterialTotals() {
        const totals = {};
        const durations = [];
        let activeCount = 0;
        getAllActiveCraftables().forEach(item => {
            const qty = quantities[item.id] || 0;
            if (qty <= 0) return;
            activeCount += qty;
            if (item.mats) {
                Object.entries(item.mats).forEach(([mat, count]) => {
                    totals[mat] = (totals[mat] || 0) + count * qty;
                });
            }
            for (let i = 0; i < qty; i++) durations.push(item.timeMinutes || 0);
        });
        return { totals, durations, activeCount };
    }

    function getMaterialCategory(matName, eventConfig) {
        const ev = eventConfig || activeEvent;
        if (ev.eventCurrency && matName === ev.eventCurrency) {
            return { group: "Event Currency", badge: "Event", color: "var(--accent)", order: 1 };
        }
        if (Array.isArray(ev.critters) && ev.critters.includes(matName)) {
            return { group: "Event Critters (Net)", badge: "Net", color: "var(--accent-secondary)", order: 2 };
        }
        if (Array.isArray(ev.excavation) && ev.excavation.includes(matName)) {
            return { group: "Event Excavation", badge: "Dig", color: "var(--accent-pet)", order: 3 };
        }

        const fixedGroups = [
            { group: "Gathering & Wild", badge: "Gather", color: "var(--accent-tertiary)", order: 4, names: ["Tree Branch", "Eurasian Tree Sparrow"] },
            { group: "Mining", badge: "Mine", color: "#B8C0D0", order: 5, names: ["Stone", "Iron Ore", "Copper Ore", "Silver Ore", "Gold Ore"] },
            { group: "Pet Paradise", badge: "Pet Shop", color: "var(--accent-pet)", order: 6, names: ["Normal Egg", "Premium Egg"] },
            { group: "Mega Mart", badge: "Mart", color: "#6CD489", order: 7, names: ["Water", "Cheese", "Lettuce", "Onion", "Salt", "Turkey Meat"] },
            { group: "Furniture Shop", badge: "Shop", color: "#7AA8FF", order: 8, names: ["Glass Greenhouse Cube", "Bright Grass Cube", "Ivory Cube"] }
        ];

        for (const cat of fixedGroups) {
            if (cat.names.includes(matName)) return cat;
        }
        return { group: "Event Materials", badge: "Event", color: "var(--accent)", order: 3.5 };
    }

    function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    // --- THEME ENGINE ---
    function applyEventTheme(eventConfig) {
        const t = eventConfig && eventConfig.theme;
        if (!t) return;
        const root = document.documentElement.style;
        root.setProperty("--bg-base", t.bgBase);
        root.setProperty("--bg-surface", t.bgSurface);
        root.setProperty("--bg-surface-strong", t.bgSurfaceStrong);
        root.setProperty("--accent", t.accent);
        root.setProperty("--accent-soft", t.accentSoft);
        root.setProperty("--accent-secondary", t.accentSecondary);
        root.setProperty("--accent-secondary-soft", t.accentSecondarySoft);
        root.setProperty("--accent-tertiary", t.accentTertiary);
        root.setProperty("--accent-tertiary-soft", t.accentTertiarySoft);
        root.setProperty("--accent-pet", t.accentPet);
        root.setProperty("--accent-pet-soft", t.accentPetSoft);
        root.setProperty("--glow-primary", t.glowPrimary);
        root.setProperty("--glow-secondary", t.glowSecondary);
        root.setProperty("--glow-tertiary", t.glowTertiary);
    }

    // --- PERSISTENCE ---
    const KEY_QTY = `pt2_${activeEvent.id}_quantities`;
    const KEY_DONE = `pt2_${activeEvent.id}_completed`;
    const KEY_OWNED = `pt2_${activeEvent.id}_owned`;
    const KEY_SLOTS = "pt2_workshop_slots";

    function loadSavedState() {
        try {
            const q = localStorage.getItem(KEY_QTY);
            if (q) quantities = JSON.parse(q) || {};
            const c = localStorage.getItem(KEY_DONE);
            if (c) completedCrafts = JSON.parse(c) || {};
            const o = localStorage.getItem(KEY_OWNED);
            if (o) ownedMaterials = JSON.parse(o) || {};
            const s = parseInt(localStorage.getItem(KEY_SLOTS), 10);
            if (s >= 1 && s <= 4) workshopSlots = s;
        } catch (e) {
            quantities = {};
            completedCrafts = {};
            ownedMaterials = {};
            workshopSlots = 4;
        }
    }

    function saveState() {
        try {
            localStorage.setItem(KEY_QTY, JSON.stringify(quantities));
            localStorage.setItem(KEY_DONE, JSON.stringify(completedCrafts));
            localStorage.setItem(KEY_OWNED, JSON.stringify(ownedMaterials));
            localStorage.setItem(KEY_SLOTS, String(workshopSlots));
        } catch (e) {}
    }

    // --- UNDO TOAST ---
    function showToast(message, undoFn) {
        const container = document.getElementById("toastContainer");
        const msgEl = document.getElementById("toastMessage");
        const undoBtn = document.getElementById("toastUndoBtn");
        if (!container || !msgEl || !undoBtn) return;

        if (toastTimer) clearTimeout(toastTimer);
        pendingUndoAction = undoFn || null;
        msgEl.textContent = message;
        undoBtn.style.display = undoFn ? "inline-block" : "none";
        container.classList.add("visible");

        toastTimer = setTimeout(() => {
            container.classList.remove("visible");
            pendingUndoAction = null;
        }, 5200);
    }

    window.triggerToastUndo = function () {
        if (typeof pendingUndoAction === "function") {
            const fn = pendingUndoAction;
            pendingUndoAction = null;
            if (toastTimer) clearTimeout(toastTimer);
            const container = document.getElementById("toastContainer");
            if (container) container.classList.remove("visible");
            fn();
        }
    };

    // --- CONFETTI ---
    function launchConfetti() {
        if (prefersReducedMotion()) return;
        const canvas = document.getElementById("confettiCanvas");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;

        const styles = getComputedStyle(document.documentElement);
        const colors = [
            styles.getPropertyValue("--accent").trim() || "#F5C451",
            styles.getPropertyValue("--accent-secondary").trim() || "#E65064",
            styles.getPropertyValue("--accent-tertiary").trim() || "#3EC99B",
            styles.getPropertyValue("--accent-pet").trim() || "#F4B46C",
            "#FFFFFF"
        ];

        const pieces = Array.from({ length: 120 }, () => ({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height - canvas.height,
            size: Math.random() * 8 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            speedY: Math.random() * 3.2 + 2.2,
            speedX: Math.random() * 2.2 - 1.1,
            rotation: Math.random() * 360,
            rotSpeed: Math.random() * 10 - 5
        }));

        const start = Date.now();
        let frameId;
        function tick() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            pieces.forEach(p => {
                p.y += p.speedY;
                p.x += p.speedX;
                p.rotation += p.rotSpeed;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate((p.rotation * Math.PI) / 180);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
                ctx.restore();
            });
            if (Date.now() - start < 3200) {
                frameId = requestAnimationFrame(tick);
            } else {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                cancelAnimationFrame(frameId);
            }
        }
        tick();
    }

    // --- HERO & LIVE COUNTDOWN ---
    function updateHeroCountdown() {
        const badgeEl = document.getElementById("heroBadge");
        const badgeText = document.getElementById("heroBadgeText");
        if (!badgeEl || !badgeText) return;

        if (!activeEvent.endUtcISO) {
            badgeText.textContent = activeEvent.statusLabel || "Seasonal Workshop";
            badgeEl.classList.remove("ending-soon");
            return;
        }

        const endDate = new Date(activeEvent.endUtcISO);
        const diffMs = endDate.getTime() - Date.now();
        badgeEl.title = `Ends ${endDate.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} (local time)`;

        if (diffMs <= 0) {
            badgeText.textContent = "Event Ended";
            badgeEl.classList.add("ending-soon");
            return;
        }

        const days = Math.floor(diffMs / 86400000);
        const hrs = Math.floor((diffMs % 86400000) / 3600000);
        const mins = Math.floor((diffMs % 3600000) / 60000);
        badgeText.textContent = days > 0 ? `${days}d ${hrs}h ${mins}m left` : `${hrs}h ${mins}m left`;
        badgeEl.classList.toggle("ending-soon", days < 2);
    }

    function renderHero() {
        const bgImg = document.getElementById("heroBgImg");
        const titleEl = document.getElementById("heroTitle");
        const subtitleEl = document.getElementById("heroSubtitle");
        const patchLink = document.getElementById("heroPatchLink");

        if (bgImg && activeEvent.heroImage) {
            bgImg.src = activeEvent.heroImage;
            bgImg.alt = `${activeEvent.name} Key Art`;
            bgImg.style.objectPosition = activeEvent.heroPosition || "center 25%";
        }
        if (titleEl) titleEl.textContent = activeEvent.name;
        if (subtitleEl) subtitleEl.textContent = activeEvent.tagline;
        if (patchLink && activeEvent.patchNotesUrl) {
            patchLink.href = activeEvent.patchNotesUrl;
            patchLink.style.display = "inline-flex";
        }
        updateHeroCountdown();
    }

    function renderHeroProgress() {
        const slot = document.getElementById("heroProgressSlot");
        if (!slot) return;

        if (currentTab !== "checklistTab") {
            slot.innerHTML = "";
            return;
        }

        let remaining = 0;
        let done = 0;
        getAllActiveCraftables().forEach(item => {
            remaining += quantities[item.id] || 0;
            done += completedCrafts[item.id] || 0;
        });

        const total = remaining + done;
        if (total === 0) {
            slot.innerHTML = "";
            return;
        }

        const pct = Math.round((done / total) * 100);
        const complete = pct === 100;

        if (complete && !hasCelebratedCompletion) {
            hasCelebratedCompletion = true;
            launchConfetti();
        } else if (!complete) {
            hasCelebratedCompletion = false;
        }

        slot.innerHTML = `
            <div class="hero-progress-card ${complete ? "goal-completed" : ""}">
                <div class="progress-header">
                    <span>🏆 Project Progress</span>
                    <span>${complete ? "🎉 100% Complete!" : `${pct}% (${done}/${total} Crafted)`}</span>
                </div>
                <div class="progress-track">
                    <div class="progress-fill" style="width: ${pct}%"></div>
                </div>
            </div>
        `;
    }

    // --- SLOT SELECTOR ---
    function renderSlotSelector() {
        document.querySelectorAll(".slot-pill").forEach(btn => {
            const val = parseInt(btn.getAttribute("data-slots"), 10);
            const isActive = val === workshopSlots;
            btn.classList.toggle("active", isActive);
            btn.setAttribute("aria-pressed", String(isActive));
        });
    }

    window.setWorkshopSlots = function (count) {
        workshopSlots = Math.max(1, Math.min(4, count));
        saveState();
        renderSlotSelector();
        renderBottomSheet(true);
    };

    // --- QUICK ACTIONS & SORTING ---
    window.addOneOfEach = function () {
        const list = currentCategory === "furniture" ? activeData.items : activeData.pets;
        if (!list.length) return;
        const snapshot = { ...quantities };
        list.forEach(item => {
            quantities[item.id] = (quantities[item.id] || 0) + 1;
        });
        syncAllViews(true);
        const label = currentCategory === "furniture" ? activeEvent.workshopTitle : activeEvent.petWorkshopTitle;
        showToast(`Added +1 of each in ${label} (${list.length} items)`, () => {
            quantities = snapshot;
            syncAllViews(false);
        });
    };

    window.toggleSelectedFilter = function () {
        selectedOnlyFilter = !selectedOnlyFilter;
        const btn = document.getElementById("filterSelectedBtn");
        if (btn) {
            btn.classList.toggle("active-filter", selectedOnlyFilter);
            btn.setAttribute("aria-pressed", String(selectedOnlyFilter));
        }
        renderCalculatorGrid();
    };

    window.setSortOrder = function (val) {
        currentSort = val || "default";
        renderCalculatorGrid();
    };

    function sortItemList(list) {
        const copy = [...list];
        const currKey = activeEvent.eventCurrency;
        if (currentSort === "shortest") {
            return copy.sort((a, b) => (a.timeMinutes || 0) - (b.timeMinutes || 0));
        }
        if (currentSort === "longest") {
            return copy.sort((a, b) => (b.timeMinutes || 0) - (a.timeMinutes || 0));
        }
        if (currentSort === "currency") {
            return copy.sort((a, b) => ((b.mats && b.mats[currKey]) || 0) - ((a.mats && a.mats[currKey]) || 0));
        }
        return copy;
    }

    // --- CALCULATOR GRID ---
    function buildMaterialChipsHtml(mats) {
        if (!mats) return "";
        return Object.entries(mats).map(([matName, qty]) => {
            const meta = materialMetaMap.get(matName);
            const iconHtml = meta && meta.image
                ? `<img src="${escapeHtml(meta.image)}" alt="${escapeHtml(matName)}" class="mat-chip-icon" loading="lazy">`
                : "";
            return `
                <span class="mat-chip" title="${qty.toLocaleString()} ${escapeHtml(matName)}">
                    ${iconHtml}
                    <span class="mat-chip-qty">${qty.toLocaleString()}</span>
                    <span class="mat-chip-name">${escapeHtml(matName)}</span>
                </span>
            `;
        }).join("");
    }

    function renderCalculatorGrid() {
        const grid = document.getElementById("calculatorGrid");
        if (!grid) return;

        const baseList = currentCategory === "furniture" ? activeData.items : activeData.pets;
        let list = sortItemList(baseList);
        if (selectedOnlyFilter) {
            list = list.filter(item => (quantities[item.id] || 0) > 0);
        }

        if (!list.length) {
            grid.innerHTML = selectedOnlyFilter
                ? `<div class="empty-state">No queued items in this workshop yet. Tap <strong>Selected Only</strong> again to view all items.</div>`
                : `<div class="empty-state">No craftable items loaded for this category yet.</div>`;
            return;
        }

        grid.innerHTML = list.map(item => {
            const qty = quantities[item.id] || 0;
            const classes = ["item-card"];
            if (currentCategory === "pets" || item.type === "pet") classes.push("pet-card");
            if (qty > 0) classes.push("has-qty");

            return `
                <div class="${classes.join(" ")}">
                    <div
                        class="card-clickable"
                        role="button"
                        tabindex="0"
                        aria-label="Inspect ${escapeHtml(item.name)} details"
                        onclick="openItemModalById('${escapeJsAttr(item.id)}')"
                        onkeydown="handleCardKey(event, () => openItemModalById('${escapeJsAttr(item.id)}'))"
                    >
                        <div class="sprite-stage">
                            <span class="stage-time-chip">⏱ ${escapeHtml(formatTime(item.timeMinutes))}</span>
                            <span class="stage-info-hint" aria-hidden="true">i</span>
                            ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="sprite-img" loading="lazy">` : ""}
                        </div>
                        <div class="item-title">${escapeHtml(item.name)}</div>
                        <div class="card-mats-row">${buildMaterialChipsHtml(item.mats)}</div>
                    </div>
                    <div class="qty-stepper">
                        <button type="button" class="step-btn" aria-label="Decrease ${escapeHtml(item.name)}" onclick="updateQty('${escapeJsAttr(item.id)}', -1)">−</button>
                        <input
                            type="number"
                            min="0"
                            class="qty-input"
                            aria-label="Quantity for ${escapeHtml(item.name)}"
                            value="${qty}"
                            onchange="setQty('${escapeJsAttr(item.id)}', this.value)"
                            onfocus="this.select()"
                        >
                        <button type="button" class="step-btn plus" aria-label="Increase ${escapeHtml(item.name)}" onclick="updateQty('${escapeJsAttr(item.id)}', 1)">+</button>
                    </div>
                </div>
            `;
        }).join("");
    }

    window.handleCardKey = function (ev, callback) {
        if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            callback();
        }
    };

    // --- GROUPED CHECKLIST TAB ---
    function renderChecklist() {
        const container = document.getElementById("checklistContainer");
        if (!container) return;

        const all = getAllActiveCraftables();
        const hasAny = all.some(item => (quantities[item.id] || 0) > 0 || (completedCrafts[item.id] || 0) > 0);
        if (!hasAny) {
            container.innerHTML = `
                <div class="empty-state">
                    No active crafting queue yet.<br>
                    Add items on the <strong>Calculator</strong> tab (or tap <strong>+1 All</strong>) to track your crafts here!
                </div>
            `;
            return;
        }

        let html = "";

        const buildGroupedSection = (list, heading, colorVar, isPet) => {
            const activeItems = list.filter(item => (quantities[item.id] || 0) > 0);
            if (!activeItems.length) return;

            const remainingTotal = activeItems.reduce((sum, i) => sum + (quantities[i.id] || 0), 0);
            const cards = activeItems.map(item => {
                const rem = quantities[item.id] || 0;
                const done = completedCrafts[item.id] || 0;
                const goal = rem + done;
                const pct = goal > 0 ? Math.round((done / goal) * 100) : 0;

                return `
                    <div class="check-group-card">
                        <div class="check-group-top">
                            ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="check-thumb ${isPet ? "pet-thumb" : ""}" onclick="openItemModalById('${escapeJsAttr(item.id)}')" title="Inspect item">` : ""}
                            <div class="check-body">
                                <div class="check-name">${escapeHtml(item.name)}</div>
                                <div class="check-meta-row">
                                    <span>⏱ ${escapeHtml(formatTime(item.timeMinutes))} each</span>
                                    <span style="color: var(--accent);">${done} / ${goal} crafted (${rem} left)</span>
                                </div>
                                <div class="mini-progress-track">
                                    <div class="mini-progress-fill" style="width: ${pct}%;"></div>
                                </div>
                            </div>
                        </div>
                        <div class="check-actions">
                            <button type="button" class="craft-one-btn" onclick="completeCraft('${escapeJsAttr(item.id)}')">✓ Craft 1</button>
                            ${done > 0 ? `<button type="button" class="undo-one-btn" onclick="undoCraft('${escapeJsAttr(item.id)}')">Undo</button>` : ""}
                        </div>
                    </div>
                `;
            }).join("");

            html += `
                <div class="checklist-section">
                    <button type="button" class="checklist-header" style="color: ${colorVar};" onclick="this.parentElement.classList.toggle('collapsed')">
                        <span>${heading} (${remainingTotal} remaining)</span>
                    </button>
                    <div class="checklist-grid">${cards}</div>
                </div>
            `;
        };

        buildGroupedSection(activeData.items, `🔨 ${activeEvent.workshopTitle}`, "var(--accent)", false);
        buildGroupedSection(activeData.pets, `🐾 ${activeEvent.petWorkshopTitle}`, "var(--accent-pet)", true);

        // Completed section: items with 0 remaining and >0 completed
        const fullyDone = all.filter(item => (quantities[item.id] || 0) === 0 && (completedCrafts[item.id] || 0) > 0);
        if (fullyDone.length) {
            const doneTotal = fullyDone.reduce((sum, i) => sum + (completedCrafts[i.id] || 0), 0);
            const doneCards = fullyDone.map(item => {
                const count = completedCrafts[item.id] || 0;
                const isPet = activeData.pets.some(p => p.id === item.id);
                return `
                    <div class="check-group-card is-done">
                        <div class="check-group-top">
                            ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="check-thumb ${isPet ? "pet-thumb" : ""}" onclick="openItemModalById('${escapeJsAttr(item.id)}')">` : ""}
                            <div class="check-body">
                                <div class="check-name">${escapeHtml(item.name)}</div>
                                <div class="check-meta-row">
                                    <span style="color: var(--accent-tertiary);">✓ ${count} crafted</span>
                                    <span>${escapeHtml(formatTime((item.timeMinutes || 0) * count))} total</span>
                                </div>
                            </div>
                        </div>
                        <div class="check-actions">
                            <button type="button" class="undo-one-btn" style="flex:1;" onclick="undoCraft('${escapeJsAttr(item.id)}')">↩ Undo 1</button>
                        </div>
                    </div>
                `;
            }).join("");

            html += `
                <div class="checklist-section">
                    <button type="button" class="checklist-header" style="color: var(--accent-tertiary);" onclick="this.parentElement.classList.toggle('collapsed')">
                        <span>🎉 Completed (${doneTotal})</span>
                    </button>
                    <div class="checklist-grid">${doneCards}</div>
                </div>
            `;
        }

        container.innerHTML = html;
    }

    // --- LIFETIME STATS TAB ---
    function renderStats() {
        const kpiEl = document.getElementById("statsKpiStrip");
        const gridEl = document.getElementById("statsGrid");
        if (!kpiEl || !gridEl) return;

        const all = getAllActiveCraftables();
        let totalItems = 0;
        let totalFurniture = 0;
        let totalPets = 0;
        let totalTime = 0;
        const craftsList = [];
        const crittersConsumed = {};
        const matsConsumed = {};

        all.forEach(item => {
            const count = completedCrafts[item.id] || 0;
            if (count <= 0) return;
            totalItems += count;
            totalTime += (item.timeMinutes || 0) * count;
            const isPet = activeData.pets.some(p => p.id === item.id);
            if (isPet) totalPets += count;
            else totalFurniture += count;

            craftsList.push({ name: item.name, count, image: item.image });

            if (item.mats) {
                Object.entries(item.mats).forEach(([mat, qty]) => {
                    const sum = qty * count;
                    if (Array.isArray(activeEvent.critters) && activeEvent.critters.includes(mat)) {
                        crittersConsumed[mat] = (crittersConsumed[mat] || 0) + sum;
                    } else {
                        matsConsumed[mat] = (matsConsumed[mat] || 0) + sum;
                    }
                });
            }
        });

        const totalCritters = Object.values(crittersConsumed).reduce((a, b) => a + b, 0);
        const totalMats = Object.values(matsConsumed).reduce((a, b) => a + b, 0);

        kpiEl.innerHTML = `
            <div class="kpi-card"><div class="kpi-label">Items Crafted</div><div class="kpi-value">${totalItems.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-label">Total Craft Time</div><div class="kpi-value">${escapeHtml(formatTime(totalTime))}</div></div>
            <div class="kpi-card"><div class="kpi-label">Critters Used</div><div class="kpi-value">${totalCritters.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-label">Materials Used</div><div class="kpi-value">${totalMats.toLocaleString()}</div></div>
        `;

        craftsList.sort((a, b) => b.count - a.count);
        const sortedCritters = Object.entries(crittersConsumed)
            .map(([name, count]) => ({ name, count, image: (materialMetaMap.get(name) || {}).image }))
            .sort((a, b) => b.count - a.count);
        const sortedMats = Object.entries(matsConsumed)
            .map(([name, count]) => ({ name, count, image: (materialMetaMap.get(name) || {}).image }))
            .sort((a, b) => b.count - a.count);

        const buildStatCard = (title, rows, emptyText) => {
            const body = rows.length
                ? rows.map(r => `
                    <div class="stat-row">
                        <span class="stat-name-wrap">
                            ${r.image ? `<img src="${escapeHtml(r.image)}" alt="${escapeHtml(r.name)}" class="stat-mini-icon" loading="lazy">` : ""}
                            <span class="stat-label">${escapeHtml(r.name)}</span>
                        </span>
                        <span class="stat-val">${r.count.toLocaleString()}</span>
                    </div>
                `).join("")
                : `<div class="stat-row"><span class="stat-label">${emptyText}</span></div>`;
            return `<div class="stats-card"><div class="stats-card-title">${title}</div>${body}</div>`;
        };

        const overviewCard = `
            <div class="stats-card">
                <div class="stats-card-title">🔨 Workshop Overview</div>
                <div class="stat-row"><span class="stat-label">Furniture Crafted</span><span class="stat-val">${totalFurniture.toLocaleString()}</span></div>
                <div class="stat-row"><span class="stat-label">Pets & Supplements</span><span class="stat-val">${totalPets.toLocaleString()}</span></div>
                <div class="stat-row"><span class="stat-label">Single-Slot Hours</span><span class="stat-val">${escapeHtml(formatTime(totalTime))}</span></div>
                <div class="stat-row"><span class="stat-label">Active Event</span><span class="stat-val">${escapeHtml(activeEvent.name)}</span></div>
            </div>
        `;

        gridEl.innerHTML =
            overviewCard +
            buildStatCard("🎨 Crafts Breakdown", craftsList, "Complete items in your Checklist to track stats.") +
            buildStatCard("🦋 Critters Caught", sortedCritters, "No critters consumed yet.") +
            buildStatCard("📦 Resources Consumed", sortedMats, "No materials consumed yet.");
    }

    // --- MATERIALS & LORE TAB (MATERIALS FIRST!) ---
    const catalogLookup = new Map();

    function renderMaterialsAndLore() {
        const el = document.getElementById("materialsLoreGrid");
        if (!el) return;

        // Collect Core Materials actually used in this event's recipes
        const usedNames = new Set();
        getAllActiveCraftables().forEach(item => {
            if (item.mats) Object.keys(item.mats).forEach(m => usedNames.add(m));
        });
        const eventGlossaryNames = new Set(activeData.glossary.map(g => g.name));
        const usedCore = (typeof coreGlossary !== "undefined" ? coreGlossary : []).filter(
            c => usedNames.has(c.name) && !eventGlossaryNames.has(c.name)
        );

        const sections = [
            { key: "ev_mats", title: "📌 Event Currency, Critters & Relics", color: "var(--accent)", list: activeData.glossary },
            { key: "core_used", title: "⭐ Core Materials Used in This Event", color: "var(--accent-tertiary)", list: usedCore },
            { key: "ev_furn", title: `🔨 ${activeEvent.workshopTitle} Lore`, color: "var(--accent)", list: activeData.items },
            { key: "ev_pets", title: `🐾 ${activeEvent.petWorkshopTitle} Lore`, color: "var(--accent-pet)", list: activeData.pets }
        ];

        catalogLookup.clear();
        let html = "";
        sections.forEach(sec => {
            if (!sec.list || !sec.list.length) return;
            html += `<h2 class="catalog-section-heading" style="color: ${sec.color};">${sec.title} (${sec.list.length})</h2>`;
            sec.list.forEach((entry, idx) => {
                const payloadKey = `matlore_${sec.key}_${idx}`;
                catalogLookup.set(payloadKey, { entry, isCraftable: Boolean(entry.mats) });
                html += `
                    <div
                        class="catalog-card"
                        role="button"
                        tabindex="0"
                        aria-label="Inspect ${escapeHtml(entry.name)}"
                        onclick="openCatalogModal('${payloadKey}')"
                        onkeydown="handleCardKey(event, () => openCatalogModal('${payloadKey}'))"
                    >
                        <div class="sprite-stage" style="height: 126px;">
                            ${entry.timeMinutes ? `<span class="stage-time-chip">⏱ ${escapeHtml(formatTime(entry.timeMinutes))}</span>` : ""}
                            <span class="stage-info-hint" aria-hidden="true">i</span>
                            ${entry.image ? `<img src="${escapeHtml(entry.image)}" alt="${escapeHtml(entry.name)}" class="sprite-img" loading="lazy">` : ""}
                        </div>
                        <div class="item-title">${escapeHtml(entry.name)}</div>
                        ${entry.lore ? `<p class="catalog-lore">"${escapeHtml(entry.lore)}"</p>` : ""}
                        ${entry.mats ? `<div class="card-mats-row">${buildMaterialChipsHtml(entry.mats)}</div>` : ""}
                        ${entry.source ? `<span class="source-pill">📍 ${escapeHtml(entry.source)}</span>` : ""}
                    </div>
                `;
            });
        });

        el.innerHTML = html || `<div class="empty-state">No materials or lore entries loaded.</div>`;
    }

    // --- FLOATING BOTTOM SHEET (GLANCEABLE CURRENCY + ETA + OWNED TRACKING) ---
    function pulseDockPill() {
        if (prefersReducedMotion()) return;
        const pill = document.getElementById("sheetToggleLabel");
        if (!pill) return;
        pill.classList.remove("pulse");
        void pill.offsetWidth;
        pill.classList.add("pulse");
        setTimeout(() => pill.classList.remove("pulse"), 360);
    }

    function renderBottomSheet(shouldPulse) {
        const { totals: matTotals, durations, activeCount } = computeActiveMaterialTotals();

        // Update nav badge
        const badge = document.getElementById("checklistNavBadge");
        if (badge) {
            badge.textContent = String(activeCount);
            badge.style.display = activeCount > 0 ? "inline-block" : "none";
        }

        const parallelMins = calculateParallelTime(durations, workshopSlots);
        const remainingEventMins = getEventRemainingMinutes();
        const exceedsEvent = remainingEventMins !== null && remainingEventMins > 0 && parallelMins > remainingEventMins;

        const sheetEl = document.getElementById("bottomSheet");
        const timeEl = document.getElementById("dockTime");
        const countEl = document.getElementById("dockItems");
        const slotEl = document.getElementById("dockSlotTag");
        const currEl = document.getElementById("dockCurrencyPill");

        if (sheetEl) sheetEl.classList.toggle("time-warning", exceedsEvent);
        if (timeEl) {
            timeEl.textContent = exceedsEvent ? `⚠️ ${formatTime(parallelMins)}` : `⏱ ${formatTime(parallelMins)}`;
            timeEl.classList.toggle("warn", exceedsEvent);
        }
        if (countEl) countEl.textContent = `${activeCount} ${activeCount === 1 ? "Item" : "Items"}`;
        if (slotEl) slotEl.textContent = `${workshopSlots} ${workshopSlots === 1 ? "Slot" : "Slots"}`;

        // Glanceable Event Currency Pill right in collapsed dock bar
        if (currEl) {
            const currName = activeEvent.eventCurrency;
            const totalCurrNeeded = matTotals[currName] || 0;
            if (totalCurrNeeded > 0) {
                const ownedCurr = ownedMaterials[currName] || 0;
                const remCurr = Math.max(0, totalCurrNeeded - ownedCurr);
                const meta = materialMetaMap.get(currName);
                const icon = meta && meta.image
                    ? `<img src="${escapeHtml(meta.image)}" alt="${escapeHtml(currName)}" class="metric-currency-icon">`
                    : "";
                currEl.innerHTML = `${icon}<span>${remCurr === 0 ? "✓ 0" : remCurr.toLocaleString()}</span>`;
                currEl.title = `${currName}: ${remCurr.toLocaleString()} remaining (Need ${totalCurrNeeded.toLocaleString()}, Have ${ownedCurr.toLocaleString()})`;
                currEl.style.display = "inline-flex";
            } else {
                currEl.style.display = "none";
            }
        }

        if (shouldPulse) pulseDockPill();

        const container = document.getElementById("sheetMaterialsContainer");
        if (!container) return;

        const entries = Object.entries(matTotals)
            .filter(([, count]) => count > 0)
            .map(([name, totalNeeded]) => {
                const owned = ownedMaterials[name] || 0;
                const remaining = Math.max(0, totalNeeded - owned);
                return {
                    name,
                    totalNeeded,
                    owned,
                    remaining,
                    ready: remaining === 0,
                    meta: materialMetaMap.get(name) || null,
                    cat: getMaterialCategory(name, activeEvent)
                };
            })
            .sort((a, b) => a.cat.order - b.cat.order || b.remaining - a.remaining || b.totalNeeded - a.totalNeeded);

        if (!entries.length) {
            container.innerHTML = `<div class="empty-state" style="padding: 22px;">Select items on the Calculator to see required materials and estimated finish time here.</div>`;
            return;
        }

        const etaStr = formatFinishEta(parallelMins);
        const hasAnyOwned = Object.values(ownedMaterials).some(v => v > 0);
        let html = `
            <div class="sheet-meta-bar">
                <div>
                    ${exceedsEvent
                        ? `<span class="sheet-eta-warn">⚠️ Queue (${escapeHtml(formatTime(parallelMins))}) exceeds remaining event time!</span>`
                        : `<span>🏁 Est. finish (${workshopSlots} ${workshopSlots === 1 ? "slot" : "slots"}): <strong>${escapeHtml(etaStr || "Now")}</strong></span>`
                    }
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                    <span class="sheet-owned-hint">Tap any material to set owned bag count</span>
                    ${hasAnyOwned ? `<button type="button" class="sheet-clear-owned-btn" onclick="clearOwnedMaterials()">Clear Owned</button>` : ""}
                </div>
            </div>
        `;

        const grouped = new Map();
        entries.forEach(item => {
            if (!grouped.has(item.cat.group)) grouped.set(item.cat.group, []);
            grouped.get(item.cat.group).push(item);
        });

        grouped.forEach((groupItems, groupName) => {
            html += `
                <div class="sheet-group">
                    <div class="sheet-group-label">${escapeHtml(groupName)}</div>
                    <div class="materials-grid">
                        ${groupItems.map(m => {
                            const iconHtml = m.meta && m.meta.image
                                ? `<img src="${escapeHtml(m.meta.image)}" alt="${escapeHtml(m.name)}" class="mat-tile-icon" loading="lazy">`
                                : `<span>📦</span>`;
                            const subLine = m.owned > 0
                                ? `Have ${m.owned.toLocaleString()} / ${m.totalNeeded.toLocaleString()}`
                                : m.cat.badge;
                            const subColor = m.owned > 0 ? "var(--text-muted)" : m.cat.color;

                            return `
                                <div
                                    class="mat-tile ${m.ready ? "is-ready" : ""}"
                                    role="button"
                                    tabindex="0"
                                    aria-label="${escapeHtml(m.name)}: ${m.remaining} remaining"
                                    onclick="openMaterialModal('${escapeJsAttr(m.name)}')"
                                    onkeydown="handleCardKey(event, () => openMaterialModal('${escapeJsAttr(m.name)}'))"
                                >
                                    <div class="mat-tile-left">
                                        <div class="mat-tile-icon-wrap">${iconHtml}</div>
                                        <div class="mat-tile-text">
                                            <span class="mat-tile-name">${escapeHtml(m.name)}</span>
                                            <span class="mat-tile-sub" style="color: ${subColor};">${escapeHtml(subLine)}</span>
                                        </div>
                                    </div>
                                    <div class="mat-tile-right">
                                        <span class="mat-tile-count">${m.ready ? "✓ Ready" : m.remaining.toLocaleString()}</span>
                                    </div>
                                </div>
                            `;
                        }).join("")}
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;
    }

    // --- TAP-TO-INSPECT DETAIL MODAL (ITEMS + OWNED MATERIAL TRACKER) ---
    function showModalWithEntry(entry, mode) {
        // mode: 'craftable' | 'material'
        const overlay = document.getElementById("itemModalOverlay");
        const content = document.getElementById("itemModalContent");
        if (!overlay || !content || !entry) return;

        inspectedItemId = mode === "craftable" ? entry.id : null;
        inspectedMaterialName = mode === "material" ? entry.name : null;

        const badges = [];
        if (entry.type) {
            badges.push(`<span class="modal-badge">${escapeHtml(entry.type.charAt(0).toUpperCase() + entry.type.slice(1))}</span>`);
        } else if (entry.source) {
            badges.push(`<span class="modal-badge">Material</span>`);
        }
        if (entry.timeMinutes) {
            badges.push(`<span class="modal-badge time">⏱ ${escapeHtml(formatTime(entry.timeMinutes))}</span>`);
        }

        let matsHtml = "";
        if (entry.mats && Object.keys(entry.mats).length > 0) {
            matsHtml = `
                <div class="modal-section-title">Required Materials (Tap any to track bag stock)</div>
                <div class="modal-mats-list">
                    ${Object.entries(entry.mats).map(([matName, qty]) => {
                        const meta = materialMetaMap.get(matName);
                        const cat = getMaterialCategory(matName, activeEvent);
                        const icon = meta && meta.image
                            ? `<img src="${escapeHtml(meta.image)}" alt="${escapeHtml(matName)}" class="modal-mat-icon">`
                            : `<span style="font-size: 1.1rem;">📦</span>`;
                        return `
                            <div
                                class="modal-mat-row"
                                role="button"
                                tabindex="0"
                                onclick="openMaterialModal('${escapeJsAttr(matName)}')"
                                onkeydown="handleCardKey(event, () => openMaterialModal('${escapeJsAttr(matName)}'))"
                            >
                                <div class="modal-mat-left">
                                    ${icon}
                                    <div style="display:flex;flex-direction:column;">
                                        <span style="font-weight:600;font-size:0.86rem;">${escapeHtml(matName)}</span>
                                        <span style="font-size:0.68rem;font-weight:700;color:${cat.color};text-transform:uppercase;">${escapeHtml(cat.group)}</span>
                                    </div>
                                </div>
                                <span class="modal-mat-qty">×${qty.toLocaleString()}</span>
                            </div>
                        `;
                    }).join("")}
                </div>
            `;
        }

        let sourceHtml = "";
        if (entry.source) {
            sourceHtml = `
                <div class="modal-section-title">How to Obtain</div>
                <div style="margin-bottom: 14px;"><span class="source-pill">📍 ${escapeHtml(entry.source)}</span></div>
            `;
        }

        let controlsHtml = "";
        if (mode === "craftable" && entry.id) {
            const qty = quantities[entry.id] || 0;
            controlsHtml = `
                <div class="modal-qty-bar">
                    <div class="modal-qty-row">
                        <span class="modal-qty-label">Queue Quantity</span>
                        <div class="qty-stepper" style="width: 152px;">
                            <button type="button" class="step-btn" onclick="updateQty('${escapeJsAttr(entry.id)}', -1)">−</button>
                            <input type="number" min="0" id="modalQtyInput" class="qty-input" value="${qty}" onchange="setQty('${escapeJsAttr(entry.id)}', this.value)" onfocus="this.select()">
                            <button type="button" class="step-btn plus" onclick="updateQty('${escapeJsAttr(entry.id)}', 1)">+</button>
                        </div>
                    </div>
                </div>
            `;
        } else if (mode === "material" && entry.name) {
            const { totals } = computeActiveMaterialTotals();
            const needed = totals[entry.name] || 0;
            const owned = ownedMaterials[entry.name] || 0;
            const rem = Math.max(0, needed - owned);
            controlsHtml = `
                <div class="modal-qty-bar">
                    <div class="modal-qty-row">
                        <div>
                            <div class="modal-qty-label">Owned in Bag</div>
                            <div style="font-size:0.74rem;color:var(--text-muted);" id="modalOwnedStatus">
                                ${needed > 0
                                    ? (rem === 0 ? `✓ Ready! (Need ${needed.toLocaleString()})` : `${rem.toLocaleString()} more needed (of ${needed.toLocaleString()})`)
                                    : "Not currently in your active queue"
                                }
                            </div>
                        </div>
                        <div class="qty-stepper" style="width: 152px;">
                            <button type="button" class="step-btn" onclick="adjustOwned('${escapeJsAttr(entry.name)}', -1)">−</button>
                            <input type="number" min="0" id="modalOwnedInput" class="qty-input" value="${owned}" onchange="setOwned('${escapeJsAttr(entry.name)}', this.value)" onfocus="this.select()">
                            <button type="button" class="step-btn plus" onclick="adjustOwned('${escapeJsAttr(entry.name)}', 1)">+</button>
                        </div>
                    </div>
                    ${needed > 0 ? `
                        <div class="modal-owned-shortcuts">
                            <button type="button" class="modal-shortcut-btn ready" onclick="setOwned('${escapeJsAttr(entry.name)}', ${needed})">✓ Mark All Owned (${needed.toLocaleString()})</button>
                            <button type="button" class="modal-shortcut-btn" onclick="setOwned('${escapeJsAttr(entry.name)}', 0)">Reset to 0</button>
                        </div>
                    ` : ""}
                </div>
            `;
        }

        content.innerHTML = `
            <div class="modal-sprite-stage">
                ${entry.image ? `<img src="${escapeHtml(entry.image)}" alt="${escapeHtml(entry.name)}" class="modal-sprite-img">` : `<span style="font-size:3rem;">✨</span>`}
            </div>
            <div class="modal-badges">${badges.join("")}</div>
            <h2 class="modal-title">${escapeHtml(entry.name)}</h2>
            ${entry.lore ? `<p class="modal-lore">"${escapeHtml(entry.lore)}"</p>` : ""}
            ${matsHtml}
            ${sourceHtml}
            ${controlsHtml}
        `;

        overlay.classList.add("open");
    }

    window.openItemModalById = function (itemId) {
        const found = getAllActiveCraftables().find(i => i.id === itemId);
        if (found) showModalWithEntry(found, "craftable");
    };

    window.openMaterialModal = function (matName) {
        const meta = materialMetaMap.get(matName);
        if (meta) {
            showModalWithEntry(meta, "material");
        } else {
            const cat = getMaterialCategory(matName, activeEvent);
            showModalWithEntry({ name: matName, source: cat.group, lore: "" }, "material");
        }
    };

    window.openCatalogModal = function (payloadKey) {
        const record = catalogLookup.get(payloadKey);
        if (!record) return;
        showModalWithEntry(record.entry, record.isCraftable ? "craftable" : "material");
    };

    window.closeItemModal = function (ev) {
        if (ev && ev.target !== ev.currentTarget) return;
        const overlay = document.getElementById("itemModalOverlay");
        if (overlay) overlay.classList.remove("open");
        inspectedItemId = null;
        inspectedMaterialName = null;
    };

    // --- OWNED MATERIAL HANDLERS ---
    function refreshOwnedModalDisplay(matName) {
        if (inspectedMaterialName !== matName) return;
        const owned = ownedMaterials[matName] || 0;
        const input = document.getElementById("modalOwnedInput");
        if (input) input.value = owned;
        const status = document.getElementById("modalOwnedStatus");
        if (status) {
            const { totals } = computeActiveMaterialTotals();
            const needed = totals[matName] || 0;
            const rem = Math.max(0, needed - owned);
            status.textContent = needed > 0
                ? (rem === 0 ? `✓ Ready! (Need ${needed.toLocaleString()})` : `${rem.toLocaleString()} more needed (of ${needed.toLocaleString()})`)
                : "Not currently in your active queue";
        }
    }

    window.setOwned = function (matName, rawVal) {
        const val = Math.max(0, parseInt(rawVal, 10) || 0);
        if (val === 0) delete ownedMaterials[matName];
        else ownedMaterials[matName] = val;
        saveState();
        renderBottomSheet(false);
        refreshOwnedModalDisplay(matName);
    };

    window.adjustOwned = function (matName, delta) {
        const next = Math.max(0, (ownedMaterials[matName] || 0) + delta);
        window.setOwned(matName, next);
    };

    window.clearOwnedMaterials = function () {
        const snapshot = { ...ownedMaterials };
        ownedMaterials = {};
        saveState();
        renderBottomSheet(false);
        showToast("Cleared owned material counts", () => {
            ownedMaterials = snapshot;
            saveState();
            renderBottomSheet(false);
        });
    };

    // --- QUANTITY & CHECKLIST HANDLERS ---
    function syncAllViews(shouldPulseDock) {
        saveState();
        renderCalculatorGrid();
        renderChecklist();
        renderHeroProgress();
        renderBottomSheet(Boolean(shouldPulseDock));
        if (currentTab === "statsTab") renderStats();
        if (inspectedItemId) {
            const input = document.getElementById("modalQtyInput");
            if (input) input.value = quantities[inspectedItemId] || 0;
        }
    }

    window.updateQty = function (itemId, delta) {
        quantities[itemId] = Math.max(0, (quantities[itemId] || 0) + delta);
        syncAllViews(true);
    };

    window.setQty = function (itemId, rawVal) {
        quantities[itemId] = Math.max(0, parseInt(rawVal, 10) || 0);
        syncAllViews(true);
    };

    window.completeCraft = function (itemId) {
        if ((quantities[itemId] || 0) <= 0) return;
        const item = getAllActiveCraftables().find(i => i.id === itemId);
        quantities[itemId]--;
        completedCrafts[itemId] = (completedCrafts[itemId] || 0) + 1;
        syncAllViews(true);
        showToast(`Crafted ${item ? item.name : "item"}`, () => {
            window.undoCraft(itemId);
        });
    };

    window.undoCraft = function (itemId) {
        if ((completedCrafts[itemId] || 0) <= 0) return;
        completedCrafts[itemId]--;
        quantities[itemId] = (quantities[itemId] || 0) + 1;
        syncAllViews(false);
    };

    window.resetEventProgress = function () {
        const snapQty = { ...quantities };
        const snapDone = { ...completedCrafts };
        const snapOwned = { ...ownedMaterials };
        const hasAnything =
            Object.values(snapQty).some(v => v > 0) ||
            Object.values(snapDone).some(v => v > 0) ||
            Object.values(snapOwned).some(v => v > 0);
        if (!hasAnything) return;

        quantities = {};
        completedCrafts = {};
        ownedMaterials = {};
        hasCelebratedCompletion = false;
        syncAllViews(false);

        showToast(`Reset ${activeEvent.name} progress`, () => {
            quantities = snapQty;
            completedCrafts = snapDone;
            ownedMaterials = snapOwned;
            syncAllViews(false);
        });
    };

    window.switchCategory = function (category) {
        currentCategory = category;
        const furnBtn = document.getElementById("subTabFurniture");
        const petsBtn = document.getElementById("subTabPets");
        if (furnBtn && petsBtn) {
            furnBtn.classList.toggle("active-furniture", category === "furniture");
            petsBtn.classList.toggle("active-pets", category === "pets");
            furnBtn.setAttribute("aria-selected", String(category === "furniture"));
            petsBtn.setAttribute("aria-selected", String(category === "pets"));
        }
        renderCalculatorGrid();
    };

    window.switchTab = function (tabId) {
        currentTab = tabId;
        document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
        document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));

        const panel = document.getElementById(tabId);
        if (panel) panel.classList.add("active");

        const navBtn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
        if (navBtn) navBtn.classList.add("active");

        const dock = document.getElementById("bottomSheet");
        const showDock = tabId === "calculatorTab" || tabId === "checklistTab";
        if (dock) dock.style.display = showDock ? "block" : "none";
        document.body.classList.toggle("no-dock", !showDock);

        if (tabId === "checklistTab") renderChecklist();
        if (tabId === "statsTab") renderStats();
        if (tabId === "materialsLoreTab") renderMaterialsAndLore();
        renderHeroProgress();
    };

    window.toggleSheet = function () {
        const sheet = document.getElementById("bottomSheet");
        const label = document.getElementById("sheetToggleLabel");
        if (!sheet) return;
        const isOpen = sheet.classList.toggle("open");
        if (label) label.textContent = isOpen ? "Hide ▾" : "Materials ▴";
    };

    window.toggleDrawer = function () {
        document.getElementById("drawer").classList.toggle("open");
        document.getElementById("drawerOverlay").classList.toggle("open");
    };

    window.closeDrawerIfOpen = function () {
        document.getElementById("drawer").classList.remove("open");
        document.getElementById("drawerOverlay").classList.remove("open");
    };

    window.copyDiscordHandle = function () {
        const badge = document.getElementById("discordCopyBadge");
        const done = () => {
            if (!badge) return;
            badge.textContent = "Copied!";
            setTimeout(() => { badge.textContent = "Copy"; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText("Benni1433").then(done).catch(() => alert("Discord: Benni1433"));
        } else {
            alert("Discord: Benni1433");
        }
    };

    // --- KEYBOARD SHORTCUTS ---
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            closeItemModal();
            closeDrawerIfOpen();
        }
    });

    // --- INIT ---
    document.addEventListener("DOMContentLoaded", () => {
        buildMaterialIndex();
        loadSavedState();
        applyEventTheme(activeEvent);
        renderHero();
        renderSlotSelector();

        const furnBtn = document.getElementById("subTabFurniture");
        const petsBtn = document.getElementById("subTabPets");
        if (furnBtn) furnBtn.textContent = `🔨 ${activeEvent.workshopTitle}`;
        if (petsBtn) petsBtn.textContent = `🐾 ${activeEvent.petWorkshopTitle}`;

        renderCalculatorGrid();
        renderChecklist();
        renderBottomSheet(false);

        const hasSavedWork = getAllActiveCraftables().some(i => (quantities[i.id] || 0) > 0 || (completedCrafts[i.id] || 0) > 0);
        switchTab(hasSavedWork ? "checklistTab" : "calculatorTab");

        // Refresh countdown + ETA every 60s
        setInterval(() => {
            updateHeroCountdown();
            renderBottomSheet(false);
        }, 60000);
    });
})();
