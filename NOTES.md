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

Next:
- Upload when the user says so (GitHub Desktop: Commit, Fetch, Pull, Push). Marinas goes up at the same time.
