# Find My Tide

A personal fishing conditions app for 7 South Florida spots, plus any spots you add.
It works as a website and as an iPhone Home Screen app. Everything it uses is free.

**English and Spanish.** On a first visit the app asks for a language, then whether night mode
should turn on by itself at sunset, then shows simple steps to install it on a phone or computer
(each question is asked once). The **EN | ES** switch in the top corner changes the language anytime.
Settings also has **Appearance**: Light, Dark, or Match my device. Night mode (red on black) wins
over dark mode when it is on. The official NWS forecast text and phone alerts stay in English.

## Setup (about 15 minutes, all on github.com)

1. **Make the repository.** On github.com, click **+** (top right), then **New repository**.
   Name it `find-my-tide`, choose **Public**, leave everything else unticked, and click **Create repository**.
2. **Upload the files.** On the new empty repository page, click **uploading an existing file**.
   Open the `find-my-tide` folder in File Explorer, select everything inside it
   (including the `.github` folder), and drag it onto the page. Click **Commit changes**.
3. **Turn on the website.** Go to **Settings**, then **Pages**. Under *Build and deployment*, set
   **Source** to **GitHub Actions**.
4. **Run the update job once.** Go to the **Actions** tab and click **Update data and publish**.
   Click **Run workflow**, then the green **Run workflow** button. Wait 2 to 3 minutes for the green check.
   (A red X on the very first run from step 2 is normal. That run started before Pages was turned on.)
5. **Open it on your iPhone.** In Safari, go to `https://YOUR-GITHUB-NAME.github.io/find-my-tide/`.
   Tap **Share**, then **Add to Home Screen**. Always open the app from that icon.
6. **Turn on phone alerts (optional).** This needs iOS 16.4 or newer.
   1. In the Home Screen app, tap the gear on Home, then **Turn on alerts on this phone**, then **Allow**.
   2. Tap **Copy code**.
   3. On github.com, go to the repository's **Settings**, then **Secrets and variables**, then **Actions**,
      then **New repository secret**.
   4. Name it `ALERT_CONFIG`, paste the code, and click **Add secret**.
   5. Check it works: on the **Actions** tab, click **Run workflow** and tick **Send a test alert to my phone**.

   The code also holds the spots you add, so the job can check them too. It is a secret,
   so it never appears in the public repository or the logs.
   **After you add or remove spots, copy the code again and update the secret.**

## What runs where

- **Your phone** gets forecasts directly from Open-Meteo, NOAA tides and currents, and the
  National Weather Service. The last good copy is saved, so the app still opens with no signal.
- **The GitHub job** runs every 30 minutes. It copies the sources a phone can't read directly into `data/`:
  - buoy readings
  - satellite water temperature and water color
  - marine zone forecasts
  - hurricane center storms
  - how far off each wind forecast has been (every 6 hours)

  It also sends your alerts and publishes the site.
  If GitHub ever emails you that the schedule was paused, open **Actions** and click **Enable workflow**.

## Where each number comes from (freshest first)

The app always uses the freshest source it has and switches on its own. Every value is labeled
measured, forecast or estimate, and shows its age.

| Value | 1st choice | If that's missing or too old |
| --- | --- | --- |
| Wind, pressure, water temp right now | Nearest fresh reading: a live NOAA station or a buoy (wind under 2 hr old, pressure under 3 hr, water temp under 6 hr) | Forecast for this hour |
| Waves right now | Buoy under 3 hr old | Forecast for this hour |
| Wind forecast | 4 models compared (HRRR, NBM, GFS, ECMWF) | One model, if the full comparison is busy. Then the last saved copy, if offline |
| Water temp map | NOAA ACSPO satellite at 2 km where the sky was clear | NOAA's gap-free 5 km blend under clouds. If the image is over 3 days old, the ocean model (forecast) |
| Water clarity map | Newest clear view from NOAA-20 or NOAA-21 (Kd490) in the last 4 days | Blank: land, or clouds all 4 days |
| Marine forecast text | Job's copy under 12 hr old | Latest NWS product read live |
| Tides and currents | NOAA station within 8 mi | Ocean model at the spot (estimate) |
| Depth lines and ledges | NOAA ETOPO 2022 sea floor model, ~1 mi detail (fixed file, `data/depth.json`) | None: use your chart and sounder for exact depths |
| Color edges | Same NOAA-20/21 clarity picture: clear blue water (Kd490 under 0.1) right next to water at least 1.6x greener | Blank under clouds |
| Weed (sargassum) | USF / NOAA AOML floating algae index, 7-day satellite view | Only marked in water over 65 ft deep and 3+ mi from land or banks, where the signal is reliable |
| Currents and eddies | NOAA blended satellite sea height, 25 km detail, daily | Shown only over water 300 ft or deeper; near shore, the tide current on each spot's page |
| Break movement | Newest water temp picture vs. the 2 days before it | Missing day = no trail |

