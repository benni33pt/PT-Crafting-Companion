/* =====================================================================
   PLAYTOGETHER COMPANION — INTERACTIVE MAP DATA
   Official overhead maps (common_*.bundle) + rounded landmark previews
   (worldmap_*.bundle). Coordinates are percentages (0..100) on each
   square map canvas; open map.html?pinhelper=1 to click-copy exact coords.
   ===================================================================== */

window.PT_MAP_ZONES = [
    {
        id: "orgel_village",
        name: "Music Box Village",
        badge: "Active Event",
        isEvent: true,
        mapImage: "Images/Map/Zones/Map_OrgelVillage.png",
        bgColor: "#8ea6b5",
        defaultZoom: 1.08,
        subtitle: "Seasonal event zone — gather Wind-Up Toys, excavate relics, and craft event furniture & Mouse Pets.",
        pins: [
            {
                id: "ov_xmas_tree",
                name: "Music Box Christmas Tree",
                category: "event",
                x: 46.2, y: 22.0,
                photo: "Images/Map/Places/texture_worldmap_event_orgelvillage_xmastree.png",
                desc: "Centerpiece holiday tree at the north end of Music Box Village.",
                progressType: "critters"
            },
            {
                id: "ov_stage",
                name: "Music Box Central Stage",
                category: "event",
                x: 46.5, y: 50.5,
                photo: "Images/Map/Places/texture_worldmap_event_orgelvillage_landmark.png",
                desc: "Main village plaza & event hub. Catch roaming Wind-Up Toys with your net around the stage and walkways.",
                progressType: "critters"
            },
            {
                id: "ov_excavation_1",
                name: "Excavation Site (West)",
                category: "gathering",
                x: 15.2, y: 40.2,
                photo: "Images/Map/Places/texture_worldmap_event_orgelvillage_excavation_1.png",
                desc: "Dig snow mounds with your shovel to uncover Rusty Gears, Old Wind-Up Keys, Red Balls of Yarn, and event relics.",
                progressType: "excavation"
            },
            {
                id: "ov_excavation_2",
                name: "Excavation Site (East)",
                category: "gathering",
                x: 84.2, y: 33.4,
                photo: "Images/Map/Places/texture_worldmap_event_orgelvillage_excavation_2.png",
                desc: "Eastern snowy ridge dig site for Music Box Village excavation relics & Old Music Box Chests.",
                progressType: "excavation"
            },
            {
                id: "ov_workshop",
                name: "Music Box & Mouse Workshop",
                category: "event",
                x: 31.2, y: 64.0,
                photo: "Images/Map/Places/texture_worldmap_npc_event_orgelvillage_ggong_eventdirection.png",
                desc: "Craft all 11 Music Box Village furniture pieces, Mouse Eggs, and Cheese Supplements here.",
                progressType: "workshop_all"
            }
        ]
    },
    {
        id: "kaia_plaza",
        name: "Kaia Plaza",
        badge: "Main",
        mapImage: "Images/Map/Zones/map_Square.png",
        bgColor: "#98dcd6",
        defaultZoom: 1.15,
        subtitle: "Heart of Kaia Island — Workshop, Shops, Beach, Dock, Lighthouse, and Great Blue Hole.",
        pins: [
            {
                id: "sq_workshop",
                name: "Kaia Workshop",
                category: "shops",
                x: 33.0, y: 35.5,
                photo: "Images/Map/Places/texture_worldmap_craftingshop.png",
                desc: "Permanent crafting workshop for furniture, tools, and seasonal workshop recipes.",
                progressType: "workshop_all"
            },
            {
                id: "sq_furniture",
                name: "Furniture Shop",
                category: "shops",
                x: 39.2, y: 34.5,
                photo: "Images/Map/Places/texture_worldmap_furniture_shop.png",
                desc: "Buy house furniture, cubes, and core crafting base items.",
                progressType: "furniture_shop"
            },
            {
                id: "sq_fashion",
                name: "Fashion Mall",
                category: "shops",
                x: 45.2, y: 35.5,
                photo: "Images/Map/Places/texture_worldmap_cos.png",
                desc: "Costumes, hairstyles, accessories, and seasonal outfits."
            },
            {
                id: "sq_game",
                name: "Game Center",
                category: "shops",
                x: 30.0, y: 47.0,
                photo: "Images/Map/Places/texture_worldmap_game.png",
                desc: "Enter Game Party minigames and arcade challenges."
            },
            {
                id: "sq_pizza",
                name: "Pizza Shop",
                category: "shops",
                x: 35.5, y: 52.0,
                photo: "Images/Map/Places/texture_worldmap_pizza.png",
                desc: "Part-time pizza delivery quests and food items."
            },
            {
                id: "sq_pet",
                name: "Pet Paradise",
                category: "shops",
                x: 43.5, y: 52.5,
                photo: "Images/Map/Places/texture_worldmap_pet.png",
                desc: "Adopt pet eggs, care for pets, and buy pet supplies."
            },
            {
                id: "sq_school",
                name: "School",
                category: "shops",
                x: 23.0, y: 48.0,
                photo: "Images/Map/Places/texture_worldmap_school.png",
                desc: "Attend classes, earn Stars, and explore the Haunted School at night."
            },
            {
                id: "sq_trees",
                name: "Plaza Woods (Gathering)",
                category: "gathering",
                x: 21.5, y: 63.0,
                photo: "Images/Map/Places/texture_worldmap_orgelvillage.png",
                desc: "Gather Tree Branches and catch plaza critters around the wooded hills.",
                progressType: "gathering"
            },
            {
                id: "sq_beach",
                name: "Plaza Beach",
                category: "fishing",
                x: 57.5, y: 42.5,
                photo: "Images/Map/Places/texture_worldmap_beach.png",
                desc: "Ocean shoreline fishing, seashell collecting, and seasonal beach events."
            },
            {
                id: "sq_dock",
                name: "Dock & Fishing Shop",
                category: "fishing",
                x: 56.0, y: 60.5,
                photo: "Images/Map/Places/texture_worldmap_fishshop.png",
                desc: "Buy & repair fishing rods, sell catches, or launch boats toward the Blue Hole and Resort Island."
            },
            {
                id: "sq_lighthouse",
                name: "Lighthouse Pier",
                category: "fishing",
                x: 63.2, y: 61.5,
                photo: "Images/Map/Places/texture_worldmap_lighthouse.png",
                desc: "Deep-sea fishing spot right off the end of the Plaza pier."
            },
            {
                id: "sq_bluehole",
                name: "Great Blue Hole",
                category: "fishing",
                x: 92.2, y: 57.5,
                photo: "Images/Map/Places/texture_worldmap_bluehole.png",
                desc: "Famous deep-ocean fishing hotspot for rare sharks, whales, and giant marine fish (boat required)."
            }
        ]
    },
    {
        id: "downtown",
        name: "Downtown",
        badge: "City",
        mapImage: "Images/Map/Zones/map_DownTown.png",
        bgColor: "#98dcd6",
        defaultZoom: 1.08,
        subtitle: "Kaia City district — Mega Mart, City Hall, Cinema, Art Museum, Hospital, Police & Fire Stations.",
        pins: [
            {
                id: "dt_mart",
                name: "Mega Mart",
                category: "shops",
                x: 40.5, y: 27.5,
                photo: "Images/Map/Places/texture_worldmap_mart_down.png",
                desc: "Buy cooking ingredients, groceries, and core crafting ingredients.",
                progressType: "megamart"
            },
            {
                id: "dt_cityhall",
                name: "City Hall",
                category: "shops",
                x: 48.5, y: 47.0,
                photo: "Images/Map/Places/texture_worldmap_cityhall.png",
                desc: "Central Downtown plaza & civic landmark."
            },
            {
                id: "dt_cinema",
                name: "Cinema",
                category: "shops",
                x: 34.5, y: 42.0,
                photo: "Images/Map/Places/texture_worldmap_cinema.png",
                desc: "Watch trailers and roleplay at the Downtown movie theater."
            },
            {
                id: "dt_museum",
                name: "Art Museum",
                category: "shops",
                x: 61.5, y: 47.0,
                photo: "Images/Map/Places/texture_worldmap_museum.png",
                desc: "Explore galleries and museum exhibitions."
            },
            {
                id: "dt_hotel",
                name: "Downtown Hotel",
                category: "shops",
                x: 61.0, y: 57.5,
                photo: "Images/Map/Places/texture_worldmap_hotel.png",
                desc: "Luxury hotel lobby, suites, and hotel event quests."
            },
            {
                id: "dt_hospital",
                name: "Hospital",
                category: "shops",
                x: 47.5, y: 66.5,
                photo: "Images/Map/Places/texture_worldmap_hospital_down.png",
                desc: "Downtown medical center & doctor/patient roleplay."
            },
            {
                id: "dt_police",
                name: "Police Station",
                category: "shops",
                x: 56.0, y: 66.5,
                photo: "Images/Map/Places/texture_worldmap_police_down.png",
                desc: "Downtown Police HQ & cop/robber roleplay."
            },
            {
                id: "dt_fire",
                name: "Fire Station",
                category: "shops",
                x: 61.5, y: 66.5,
                photo: "Images/Map/Places/texture_worldmap_firestation_down.png",
                desc: "Firefighter HQ and rescue truck bay."
            },
            {
                id: "dt_bank",
                name: "Bank",
                category: "shops",
                x: 34.5, y: 55.0,
                photo: "Images/Map/Places/texture_worldmap_bank.png",
                desc: "Downtown bank and ATM services."
            },
            {
                id: "dt_subway",
                name: "Downtown Subway",
                category: "shops",
                x: 30.5, y: 68.0,
                photo: "Images/Map/Places/texture_worldmap_subway_down.png",
                desc: "Fast travel between Kaia Plaza, Downtown, and My Farm."
            }
        ]
    },
    {
        id: "campground",
        name: "Campground",
        badge: "Mining & Nature",
        mapImage: "Images/Map/Zones/map_CampGround.png",
        bgColor: "#98dcd6",
        defaultZoom: 1.15,
        subtitle: "Best spot for Mining (Stone, Iron, Copper, Silver & Gold Ore), Waterfall fishing, and Infinity Tower.",
        pins: [
            {
                id: "cg_mine",
                name: "Mine & Ore Cliffs",
                category: "gathering",
                x: 62.5, y: 66.0,
                photo: "Images/Map/Places/texture_worldmap_cave.png",
                desc: "Mine Stone, Iron Ore, Copper Ore, Silver Ore, and Gold Ore with your pickaxe.",
                progressType: "mining"
            },
            {
                id: "cg_pond",
                name: "Campground Pond",
                category: "fishing",
                x: 51.0, y: 46.5,
                photo: "Images/Map/Places/texture_worldmap_fishingspot_camp.png",
                desc: "Freshwater pond for river/lake fish and insects."
            },
            {
                id: "cg_waterfall",
                name: "Waterfall Pool",
                category: "fishing",
                x: 57.5, y: 57.0,
                photo: "Images/Map/Places/texture_worldmap_waterfall.png",
                desc: "Scenic waterfall fishing spot & freshwater rare catches."
            },
            {
                id: "cg_campsite",
                name: "Campsite & Bonfire",
                category: "gathering",
                x: 51.0, y: 54.5,
                photo: "Images/Map/Places/texture_worldmap_campsite.png",
                desc: "Roast marshmallows, gather Tree Branches, and catch forest insects.",
                progressType: "gathering"
            },
            {
                id: "cg_tower",
                name: "Infinity Tower",
                category: "shops",
                x: 36.8, y: 37.8,
                photo: "Images/Map/Places/texture_worldmap_tower.png",
                desc: "Climb the Campground obby tower for height challenges and rewards."
            }
        ]
    },
    {
        id: "resort_island",
        name: "Resort Island",
        badge: "Island",
        mapImage: "Images/Map/Zones/Map_Resort_island.png",
        bgColor: "#98dcd6",
        defaultZoom: 1.08,
        subtitle: "Tropical getaway — Resort Pool, Boat Shop, Shipwreck Island, and rare tropical ocean fishing.",
        pins: [
            {
                id: "ri_resort",
                name: "Resort Pool & Lounge",
                category: "shops",
                x: 47.0, y: 69.5,
                photo: "Images/Map/Places/texture_worldmap_ResortIsland.png",
                desc: "Main island pool, cabanas, and tropical beach lounge."
            },
            {
                id: "ri_boatshop",
                name: "Resort Boat Shop",
                category: "shops",
                x: 53.5, y: 55.0,
                photo: "Images/Map/Places/texture_worldmap_boatshop_resortisland.png",
                desc: "Buy boats, jet skis, and water vehicles."
            },
            {
                id: "ri_fishshop",
                name: "Resort Fishing Shop",
                category: "fishing",
                x: 50.5, y: 33.5,
                photo: "Images/Map/Places/texture_worldmap_fishshop_resortisland.png",
                desc: "Sell rare tropical fish and restock fishing gear right on the dock."
            },
            {
                id: "ri_shipwreck",
                name: "Shipwreck Island",
                category: "fishing",
                x: 17.5, y: 62.5,
                photo: "Images/Map/Places/texture_worldmap_Shipwreck_Island.png",
                desc: "Western shipwreck cove — prime spot for rare deep-water & shipwreck fish."
            }
        ]
    },
    {
        id: "my_farm",
        name: "My Farm",
        badge: "Farming",
        mapImage: "Images/Map/Zones/map_MyFarm.png",
        bgColor: "#98dcd6",
        defaultZoom: 1.15,
        subtitle: "Grow crops, chase weather mutations, buy seeds, and sell harvests.",
        pins: [
            {
                id: "mf_seeds",
                name: "Seed Shop",
                category: "shops",
                x: 44.8, y: 46.5,
                photo: "Images/Map/Places/texture_worldmap_seed_shop.png",
                desc: "Restocks rotating crop & seasonal flower seeds."
            },
            {
                id: "mf_buyer",
                name: "Crop Buyer",
                category: "shops",
                x: 54.5, y: 46.5,
                photo: "Images/Map/Places/texture_worldmap_crop_buyer.png",
                desc: "Sell regular and mutated harvests for Farm currency."
            },
            {
                id: "mf_weather",
                name: "Weather Station",
                category: "gathering",
                x: 39.0, y: 46.5,
                photo: "Images/Map/Places/texture_worldmap_weather_station.png",
                desc: "Check upcoming farm weather events for rare crop mutations."
            },
            {
                id: "mf_subway",
                name: "My Farm Subway",
                category: "shops",
                x: 59.5, y: 47.8,
                photo: "Images/Map/Places/texture_worldmap_subway_MyFarm.png",
                desc: "Quick transit back to Kaia Plaza and Downtown."
            }
        ]
    }
];
