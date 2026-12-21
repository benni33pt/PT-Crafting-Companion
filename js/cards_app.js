/* =====================================================================
   PLAYTOGETHER COMPANION — CARD ARCHIVE MUSEUM ENGINE
   - Preserves seasonal Card Collections (Winter Romance + BT21)
   - Official Atlas_CardCollect gold card border, 1-5★ stars & album emblems
   - 3D Spin-In & Interactive Tilt Lightbox Showcase
   - Official HAEGIN Drop Rates Modal
   - Full 22-Language Support via window.PT_I18N
   ===================================================================== */

(function () {
    const collections = Array.isArray(window.PT_CARD_COLLECTIONS) ? window.PT_CARD_COLLECTIONS : [];
    const cardUI = window.PT_CARD_UI || { goldFrame: "", goldIcon: "", stars: {} };
    if (!collections.length) return;

    let activeColIdx = 0;
    let searchQuery = "";
    let currentLightboxCardIdx = null;

    // Infinite-resolution vector SVG matching Play Together's ornate scalloped Gold Card frame
    function buildGoldFrameSvg(cls, idPrefix) {
        const gId = `${idPrefix}_g`;
        const cId = `${idPrefix}_c`;
        // Outer rounded rect (201x256, r=21) with inner scalloped cutout (even-odd fill rule)
        const outer = "M 21 0 H 180 A 21 21 0 0 1 201 21 V 235 A 21 21 0 0 1 180 256 H 21 A 21 21 0 0 1 0 235 V 21 A 21 21 0 0 1 21 0 Z";
        const inner = "M 49 16 H 152 A 16 16 0 0 1 168 32 A 17 17 0 0 1 185 49 V 207 A 17 17 0 0 1 168 224 A 16 16 0 0 1 152 240 H 49 A 16 16 0 0 1 33 224 A 17 17 0 0 1 16 207 V 49 A 17 17 0 0 1 33 32 A 16 16 0 0 1 49 16 Z";
        return `<svg class="${cls}" viewBox="0 0 201 256" preserveAspectRatio="none" aria-hidden="true">
            <defs>
                <linearGradient id="${gId}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#FFF59D"/>
                    <stop offset="38%" stop-color="#FFE05C"/>
                    <stop offset="100%" stop-color="#FFB61D"/>
                </linearGradient>
                <clipPath id="${cId}"><path fill-rule="evenodd" d="${outer} ${inner}"/></clipPath>
            </defs>
            <path fill="url(#${gId})" fill-rule="evenodd" d="${outer} ${inner}"/>
            <g clip-path="url(#${cId})">
                <polygon points="-10,48 92,-12 132,-12 -10,74" fill="rgba(255,255,255,0.68)"/>
                <polygon points="10,264 212,146 212,170 46,264" fill="rgba(255,255,255,0.22)"/>
            </g>
            <path d="${inner}" fill="none" stroke="#C98712" stroke-width="2.2"/>
            <rect x="1.2" y="1.2" width="198.6" height="253.6" rx="20" fill="none" stroke="#D99816" stroke-width="2.4"/>
        </svg>`;
    }

    function getActiveCol() {
        return collections[activeColIdx] || collections[0];
    }

    function getAllCards(col = getActiveCol()) {
        return col.albums.flatMap(a => a.cards);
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

    function getCardTitle(card) {
        return (window.PT_I18N && card.stringKey) ? window.PT_I18N.str(card.stringKey, card.name) : card.name;
    }

    function getAlbumTitle(album) {
        return (window.PT_I18N && album.stringKey) ? window.PT_I18N.str(album.stringKey, album.name) : album.name;
    }

    function getCollectionTitle(col = getActiveCol()) {
        return (window.PT_I18N && col.titleStringKey) ? window.PT_I18N.str(col.titleStringKey, col.title) : col.title;
    }

    // -----------------------------------------------------------------
    // Toast Notification
    // -----------------------------------------------------------------
    const toastWrap = document.getElementById("toastWrap");
    const toastMsg = document.getElementById("toastMessage");
    const toastUndoBtn = document.getElementById("toastUndoBtn");
    let toastTimer = null;
    let pendingToastAction = null;

    function showToast(message, actionFn, actionLabel = "Undo") {
        if (toastTimer) clearTimeout(toastTimer);
        pendingToastAction = actionFn || null;
        toastMsg.textContent = message;
        toastUndoBtn.textContent = actionLabel || "Undo";
        toastUndoBtn.style.display = actionFn ? "inline-flex" : "none";
        toastWrap.classList.add("visible");
        toastTimer = setTimeout(() => {
            toastWrap.classList.remove("visible");
            pendingToastAction = null;
        }, 5200);
    }

    toastUndoBtn.addEventListener("click", () => {
        if (typeof pendingToastAction === "function") {
            const fn = pendingToastAction;
            pendingToastAction = null;
            if (toastTimer) clearTimeout(toastTimer);
            toastWrap.classList.remove("visible");
            fn();
        }
    });

    // -----------------------------------------------------------------
    // Render Unified Sidebar Collection Switcher, Hero & Albums Gallery
    // -----------------------------------------------------------------
    const drawerColAccordion = document.getElementById("drawerColAccordion");
    const drawerColToggle = document.getElementById("drawerColToggle");
    const drawerColList = document.getElementById("drawerColList");
    const drawerCollectionName = document.getElementById("drawerCollectionName");
    const cardArchiveBanner = document.getElementById("cardArchiveBanner");
    const cardArchiveBannerText = document.getElementById("cardArchiveBannerText");
    const returnActiveColBtn = document.getElementById("returnActiveColBtn");
    const cardHeroArtImg = document.getElementById("cardHeroArtImg");
    const cardSeasonPill = document.getElementById("cardSeasonPill");
    const cardSeasonSub = document.getElementById("cardSeasonSub");

    function renderDrawerCollectionIndex() {
        if (!drawerColList) return;
        const activeCols = collections.map((col, idx) => ({ col, idx })).filter(x => !x.col.archived);
        const archivedCols = collections.map((col, idx) => ({ col, idx })).filter(x => x.col.archived);

        const renderRow = ({ col, idx }, archived) => {
            const selected = idx === activeColIdx;
            const iconSrc = col.albums[0] ? col.albums[0].emblem : "";
            const title = getCollectionTitle(col);
            const subLine = `${col.period} · ${col.totalCards} Cards`;
            const badgeClass = archived ? "archive" : "mint";
            const badgeText = selected ? (archived ? "Viewing" : "Active") : (archived ? "Archive" : "Active");
            return `
                <button type="button" class="drawer-event-item ${selected ? "is-selected" : ""}" data-season-idx="${idx}" aria-current="${selected ? "true" : "false"}">
                    ${iconSrc ? `<img src="${esc(iconSrc)}" alt="" class="drawer-event-icon is-emblem" loading="lazy">` : ""}
                    <span class="drawer-event-meta">
                        <span class="drawer-event-title">${esc(title)}</span>
                        <span class="drawer-event-sub tabular">${esc(subLine)}</span>
                    </span>
                    <span class="drawer-pill-badge ${badgeClass}">${esc(badgeText)}</span>
                </button>
            `;
        };

        let html = "";
        if (activeCols.length) {
            html += `<div class="drawer-event-subhead">Current Season</div>`;
            html += activeCols.map(item => renderRow(item, false)).join("");
        }
        if (archivedCols.length) {
            html += `<div class="drawer-event-subhead">Archived Collections (${archivedCols.length})</div>`;
            html += archivedCols.map(item => renderRow(item, true)).join("");
        }
        html += `<div class="drawer-event-hint">Past card collections stay preserved here as new seasonal sets arrive.</div>`;
        drawerColList.innerHTML = html;
    }

    function selectCollection(idx) {
        if (idx < 0 || idx >= collections.length) return;
        const changed = idx !== activeColIdx;
        activeColIdx = idx;
        renderGallery();
        if (changed) window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function renderGallery() {
        const col = getActiveCol();
        const colTitle = getCollectionTitle(col);
        const isArchived = Boolean(col.archived);

        document.getElementById("cardSeasonTitle").textContent = colTitle;
        document.getElementById("cardSeasonPeriod").textContent = col.period;
        if (cardSeasonSub) {
            cardSeasonSub.textContent = col.subtitle || "Preserved seasonal card artwork and circular album emblems — tap any card to inspect.";
        }
        if (cardSeasonPill) {
            cardSeasonPill.classList.toggle("is-archived", isArchived);
        }
        if (cardHeroArtImg && col.heroImage) {
            if (cardHeroArtImg.getAttribute("src") !== col.heroImage) {
                cardHeroArtImg.src = col.heroImage;
            }
            cardHeroArtImg.alt = `${colTitle} Key Art`;
            cardHeroArtImg.style.objectPosition = col.heroPos || "center 35%";
        }
        if (drawerCollectionName) {
            drawerCollectionName.textContent = colTitle;
        }
        if (cardArchiveBanner) {
            cardArchiveBanner.style.display = isArchived ? "flex" : "none";
            if (isArchived && cardArchiveBannerText) {
                cardArchiveBannerText.textContent = `Viewing Archived Collection · ${colTitle}`;
            }
        }
        renderDrawerCollectionIndex();

        const q = searchQuery.trim().toLowerCase();
        let shownCount = 0;

        const html = col.albums.map(album => {
            const albumTitle = getAlbumTitle(album);
            const albumMatchesSearch = q && (album.name.toLowerCase().includes(q) || albumTitle.toLowerCase().includes(q));

            const visibleCards = album.cards.filter(card => {
                if (q && !albumMatchesSearch) {
                    const loc = getCardTitle(card).toLowerCase();
                    if (!card.name.toLowerCase().includes(q) && !loc.includes(q)) return false;
                }
                return true;
            });

            if (!visibleCards.length) return "";
            shownCount += visibleCards.length;

            return `
                <section class="album-card ${album.secret ? "is-secret" : ""}">
                    <div class="album-header">
                        <div class="album-title-wrap">
                            ${album.emblem ? `<img src="${esc(album.emblem)}" alt="" class="album-emblem-img" loading="lazy">` : ""}
                            <div>
                                <div style="display:flex; align-items:center; gap:7px; margin-bottom:2px;">
                                    <span class="album-num-badge tabular">${album.secret ? "SECRET · R2" : `ALBUM #${album.index}`}</span>
                                </div>
                                <h2 class="album-title">${esc(albumTitle)}</h2>
                            </div>
                        </div>
                    </div>
                    <div class="album-grid">
                        ${visibleCards.map(card => {
                            const title = getCardTitle(card);
                            const isGold = Boolean(card.gold);
                            const starSrc = card.stars && cardUI.stars[card.stars] ? cardUI.stars[card.stars] : "";
                            return `
                                <button type="button" class="museum-card ${isGold ? "is-gold" : ""}" data-inspect-card="${card.idx}" title="${esc(title)}">
                                    <div class="museum-card-stage">
                                        <img src="${esc(card.image)}" alt="${esc(title)}" class="museum-card-art" loading="lazy" decoding="async">
                                        ${isGold ? buildGoldFrameSvg("museum-gold-frame", `mg_${card.idx}`) : ""}
                                        ${starSrc ? `<img src="${esc(starSrc)}" alt="${card.stars} stars" class="museum-card-stars">` : ""}
                                    </div>
                                    <div class="museum-card-caption"><span class="museum-card-caption-text">${esc(title)}</span></div>
                                </button>
                            `;
                        }).join("")}
                    </div>
                </section>
            `;
        }).join("");

        document.getElementById("archiveCountPill").textContent = `${shownCount} ${shownCount === 1 ? "Card" : "Cards"}`;
        document.getElementById("albumsContainer").innerHTML = html || `<div class="section-card" style="text-align:center; color:var(--text-muted);">No cards match your search.</div>`;
    }

    // -----------------------------------------------------------------
    // 3D Spin-In Card Showcase Lightbox
    // -----------------------------------------------------------------
    const scrim = document.getElementById("overlayScrim");
    const drawer = document.getElementById("sideDrawer");
    const lightbox = document.getElementById("cardLightbox");
    const lightboxBody = document.getElementById("cardLightboxBody");

    function closeOverlays() {
        scrim.classList.remove("open");
        drawer.classList.remove("open");
        lightbox.classList.remove("open");
        currentLightboxCardIdx = null;
    }

    const preloadedImages = new Map();
    function preloadCardImage(src) {
        if (!src) return Promise.resolve();
        if (preloadedImages.has(src)) return preloadedImages.get(src);
        const p = new Promise(resolve => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => {
                if (typeof img.decode === "function") img.decode().catch(() => {}).finally(resolve);
                else resolve();
            };
            img.onerror = () => resolve();
            img.src = src;
        });
        preloadedImages.set(src, p);
        return p;
    }

    let isLightboxFlipping = false;

    function populateLightboxDom(cardIdx) {
        const col = getActiveCol();
        const cards = getAllCards(col);
        const card = cards[cardIdx];
        if (!card) return;
        currentLightboxCardIdx = cardIdx;
        const album = col.albums[card.albumIndex - 1];
        const title = getCardTitle(card);
        const albumTitle = getAlbumTitle(album);
        const isGold = Boolean(card.gold);
        const starSrc = card.stars && cardUI.stars[card.stars] ? cardUI.stars[card.stars] : "";

        const card3d = document.getElementById("lightboxCard3d");
        if (!card3d) return;
        card3d.classList.toggle("is-gold", isGold);
        const artImg = document.getElementById("lbArtImg");
        if (artImg) { artImg.src = card.image; artImg.alt = title; }
        const frameEl = document.getElementById("lbGoldFrame");
        if (frameEl) {
            frameEl.style.display = isGold ? "block" : "none";
        }
        const starImg = document.getElementById("lbStarsImg");
        if (starImg) {
            starImg.style.display = starSrc ? "block" : "none";
            if (starSrc) { starImg.src = starSrc; starImg.alt = `${card.stars} stars`; }
        }
        const albEmblem = document.getElementById("lbAlbumEmblem");
        if (albEmblem) {
            albEmblem.style.display = album.emblem ? "block" : "none";
            if (album.emblem) albEmblem.src = album.emblem;
        }
        const albLabel = document.getElementById("lbAlbumLabel");
        if (albLabel) albLabel.textContent = `${album.secret ? "Secret R2" : `Album #${album.index}`} · ${albumTitle}`;
        const titleEl = document.getElementById("lbTitle");
        if (titleEl) titleEl.textContent = title;
        const subEl = document.getElementById("lbSub");
        if (subEl) subEl.textContent = `${getCollectionTitle(col)} · Card ${card.idx + 1} of ${col.totalCards}`;
        const rateEl = document.getElementById("lbRateLine");
        if (rateEl) {
            if (card.dropRateR1 || card.dropRateR2) {
                rateEl.style.display = "block";
                rateEl.innerHTML = `Regular Card Pack: ${[card.dropRateR1 ? `R1 <strong>${esc(card.dropRateR1)}</strong>` : "", card.dropRateR2 ? `R2 <strong>${esc(card.dropRateR2)}</strong>` : ""].filter(Boolean).join(" · ")}`;
            } else {
                rateEl.style.display = "none";
                rateEl.innerHTML = "";
            }
        }
        const saveBtn = document.getElementById("lbSaveBtn");
        if (saveBtn) {
            saveBtn.href = card.image;
            saveBtn.download = `${title.replace(/[^a-zA-Z0-9 _-]/g, "")}.png`;
        }
    }

    function ensureLightboxShell() {
        if (document.getElementById("lightboxCard3d")) return;
        lightboxBody.innerHTML = `
            <button type="button" class="glass-icon-btn modal-close-corner" id="lightboxCloseBtn" aria-label="Close viewer">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>

            <div class="lightbox-stage-wrap">
                <div class="lightbox-card-3d" id="lightboxCard3d">
                    <div class="lightbox-face lightbox-face-front">
                        <img id="lbArtImg" src="" alt="" class="lightbox-art">
                        <div id="lbGoldFrame" class="lightbox-gold-frame" style="display:none;">${buildGoldFrameSvg("lightbox-gold-frame", "lb_gold")}</div>
                        <img id="lbStarsImg" src="" alt="" class="lightbox-stars" style="display:none;">
                        <div class="lightbox-glare" id="lightboxGlare"></div>
                    </div>
                    <div class="lightbox-face lightbox-face-back">
                        ${cardUI.goldIcon ? `<img src="${esc(cardUI.goldIcon)}" alt="">` : ""}
                        <span>Play Together</span>
                    </div>
                </div>
            </div>

            <div class="lightbox-meta">
                <div class="lightbox-album-row">
                    <img id="lbAlbumEmblem" src="" alt="" style="display:none;">
                    <span id="lbAlbumLabel"></span>
                </div>
                <h2 class="lightbox-title" id="lbTitle"></h2>
                <div class="lightbox-sub tabular" id="lbSub"></div>
                <div class="lightbox-rate-line tabular" id="lbRateLine" style="display:none;"></div>
            </div>

            <div class="lightbox-controls">
                <button type="button" class="action-chip" id="lbPrevBtn" aria-label="Previous card">← Prev</button>
                <a class="action-chip primary" id="lbSaveBtn" href="#" download style="text-decoration:none;">Save Art</a>
                <button type="button" class="action-chip" id="lbNextBtn" aria-label="Next card">Next →</button>
            </div>
        `;

        const card3d = document.getElementById("lightboxCard3d");
        const glare = document.getElementById("lightboxGlare");

        card3d.addEventListener("animationend", () => {
            card3d.classList.remove("is-spinning-in", "is-manual-spin", "is-flip-in-next", "is-flip-in-prev");
            isLightboxFlipping = false;
        });

        card3d.addEventListener("pointermove", e => {
            if (e.pointerType !== "mouse" || isLightboxFlipping) return;
            if (card3d.classList.contains("is-spinning-in") || card3d.classList.contains("is-manual-spin")) return;
            const rect = card3d.getBoundingClientRect();
            const px = (e.clientX - rect.left) / rect.width;
            const py = (e.clientY - rect.top) / rect.height;
            const rotY = (px - 0.5) * 24;
            const rotX = (0.5 - py) * 20;
            card3d.style.transform = `rotateY(${rotY.toFixed(1)}deg) rotateX(${rotX.toFixed(1)}deg) scale(1.03)`;
            if (glare) {
                glare.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
                glare.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
            }
        });

        card3d.addEventListener("pointerleave", () => {
            card3d.style.transform = "";
        });

        document.getElementById("lightboxCloseBtn").addEventListener("click", closeOverlays);
        document.getElementById("lbPrevBtn").addEventListener("click", () => {
            if (currentLightboxCardIdx === null) return;
            const total = getAllCards().length;
            openCardLightbox((currentLightboxCardIdx - 1 + total) % total, "prev");
        });
        document.getElementById("lbNextBtn").addEventListener("click", () => {
            if (currentLightboxCardIdx === null) return;
            const total = getAllCards().length;
            openCardLightbox((currentLightboxCardIdx + 1) % total, "next");
        });
    }

    async function openCardLightbox(cardIdx, transitionMode = "open") {
        if (isLightboxFlipping && transitionMode !== "open") return;
        const col = getActiveCol();
        const cards = getAllCards(col);
        const card = cards[cardIdx];
        if (!card) return;

        ensureLightboxShell();
        const card3d = document.getElementById("lightboxCard3d");

        // Warm adjacent cards in background
        const prevIdx = (cardIdx - 1 + cards.length) % cards.length;
        const nextIdx = (cardIdx + 1) % cards.length;
        preloadCardImage(cards[prevIdx].image);
        preloadCardImage(cards[nextIdx].image);

        if (transitionMode === "next" || transitionMode === "prev") {
            await preloadCardImage(card.image);
            isLightboxFlipping = true;
            card3d.style.transform = "";
            card3d.classList.remove("is-spinning-in", "is-manual-spin", "is-flip-in-next", "is-flip-in-prev", "is-flip-out-next", "is-flip-out-prev");
            const outCls = transitionMode === "next" ? "is-flip-out-next" : "is-flip-out-prev";
            const inCls = transitionMode === "next" ? "is-flip-in-next" : "is-flip-in-prev";
            card3d.classList.add(outCls);
            setTimeout(() => {
                populateLightboxDom(cardIdx);
                card3d.classList.remove(outCls);
                void card3d.offsetWidth;
                card3d.classList.add(inCls);
            }, 145);
            return;
        }

        // Initial open: grid image is already decoded, so animate immediately with zero rAF flash/hitch
        populateLightboxDom(cardIdx);
        card3d.style.transform = "";
        card3d.classList.remove("is-spinning-in", "is-manual-spin", "is-flip-in-next", "is-flip-in-prev", "is-flip-out-next", "is-flip-out-prev");
        void card3d.offsetWidth;
        card3d.classList.add("is-spinning-in");
        scrim.classList.add("open");
        lightbox.classList.add("open");
    }

    // -----------------------------------------------------------------
    // Events & Wiring
    // -----------------------------------------------------------------
    if (drawerColToggle && drawerColAccordion) {
        drawerColToggle.addEventListener("click", () => {
            const open = drawerColAccordion.classList.toggle("is-open");
            drawerColToggle.setAttribute("aria-expanded", String(open));
        });
    }

    if (drawerColList) {
        drawerColList.addEventListener("click", e => {
            const btn = e.target.closest("[data-season-idx]");
            if (!btn) return;
            const idx = Number(btn.dataset.seasonIdx);
            closeOverlays();
            selectCollection(idx);
        });
    }

    if (returnActiveColBtn) {
        returnActiveColBtn.addEventListener("click", () => {
            const activeIdx = collections.findIndex(c => !c.archived);
            selectCollection(activeIdx >= 0 ? activeIdx : 0);
        });
    }

    const copyDiscordBtn = document.getElementById("copyDiscordBtn");
    const discordCopyLabel = document.getElementById("discordCopyLabel");
    if (copyDiscordBtn) {
        copyDiscordBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText("Benni1433");
            } catch (_) {
                // fallback silent
            }
            if (discordCopyLabel) {
                discordCopyLabel.textContent = "Copied!";
                setTimeout(() => { discordCopyLabel.textContent = "Discord"; }, 1800);
            }
            showToast("Copied Discord username: Benni1433");
        });
    }

    document.getElementById("cardSearchInput").addEventListener("input", e => {
        searchQuery = e.target.value || "";
        renderGallery();
    });

    document.getElementById("albumsContainer").addEventListener("click", e => {
        const cardBtn = e.target.closest("[data-inspect-card]");
        if (!cardBtn) return;
        openCardLightbox(Number(cardBtn.dataset.inspectCard), "open");
    });

    // Lightbox backdrop click closes
    lightbox.addEventListener("click", e => {
        if (e.target === lightbox) closeOverlays();
    });

    // Keyboard nav inside lightbox
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") closeOverlays();
        if (currentLightboxCardIdx !== null) {
            const total = getAllCards().length;
            if (e.key === "ArrowLeft") openCardLightbox((currentLightboxCardIdx - 1 + total) % total, "prev");
            if (e.key === "ArrowRight") openCardLightbox((currentLightboxCardIdx + 1) % total, "next");
        }
    });

    // Sidebar & Language Picker
    document.getElementById("drawerOpenBtn").addEventListener("click", () => {
        scrim.classList.add("open");
        drawer.classList.add("open");
    });
    document.getElementById("drawerCloseBtn").addEventListener("click", closeOverlays);
    scrim.addEventListener("click", closeOverlays);

    const scrollTopBtn = document.getElementById("scrollTopBtn");
    window.addEventListener("scroll", () => {
        scrollTopBtn.classList.toggle("visible", window.scrollY > 360);
    }, { passive: true });
    scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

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
        renderGallery();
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
    renderGallery();

    (async function initLang() {
        if (!window.PT_I18N) return;
        renderDrawerLangPicker();
        const saved = window.PT_I18N.getSavedLang();
        if (saved) {
            if (saved !== "en") await switchLanguage(saved, true);
            return;
        }
        const detected = window.PT_I18N.detectBrowserLang();
        if (detected && detected !== "en") {
            const meta = await window.PT_I18N.setLang(detected, true);
            applyStaticI18n();
            renderDrawerLangPicker();
            renderGallery();
            showToast(
                t("toast.langAuto", "Language set to {lang}").replace("{lang}", meta.native),
                () => switchLanguage("en"),
                t("toast.switchEnglish", "English")
            );
        }
    })();
})();
