/* =====================================================================
   PLAYTOGETHER COMPANION — OVERWORLD & EVENT BGM CATALOG
   Curated from Play Together's bgm_*.bundle (overworld + seasonal/past
   events only; My House / Home / Farm / Party radio tracks omitted).
   All files are lazy-loaded via <audio preload="none"> only when played.
   ===================================================================== */

const PT_BGM_TRACKS = [
    // Active Seasonal Event
    { id: "music_box_village", eventId: "music_box_village", title: "Music Box Village", category: "event", badge: "Active Event", src: "audio/bgm_event_orgelvillage.mp3" },

    // Kaia Island Overworld (Kaia Plaza Day = Main fallback default for events without BGM)
    { id: "kaia_plaza_day", isMainDefault: true, title: "Kaia Plaza (Day)", category: "overworld", badge: "Main", src: "audio/bgm_square_01.mp3" },
    { id: "kaia_plaza_night", title: "Kaia Plaza (Night)", category: "overworld", badge: "Overworld", src: "audio/bgm_square_night_01.mp3" },
    { id: "downtown", title: "Downtown", category: "overworld", badge: "Overworld", src: "audio/bgm_downtown.mp3" },
    { id: "resort_island", title: "Resort Island", category: "overworld", badge: "Overworld", src: "audio/bgm_resortisland.mp3" },
    { id: "hometown", title: "Hometown Streets", category: "overworld", badge: "Overworld", src: "audio/bgm_town_01.mp3" },
    { id: "school_day", title: "School (Day)", category: "overworld", badge: "Overworld", src: "audio/bgm_school_01.mp3" },
    { id: "school_courtyard", title: "School (Courtyard)", category: "overworld", badge: "Overworld", src: "audio/bgm_school_02.mp3" },
    { id: "school_night", title: "School (Night)", category: "overworld", badge: "Overworld", src: "audio/bgm_school_night_01.mp3" },
    { id: "haunted_school", title: "Haunted School", category: "overworld", badge: "Overworld", src: "audio/bgm_horrorschool_main.mp3" },
    { id: "aquarium", title: "Aquarium", category: "overworld", badge: "Overworld", src: "audio/BGM_Aquarium.mp3" },

    // Seasonal & Past Events
    { id: "plaza_xmas_2026", title: "Plaza — Christmas 2026", category: "event", badge: "Seasonal", src: "audio/bgm_square_2026xmas.mp3" },
    { id: "plaza_halloween", title: "Plaza — Halloween", category: "event", badge: "Seasonal", src: "audio/bgm_square_01_halloween.mp3" },
    { id: "event_2025_dinosaur", title: "Dinosaur Park (2025)", category: "event", badge: "Past Event", src: "audio/bgm_event_2025dinosaur.mp3" },
    { id: "event_2025_halloween", title: "Halloween Village (2025)", category: "event", badge: "Past Event", src: "audio/bgm_event_2025halloween.mp3" },
    { id: "event_2025_cruise", title: "Luxury Cruise (2025)", category: "event", badge: "Past Event", src: "audio/bgm_event_2025luxurycruise.mp3" },
    { id: "event_frost_dragon", title: "Frost Dragon", category: "event", badge: "Past Event", src: "audio/bgm_event_frost_dragon.mp3" },
    { id: "event_magic_academy", title: "Magic Academy", category: "event", badge: "Past Event", src: "audio/bgm_event_magic_academy.mp3" },
    { id: "event_majesty", title: "Majesty Kingdom", category: "event", badge: "Past Event", src: "audio/bgm_event_majesty.mp3" },
    { id: "event_dreamloops", title: "Dream World", category: "event", badge: "Past Event", src: "audio/bgm_event_dream_dreamloops.mp3" },
    { id: "event_minime", title: "Mini-Me World", category: "event", badge: "Past Event", src: "audio/bgm_event_minime.mp3" },
    { id: "event_spy", title: "Secret Agent", category: "event", badge: "Past Event", src: "audio/bgm_event_spy_loop.mp3" },
    { id: "event_strangevillage", title: "Strange Village", category: "event", badge: "Past Event", src: "audio/bgm_event_strangevillage.mp3" },
    { id: "event_summer_fest", title: "Summer Festival", category: "event", badge: "Past Event", src: "audio/bgm_event_summerfestival_03.mp3" },
    { id: "event_teenieping", title: "Teenieping Event", category: "event", badge: "Past Event", src: "audio/bgm_event_teenieping_opening.mp3" },
    { id: "event_tianlong", title: "Tianlong Festival", category: "event", badge: "Past Event", src: "audio/bgm_event_tianlong.mp3" }
];