Both maps, depth, weed, currents and the station list cover the rectangle 10–38° N, 98–60° W: Mexico east to Bermuda, the Venezuela coast north to Virginia. Depth (`data/depth.json`) is rebuilt by the job only when this area changes.

**Fish water.** On the water temp map, tap a fish (mahi, sailfish, wahoo, blackfin, yellowfin, kingfish, cobia, tarpon). Its best temps turn soft mint, water that is too cold or too warm is greyed out, and each spot shows its temp and the nearest best water. The ranges and depths are typical ones from fishing guides (an estimate); edit them in `fishTemps` in `js/settings.js`. Snapper and grouper are left out because they go by the bottom temp, not the surface. White dots with a navy ring mark up to 15 likely spots per fish (an estimate). A dot needs all of these: best temp, a temp break within 3 mi, the fish's depth range, and clear enough water (for offshore fish). Dots rank higher with a ledge, a color edge, weed nearby (for weed fish like mahi) or, once you have 5+ catches of that fish, the temps you caught them in. Dots are at least 30 mi apart. Tap a dot to see each reason. Tune them in `likely` in `js/settings.js`.

**One map, three looks.** The Map tab has a switch at the top: Standard, Water temp and Water clarity. The fish, the layers (temp breaks, break movement, depth, color edges, weed, currents) and the water temp day work the same on all three, and stay picked when you switch. Switching also keeps the same place and zoom. Tapping the map shows the water temp, clarity, depth and current at that point on every look. Adding points is on the Standard look.

**Migration.** Pick a fish to see its migration card and its route on the map:
- *Now, from live water temps (estimate):* along each route (Atlantic coast, Gulf Stream, Gulf coast), the app reads the newest NOAA water temp picture and finds how far from the Keys the fish's water reaches before about 30 mi in a row is too cold. It compares that with the picture from 3 days before and says whether the fish's water is spreading north or pulling back, and by about how many miles. It updates every time NOAA sends a new picture. The route on the map is colored by today's water (dark purple = best, light purple = ok, grey dashed = too cold or warm), with arrows the way it is moving and a white dot at the edge.
- *Typical year (estimate):* a 12-month calendar for South Florida & Keys, the Carolinas and the northern Gulf, from NOAA Fisheries and Florida FWC species profiles. Edit it in `js/migration.js`.
It follows the fish's water, not tagged fish.

**Map layers.** Under the water temp map: Temp breaks (on by default), Break movement (where breaks were 1 and 2 days ago, in faded lines), Depth (100, 300 and 600 ft lines), Color edges, Weed and Currents (arrows plus warm and cold eddy outlines). The day chips show the 2 earlier pictures. Every layer's legend says its source, its age and whether it is measured or an estimate.

**Your patterns.** After 10 catches, the Log tab shows the water temp, tide, moon, wind and time of day you catch the most fish in (the middle 80%, so one odd day doesn't skew it). It also shows this for each fish you have 5+ catches of.

**Adding your own spots.** On the Map tab, type points ("name, lat, lon") or upload a GPX / KML / CSV file. Each point (up to 10 at a time) becomes a spot under the name you gave it, with the same conditions page as the built-in spots. The app names the area ("17 mi SSE of Galveston Bay Entrance") and guesses the kind of spot from its distance to the coast: under 2 mi = inlet, under 15 mi = reef, otherwise offshore. You can change it by tapping the spot on the map. Each spot page has a "Where this data comes from" card: the marine zone, the nearest station for each value with its distance and age, and whether each value is measured or forecast.

## Changing how ratings work

All scoring settings live in one file: `js/settings.js`. It sets:

- the safety limits: CAUTION from 15 mph or 3 ft, DON'T GO at 20 mph or 4 ft
- the points for each condition
- the weights for offshore, reef and inlet spots

To change it, edit the file on github.com (click it, then the pencil icon) and commit.
The site updates in about 2 minutes.

The catch log can also suggest small changes once you have logged 10 or more trips.
You apply or undo those suggestions on your phone.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `css/`, `js/` | The app (no build step) |
| `js/settings.js` | All scoring settings |
| `js/spots.js` | The 7 starting spots and the FWC rules links |
| `js/i18n.js`, `js/es.js` | The language switch and all Spanish text |
| `js/onboard.js` | First-visit pop-ups (language, night mode, install) and the EN \| ES switch |
| `data/` | Files written by the GitHub job |
| `scripts/update.mjs` | The GitHub job |
| `.github/workflows/update.yml` | When the job runs |
| `sw.js` | Offline support and phone alerts |
