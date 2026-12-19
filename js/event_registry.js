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
        statusLabel: "Active Seasonal Event",
        // Official event end: December 27, 2026 at 23:59 UTC (Notice #8586)
        endUtcISO: "2026-12-27T23:59:59Z",
        patchNotesUrl: "https://notice.haegin.kr/article/8586/English",
        itemsVar: "musicBoxVillageItems",
        petsVar: "musicBoxVillagePets",
        glossaryVar: "musicBoxVillageGlossary",
        eventCurrency: "Music Box Wind-Up Key",
        critters: [
            "Ring-A-Ding Dice Cube",
            "Smile Roadster",
            "Windup Santa Toy",
            "Santa Penguin Toy",
            "Toucan Rattle"
        ],
        excavation: [
            "Rusty Gear",
            "Red Ball of Yarn",
            "Old Wind-Up Key",
            "Worn Fabric Scrap",
            "Old Bunny Doll"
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
            glowPrimary: "rgba(230, 80, 100, 0.20)",
            glowSecondary: "rgba(245, 196, 81, 0.16)",
            glowTertiary: "rgba(62, 201, 155, 0.12)"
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
    return {
        items: resolveGlobalBinding(eventConfig.itemsVar),
        pets: resolveGlobalBinding(eventConfig.petsVar),
        glossary: resolveGlobalBinding(eventConfig.glossaryVar)
    };
}

function getEventById(eventId) {
    return PT_EVENTS.find(e => e.id === eventId) || PT_EVENTS[0];
}
