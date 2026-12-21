# Notes (Trip checklist)

Done (2026-12-17), tested locally, NOT uploaded:
- js/checklist-data.js (saved lists, starter list, progress bar) and js/checklist.js (screen).
- Hooked into: ui.js (Checklist tab), app.js (bar on Home and spot pages), log.js (backup/restore),
  settingsview.js (tips and reminder switches), main.js, es.js (Spanish), app.css (styles + print), sw.js (v12, new files).
- Tested: add/edit/remove/undo, move, groups, check/uncheck all + undo, star after 2 trips,
  several lists, copy, Always items on new lists, tips on/off, .ics alarm, copy as text, backup round trip,
  dark mode, English/Spanish (no missing words), 375 px phone and 1024 px computer, other tabs still open.
- Not checked: the printed page itself (print styles are in place).

- Air temperature (2026-12-17): data.js gets temperature_2m in F (hr.air); score.js range has air/airLoAt/airHiAt;
  "Air" tile on spot day and night pages, "Air" row in hour details, checklist "Warm layer" tip below 65 F (COLD_F).

- Improvements (2026-12-18), tested locally, NOT uploaded:
  forecast requests 3 at a time + retry on "too many" (data.js); feels-like temp; More tab (ui.js MORE list, more.js:
  More screen, #/rules all-fish FWC links, #/float float plan by text); text size (Settings, CSS zoom, not on map);
  marina bait reports (marinaBait, in marinas backup); head-in warning (app.js headInBanner); rain radar layer
  (RainViewer, max zoom 7, personal use, credit shown); "Save where I am" on the map; viewed map tiles kept 7 days,
  max 4000 (sw.js TILES); "new version" refresh button (main.js); old-data warning after 8 h (Home).
  Light mode is the default; night mode only when picked (store.js one-time fix for old "auto" default).
- Not changed: map file format (needs the GitHub job changed; can't test it here, no Node). Unchanged files already
  come back as "not modified" (304), so they only download when they change.
- Not testable locally (needs https): offline map tiles and the "new version" button.
- GitHub skips many scheduled runs (gaps of 5-6 h seen Dec 17-18), so data and alerts can be hours late.

- Simple mode (2026-12-18), tested, NOT uploaded: Settings switch (prefs.simple, body.simple); anything with class
  "adv" on spot pages is hidden (pressure, current, "Now" readings, confidence, reasons, 7-day moons, sources card).
- On-time data job: steps for an outside timer (cron-job.org calling workflow_dispatch) are in
  "Find My Tide\On-time data job - steps.md" (outside the repo). Alerts are de-duplicated by sent.json, so extra runs are safe.

- New Home look (2026-12-18), tested, NOT uploaded: teal header (homeHero) with sun / moon / air boxes, then one
  row per spot (safety symbol, fish, word + bite + best time, wind / waves / water / tide). sw.js v13.
  Map: "Water temp day" label moved above the day buttons (it scrolled off on iPhone).
- Same day, also NOT uploaded: Home sort menu (prefs.homeSort: best / worst / safe / az / mine) and "Edit list"
  (move up/down = My order saved in spots order; Hide = prefs.hiddenSpots, Add back). Background color or picture
  (Settings, prefs.bg, picture in localStorage bgImage, shrunk to 1400 px; off in night mode). Every screen gets the
  teal header (app.js pageHero, runs in show()); weather tiles have icons. Checklist bar only on Home.
  iPhone fit check (375 px): moon box fixed (icon + %), tables tighter under 420 px; nothing else stuck out.
- Notices: ui.js notice()/NOTICE_KINDS. Each has an X (closedNotices in localStorage, by id; a new or changed
  notice shows again). Kinds can be turned off in Settings > Notices (prefs.noticesOff); safety kinds ask first.
  Settings now in 5 open/close sections. Custom backgrounds: loose text gets a white box.
  Map: contour lines (depth, color edges, eddies) rounded with Chaikin (features.js smoothLine).
  Temp breaks are now vector lines (map.js breakLines): isotherms every tempBreakMinF, drawn only where the
  water changes by that much within tempBreakMiles (same rule as the spot list). The 5 km gap-fill blend is
  evened out first (evenField), which removed fake straight "breaks" at its 2-3 cell steps.
  Checklist: built-in names that were never changed follow the language (checklist-data.js relabel).
- Home is now map first (direction C, picked 2026-12-18): water temp map + break lines + a scored pin per
  spot on top (map.js homeMap, its own view), sticky; the list sheet (#hsheet) scrolls up over it. Rows: score
  circle, name, word + best time, wind and waves. Map credit moved top right (the sheet covers the bottom).
  Computer (900 px+, body.homeview): map fills the left, list is a 440 px panel on the right.
  Break lines thinner when zoomed out (brkWeight). Whole app restyled to match (css block "Map-first look" at
  the end of app.css): page headers are a big title on the page (no teal box), cards rounder with soft shadow,
  floating tab bar, score circles on the spot page GO row and Week rows (scoreTxt exported from app.js).
- Map tab is map first too (uses .hmapwrap.mpwrap + .hsheet, so show() gives it the computer side-by-side):
  floating type switch (.mseg), fish chips over the map, color key pill (#mleg); panel has day picker (.mday),
  layer tiles (.ltile, handler on #layerChips .ltile), spot tool tiles (.atile), source notes folded into
  details.minfo. Map opens on your spots (maxZoom 9). Spot/point panel sits in the right panel on computers.
- iPhone app: page reaches up behind the clock (index.html status-bar-style black-translucent; clock text is
  white). A soft dark shade (body::before, only in display-mode standalone) keeps the clock readable. sw.js v14.
- Bigger map area (user picked "bigger everywhere"): update.mjs BOX 10-38 N, 98-60 W (was 17.5-34 N, 98-71 W).
  Checked coverage: ACSPO/blend/currents/ETOPO worldwide, Kd490 0-60 N 142-52 W, weed AFAI 0-38 N 98-38 W.
  New depth() step rebuilds depth.json from ETOPO_2022_v1_15s (coastwatch.pfeg) when the box changes; weed waits
  for it; ocean() now also re-downloads when the box changes. Files ~2.4x bigger. Not run yet (no Node here):
  first job run after upload refreshes everything; days -1..-3 may fill in over the next runs.
- New look for the rest of the app (Home style rows, app.js exports hi() icons): spot page GO row with the bite
  bar inside (wordBlock/biteBlock) and weather as one list (wrow); Week one row per day; Map type switch in the
  teal header, icons on layer buttons, spot lists as rows; More, Log, Marinas rows with icon boxes.

Next:
- Upload when the user says so (GitHub Desktop: Commit, Fetch, Pull, Push). Marinas goes up at the same time.

- 2026-12-20: Temp break lines made thinner and softer (brkWeight 0.6-1.5, line opacity 0.8, lighter white edge) on Home and the Map tab. sw.js v15.
- 2026-12-21: theme-color now matches the light page color (#edf1f4) so Safari's top strip blends in. The fill-behind-the-clock only works from the Home Screen icon (iOS reads status-bar-style when the icon is added). sw.js v16.
- 2026-12-21: Fix: the clock shade used body::before, the same layer as the background picture, so in the Home Screen app the picture shrank to the top strip. The shade is now body::after. sw.js v17.
