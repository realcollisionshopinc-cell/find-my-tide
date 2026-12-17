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

Next:
- Upload when the user says so (GitHub Desktop: Commit, Fetch, Pull, Push). Marinas goes up at the same time.
