/* =====================================================================
   PLAYTOGETHER COMPANION 2.0 — EVENT REGISTRY & DYNAMIC THEMES
   Official Music Box Village dates from Haegin Notice #8586:
     Dec 10, 2026 (after maintenance) - Dec 27, 2026 23:59 UTC
   ===================================================================== */

const PT_ACTIVE_EVENT_ID = "music_box_village";

const PT_EVENTS = [
    {
        id: "music_box_village",
        name: "Music Box Village",
        shortName: "Music Box",
        emoji: "🎄",
        workshopTitle: "Music Box Workshop",
        petWorkshopTitle: "Mouse Workshop",
        tagline: "Gather wind-up toys, excavation relics, and Music Box Wind-Up Keys to restore the village.",
        heroImage: "Images/MusicBoxVillage/MusicBoxVillage.png",
        heroPosition: "center 62%",
        heroCompactPosition: "center 56%",
        bgmId: "music_box_village",
        appIcon180: "Images/MusicBoxVillage/app-icon-180.png",
        appIcon512: "Images/MusicBoxVillage/app-icon-512.png",
        eventEmblem: "Images/MusicBoxVillage/event-emblem.png",
        eventPeriod: "Dec 10 – Dec 27, 2026",
        summaryImage: "Images/MusicBoxVillage/card-snowman.png",
        summaryPosY: 0.95,
        summaryBackdrops: [
            { id: "snowman", label: "Key Snowman", image: "Images/MusicBoxVillage/card-snowman.png", posY: 0.95 },
            { id: "hero", label: "Village Hero", image: "Images/MusicBoxVillage/MusicBoxVillage.png", posY: 0.72 },
            { id: "ballerina", label: "Ballerina Stage", image: "Images/MusicBoxVillage/card-ballerina.png", posY: 0.24 }
        ],
        summaryBuckets: [
            { label: "CRITTERS USED", color: "#FF7B93", sourceKey: "critters" },
            { label: "RELICS USED", color: "#F4B46C", sourceKey: "excavation" }
        ],
        collectionMeta: {
            critter: { pill: "Toys (Net)", heading: "Music Box Toys (Net)", accent: "var(--accent-rose)" },
            excavation: { pill: "Excavation", heading: "Excavation Relics & Chest", accent: "var(--accent-pet)" },
            pet: { pill: "Mouse Pets", heading: "Mouse Pets (Hatched)", accent: "var(--accent-pet)", isPet: true }
        },
        statusLabel: "Active Seasonal Event",
        // Official event end: December 27, 2026 at 23:59 UTC (Notice #8586)
        endUtcISO: "2026-12-27T23:59:59Z",
        patchNotesUrl: "https://notice.haegin.kr/article/8586/English",
        itemsVar: "musicBoxVillageItems",
        petsVar: "musicBoxVillagePets",
        glossaryVar: "musicBoxVillageGlossary",
        eventCurrency: "Music Box Wind-Up Key",
        eventCurrencyShort: "Keys",
        critters: [
            "Sniffling Teddy Bear",
            "Windup Dinosaur Toy",
            "Windup Santa Toy",
            "Santa Penguin Toy",
            "Smile Roadster",
            "Block Airplane",
            "Toucan Rattle",
            "Oinky-Oinky Piggy Bank",
            "Ride-On Toy Pony",
            "Clown Roly-Poly",
            "Pink Stuffed Octopus",
            "Blue Stuffed Octopus",
            "Rawrligator",
            "Thunder Mecha Robot",
            "Ring-A-Ding Dice Cube"
        ],
        excavation: [
            "Old Teddy Bear",
            "Old Bunny Doll",
            "Old Angel Statue",
            "Old Rocking Horse",
            "Old Snowman Doll",
            "Old Wind-Up Key",
            "Worn Fabric Scrap",
            "Red Ball of Yarn",
            "Rusty Gear",
            "Toy Soldier",
            "Carousel Horse",
            "Old Music Box Chest"
        ],
        theme: {
            bgBase: "#0E0B14",
            bgSurface: "rgba(25, 20, 36, 0.76)",
            bgSurfaceStrong: "rgba(26, 20, 38, 0.95)",
            accent: "#F5C451",
            accentSoft: "rgba(245, 196, 81, 0.16)",
            accentSecondary: "#E65064",
            accentSecondarySoft: "rgba(230, 80, 100, 0.16)",
            accentTertiary: "#3EC99B",
            accentTertiarySoft: "rgba(62, 201, 155, 0.16)",
            accentPet: "#F4B46C",
            accentPetSoft: "rgba(244, 180, 108, 0.16)",
            glowPrimary: "rgba(230, 80, 100, 0.17)",
            glowSecondary: "rgba(245, 196, 81, 0.13)",
            glowTertiary: "rgba(124, 58, 237, 0.13)"
        }
    }
];

function resolveGlobalBinding(varName) {
    if (!varName) return [];
    const lookup = {
        musicBoxVillageItems: () => (typeof musicBoxVillageItems !== "undefined" ? musicBoxVillageItems : []),
        musicBoxVillagePets: () => (typeof musicBoxVillagePets !== "undefined" ? musicBoxVillagePets : []),
        musicBoxVillageGlossary: () => (typeof musicBoxVillageGlossary !== "undefined" ? musicBoxVillageGlossary : [])
    };
    if (lookup[varName]) return lookup[varName]();
    if (typeof window !== "undefined" && typeof window[varName] !== "undefined") {
        return window[varName];
    }
    return [];
}

function getEventDataset(eventConfig) {
    if (!eventConfig) return { items: [], pets: [], glossary: [] };
    if (
        typeof window !== "undefined" &&
        window.PT_EVENT_DATASETS &&
        window.PT_EVENT_DATASETS[eventConfig.id]
    ) {
        const reg = window.PT_EVENT_DATASETS[eventConfig.id];
        return {
            items: Array.isArray(reg.items) ? reg.items : [],
            pets: Array.isArray(reg.pets) ? reg.pets : [],
            glossary: Array.isArray(reg.glossary) ? reg.glossary : []
        };
    }
    return {
        items: resolveGlobalBinding(eventConfig.itemsVar),
        pets: resolveGlobalBinding(eventConfig.petsVar),
        glossary: resolveGlobalBinding(eventConfig.glossaryVar)
    };
}

function getEventById(eventId) {
    return PT_EVENTS.find(e => e.id === eventId) || PT_EVENTS[0];
}

function isArchivedEvent(eventConfig) {
    if (!eventConfig) return false;
    return eventConfig.id !== PT_ACTIVE_EVENT_ID || Boolean(eventConfig.archived);
}

function getActiveEventConfig() {
    return getEventById(PT_ACTIVE_EVENT_ID);
}
