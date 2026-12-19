// Your starting spots. Positions checked against NOAA station records on Dec 8, 2026.
// type: offshore | reef | inlet  (sets how much tide, current, moon and temp breaks count)
export const DEFAULT_SPOTS = [
  { id: 'pulley-ridge', name: 'Pulley Ridge Buoy', area: 'Gulf, NDBC 42097', lat: 25.704, lon: -83.654, type: 'offshore', station: '42097' },
  { id: 'east-gulf', name: 'East Gulf Buoy', area: 'Gulf, NDBC 42003', lat: 25.925, lon: -85.616, type: 'offshore', station: '42003' },
  { id: 'wfl-central', name: 'West Florida Central Buoy', area: 'Gulf, NDBC 42022', lat: 27.505, lon: -83.741, type: 'offshore', station: '42022' },
  { id: 'molasses-reef', name: 'Molasses Reef', area: 'Key Largo, MLRF1', lat: 25.012, lon: -80.376, type: 'reef', station: 'MLRF1' },
  { id: 'marathon-hump', name: 'Marathon Hump (West Hump)', area: 'Marathon', lat: 24.4255, lon: -80.7555, type: 'offshore' },
  { id: 'fowey-rocks', name: 'Fowey Rocks Light', area: 'Miami, FWYF1', lat: 25.591, lon: -80.097, type: 'reef', station: 'FWYF1' },
  { id: 'government-cut', name: 'Government Cut', area: 'Miami Harbor Entrance', lat: 25.7633, lon: -80.130, type: 'inlet', tideStation: '8723178' },
];

// Official FWC pages. The app never states seasons or limits itself.
export const FWC = {
  all: ['All saltwater rules', 'https://myfwc.com/fishing/saltwater/recreational/'],
  federal: ['Federal waters rules', 'https://myfwc.com/fishing/saltwater/recreational/federal-waters/'],
  snappers: ['Snappers', 'https://myfwc.com/fishing/saltwater/recreational/snappers/'],
  groupers: ['Groupers', 'https://myfwc.com/fishing/saltwater/recreational/groupers/'],
  mahi: ['Dolphin (mahi)', 'https://myfwc.com/fishing/saltwater/recreational/dolphinfish/'],
  billfishTuna: ['Sailfish, billfish and tuna', 'https://myfwc.com/fishing/saltwater/recreational/billfish-tuna/'],
  wahoo: ['Wahoo', 'https://myfwc.com/fishing/saltwater/recreational/wahoo/'],
  king: ['King mackerel', 'https://myfwc.com/fishing/saltwater/recreational/king-mackerel/'],
  snook: ['Snook', 'https://myfwc.com/fishing/saltwater/recreational/snook/'],
  tarpon: ['Tarpon', 'https://myfwc.com/fishing/saltwater/recreational/tarpon/'],
  permit: ['Permit', 'https://myfwc.com/fishing/saltwater/recreational/permit/'],
  // added Dec 18, 2026 (each link checked that day)
  redDrum: ['Redfish (red drum)', 'https://myfwc.com/fishing/saltwater/recreational/red-drum/'],
  trout: ['Spotted seatrout', 'https://myfwc.com/fishing/saltwater/recreational/spotted-seatrout/'],
  cobia: ['Cobia', 'https://myfwc.com/fishing/saltwater/recreational/cobia/'],
  trigger: ['Gray triggerfish', 'https://myfwc.com/fishing/saltwater/recreational/triggerfish/'],
  hogfish: ['Hogfish', 'https://myfwc.com/fishing/saltwater/recreational/hogfish/'],
  bonefish: ['Bonefish', 'https://myfwc.com/fishing/saltwater/recreational/bonefish/'],
  sharks: ['Sharks', 'https://myfwc.com/fishing/saltwater/recreational/sharks/'],
  lobster: ['Spiny lobster', 'https://myfwc.com/fishing/saltwater/recreational/lobster/'],
  stoneCrab: ['Stone crab', 'https://myfwc.com/fishing/saltwater/recreational/stone-crab/'],
};
export const FWC_BY_TYPE = {
  offshore: ['mahi', 'billfishTuna', 'wahoo', 'king', 'snappers', 'groupers', 'cobia', 'trigger', 'sharks', 'federal', 'all'],
  reef: ['snappers', 'groupers', 'hogfish', 'trigger', 'lobster', 'king', 'cobia', 'mahi', 'billfishTuna', 'wahoo', 'permit', 'federal', 'all'],
  inlet: ['snook', 'tarpon', 'redDrum', 'trout', 'permit', 'bonefish', 'snappers', 'king', 'stoneCrab', 'all'],
};
