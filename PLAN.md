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
