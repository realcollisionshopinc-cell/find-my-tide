# Marinas section: plan

New tab "Marinas" in the bottom bar. Other sections are unchanged.

## Files
- `js/marinas.js`: screens (list + map, place card, add/edit form), saving, export/import.
- `data/marinas.json`: the starting list. One object per place (fields below).
- `js/es.js`: Spanish for the new words. `css/app.css`: a few new classes. `sw.js`: add the new files.

## Place fields (data/marinas.json)
id, name, area (naples | marco | miami | keylargo), type (marina | launch | both),
address, latitude, longitude, phone, website,
baitSold [list], baitHours {mon..sun}, hours {mon..sun},
each day = ["07:00","17:00"] or "closed"; null means "not confirmed".
dayNotes [{date:"YYYY-MM-DD", text}] (holidays, storms), notes,
ramp {fee, lanes, parking} or null, fuel, ice, baitShop, restrooms, fishCleaning (true/false/null),
lastChecked "YYYY-MM-DD", baitChecked "YYYY-MM-DD",
check {phone, address, hours, bait, fees} = "confirmed" | "single" | "disagree" | null,
source [{url, label, date, facts:[...]}].

## Saved on the phone (localStorage)
marinaEdits {id: changed fields}, marinaMine [own places], marinaHidden [ids],
marinaDeleted [ids], marinaFav [ids], marinaNotes {id: text}.
Reset = clear edits, hidden and deleted (own places, favorites and my notes stay).
Export/import = one JSON file with all of the above.

## Steps (stop and show after each)
1. Screens with 3 SAMPLE places (clearly fake: 555 phone numbers, "Sample" names).
2. Research, one area at a time; save marinas.json after each area; check script.
3. Filters (area, open now, live bait + picker, ramp, fuel, search), Open/Closed badge, pin colors, Near me.
4. Tests (badge cases, Eastern time, links, pins, phone/computer, light/dark, EN/ES) + summary table.

# Trip checklist: plan

New "Checklist" tab + a button on Home. Opens the last-used list right away.

## Files
- `js/checklist-data.js`: saved data (localStorage `checklists`), starter list, progress. No screen code, so app.js can import it.
- `js/checklist.js`: the screen (#/checklist), editing, undo, tips, share/print, calendar alarm.
- Small edits: `ui.js` (tab), `app.js` (Home button, progress bar on a spot), `log.js` (progress bar on new catch, backup), `settingsview.js` (tips + reminder switches), `es.js`, `app.css` (+ print), `sw.js` (cache new files, new version), `main.js` (import).

## Saved data
{ v:1, current, tips:true, remind:true, groups:[{id,name}],
  lists:[{id,name,items:[{id,name,group,note,done,always,missed}]}] }
- "Always" items are copied into every new list. missed counts trips an item was left unchecked; 2+ shows a star.

## Weather tips (from the forecast the app already has, next 24 h at the last spot)
rain >= 50% or storms >= 30% -> rain jacket; few clouds in daytime -> sunscreen, hat;
wind or waves at the CAUTION level -> life jackets, check the marine forecast. air below 65 F -> warm layer (air temperature added to the forecast in data.js, 2026-12-17).

## Reminder
The app's push alerts come from the GitHub job and can't fire at a time you pick, so: "Add to phone calendar" (.ics with an alarm).
