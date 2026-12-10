// ============================================================
//  SCORING SETTINGS — the one file to adjust.
//  Change a number, save, and the app (and the alert job) use it.
//  Points are fish (1 to 5). Speeds in mph, heights in feet.
// ============================================================
export const SETTINGS = {
  // Your boat. DON'T GO at or above these, CAUTION at or above the first set.
  safety: {
    caution: { wind: 15, gust: 20, wave: 3, stormChance: 30 },
    noGo:    { wind: 20, gust: 25, wave: 4, stormChance: 60 },
    dayHours: [5, 19],          // the day's word covers 5 AM to 7 PM
    // NWS alert names that force DON'T GO or CAUTION (matched in the alert title)
    noGoAlerts: ['Small Craft Advisory', 'Gale', 'Storm Warning', 'Hurricane', 'Tropical Storm', 'Special Marine Warning', 'Severe Thunderstorm', 'Tornado', 'Waterspout', 'Hazardous Seas', 'Storm Surge'],
    cautionAlerts: ['Marine Weather Statement', 'Rip Current', 'Dense Fog', 'Small Craft Should Exercise Caution', 'Tropical Storm Watch', 'Hurricane Watch'],
  },

  // Each hour starts here...
  // (Tested Dec 8, 2026: starting at 3 put half of all hours at 5 fish, so it starts at 2.
  //  A moving tide with good current is then about 4, and 5 needs most things lined up.)
  base: 2,
  // ...then these points are added or taken away.
  points: {
    tideMoving: 1,        // middle of a rise or fall
    slackTide: -1,        // within slackHours of high or low
    currentGood: 0.5,     // current between currentGood mph range
    currentPoor: -0.5,    // current too weak or too strong
    dawnDusk: 1,          // within dawnDuskHours of sunrise or sunset
    moonOverUnder: 0.5,   // moon overhead or underfoot
    moonNewFull: 0.5,     // within moonDays of new or full moon
    pressureFallingSlow: 0.5,
    pressureRisingFast: -0.5,
    windGood: 0.5,        // wind in the good range
    windRising: -0.5,     // wind up windRiseMph or more over 3 hours
    chopBuilding: -0.5,   // wind waves up chopRiseFt or more over 3 hours
    tempBreak: 0.5,       // temp break near the spot (offshore spots)
    highSun: -0.5,        // midday, clear sky (day only)
    storm: -1.5,          // thunderstorm chance at or above stormChance
    caution: -1,          // a CAUTION hour
    noGoMax: 1,           // a DON'T GO hour can't score above this
  },
  limits: {
    slackHours: 1,
    currentGood: [0.5, 2],     // mph
    currentWeakBelow: 0.3,
    currentStrongAbove: 3,
    dawnDuskHours: 1,
    moonHours: 1,
    moonDays: 2,
    pressureFallSlow: [1, 3],  // millibars dropped over 3 hours
    pressureRiseFast: 2,       // millibars risen over 3 hours
    windGood: [5, 12],
    windRiseMph: 5,
    chopRiseFt: 0.5,
    tempBreakMiles: 5,
    tempBreakMinF: 1.5,
    highSun: [11, 14],         // 11 AM to 2 PM
    clearSkyBelow: 30,         // cloud cover %
    stormChance: 40,
  },

  // Surface water temps (°F) each fish is usually found in: ok = found, best = most often.
  // Typical ranges from fishing guides and charter reports, not a measurement: fish also follow
  // bait, current and structure. Bottom fish (snapper, grouper) live by the bottom temp, so they are not listed.
  fishTemps: {
    // clearMax: the murkiest water (Kd490) the fish is usually in; null = any water.
    // depth: the sea floor depth (ft) it is usually caught over. weed: how much a weedline nearby counts (0 = not at all).
    // Typical values from fishing guides and charter reports (an estimate), tune them here.
    mahi:     { name: 'Mahi',           ok: [72, 84], best: [75, 80], clearMax: 0.1,  depth: [120, 20000], weed: 1 },
    sailfish: { name: 'Sailfish',       ok: [72, 84], best: [76, 82], clearMax: 0.1,  depth: [80, 600],    weed: 0.25 },
    wahoo:    { name: 'Wahoo',          ok: [70, 82], best: [73, 78], clearMax: 0.1,  depth: [120, 1200],  weed: 0.5 },
    blackfin: { name: 'Blackfin tuna',  ok: [70, 82], best: [72, 78], clearMax: 0.1,  depth: [150, 2000],  weed: 0.5 },
    yellowfin:{ name: 'Yellowfin tuna', ok: [72, 84], best: [75, 82], clearMax: 0.1,  depth: [600, 20000], weed: 0.5 },
    king:     { name: 'Kingfish',       ok: [68, 80], best: [70, 76], clearMax: 0.2,  depth: [40, 250],    weed: 0 },
    cobia:    { name: 'Cobia',          ok: [66, 80], best: [68, 76], clearMax: 0.2,  depth: [20, 200],    weed: 0.25 },
    tarpon:   { name: 'Tarpon',         ok: [72, 88], best: [76, 84], clearMax: null, depth: [5, 80],      weed: 0 },
  },
  fishSearchMiles: 60, // how far from a spot to look for the nearest "best" water
  // Likely-spot dots. Must have: best temp, a temp break within breakMiles, the fish's depth, clear enough water.
  // Extra points (so these rise to the top): a ledge, a color edge or a weedline within nearMiles, and your own catch temps.
  likely: { breakMiles: 3, nearMiles: 3, spacingMiles: 30, maxStars: 15, ledgeFt: 100,
            bonus: { ledge: 0.6, colorEdge: 0.5, weed: 0.6, myTemps: 0.6 } },
  depthLines: [100, 300, 600],    // ft, drawn on the map when "Depth" is on
  colorEdge: { kd: 0.1, minRatio: 1.6 }, // blue meets green: Kd490 crosses 0.1 and changes 1.6x or more within ~4 mi
  eddyCm: 15,                      // sea height above (warm eddy) or below (cold eddy) the average, cm
  myPatterns: { minCatches: 10, minPerFish: 5 },

  // How much each factor counts, by kind of spot (1 = normal).
  spotTypes: {
    offshore: { tide: 0.75, current: 1.5, moon: 0.75, tempBreak: 1.5, light: 1 },
    reef:     { tide: 1.25, current: 1,   moon: 1.25, tempBreak: 0.5, light: 1 },
    inlet:    { tide: 1.25, current: 1.25, moon: 1,   tempBreak: 0,   light: 1 },
  },
  modeledTideWeight: 0.5,   // offshore tides are estimates, so they count half

  // DAY / NIGHT score = average of the best this-many hours
  bestHours: 3,
  bite: { great: 4.5, good: 3.5, fair: 2.5 },  // bite bar colors
  windows: { bestMin: 4, slowMax: 2.5, minHours: 2 },

  // Confidence: how close the forecasts agree (or match a nearby buoy)
  confidence: { highWind: 4, highWave: 1, medWind: 8, medWave: 2 },

  // Data rules
  data: {
    nearMiles: 8,              // "within 8 miles"
    measuredMaxMiles: 30,      // farthest a reading can be and still show as "now" (with its distance)
    hrrrHours: 18,             // HRRR is used for the first 18 hours only
    // Older than this, a reading is not used and the forecast for this hour is shown instead.
    maxAgeHours: { wind: 2, wave: 3, temp: 6, pressure: 3, water: 1, sstImage: 72, colorImage: 120, zoneText: 12 },
    refreshMinutes: 30,
  },

  // Catch log
  log: { minTripsForSuggestions: 10 },
};
