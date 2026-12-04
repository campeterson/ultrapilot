# Wind History

For any past morning: was each launch site flyable, and where would a balloon
have drifted — drawn exactly as the Flight Plan draws a forecast (same
altitudes, cruise altitude, duration, compare-altitudes fan, site cards). It also keeps
forecasts saved while planning, so predicted can be compared with what happened.
Client-only: IndexedDB, no server storage, no new Netlify functions.

Open it from More → **History** (or `#/history`, `#/history/2026`,
`#/history/2026-11`, `#/history/2026-11-03`, `#/history/settings`).

## Sites

- **Launch sites are Places** of type *Launch site*. A site joins Wind History
  with **Fetch history** on (its place form; then Balloon / Ultralight modes).
- Each site is its own weather point: weather is fetched at the site, levels are
  placed on the site's elevation (else the model's terrain). No averaging.
- Requests batch up to 8 sites (`SITES_PER_REQUEST`, comma-separated coordinates).
- v1.11 grouped sites around shared weather points and stored only 500 / 1,000 ft;
  DB v9 drops those records and turns Fetch history on for any site that was grouped.
  v1 export files are refused.

## Two kinds of data, never mixed

| | Actuals (`actuals`) | Forecasts (`forecasts`) |
|---|---|---|
| Source | Historical Forecast API (`historical-forecast-api.open-meteo.com`) | Forecast API, from Flight Plan → *Save forecast to Wind History* |
| When | Month view *Backfill* / *Refresh* tap; dates before today only | Plan date today or later |
| Model | HRRR (`ncep_hrrr_conus`); days it can't fill → `gfs_seamless`, noted | The plan's model; incomplete → `gfs_seamless`, noted |
| Overwrite | provisional (fetched < 3 days after its date) can be refreshed; final never | never; a passed forecast stays a forecast |
| Colours Year / Month | yes | never — Day view only, dashed grey |

Data spike (2026-12-04, Logan UT): HRRR in the archive returns 10 / 80 m wind,
gusts, every pressure level 1000–700 hPa with geopotential height, temperature,
precipitation, CAPE and weather code — but **not 120 / 180 m**. Pressure levels
are null before ~2021 (2019 tested), so older dates fall back to GFS. The
HRRR forecast runs out after ~48 h.

**Reduce before saving:** only the local hours of enabled windows (plus enough
for a 120 min flight after the latest launch offset) are kept, keyed "07", "08"…
Each hour keeps the whole wind column as the flight plan parses it
(`parseSiteForecast` with the site: 10/80 m AGL + pressure levels by geopotential
height, all on an MSL axis) as `[ftMSL, kt, °from]` levels, plus surface wind,
gust, temperature, precipitation, CAPE and weather code (`HistoryHour`). The
record keeps `groundFt`, the ground the levels were placed on. About 1.2 KB per
site-day (10 sites × a year ≈ 4.5 MB). Checked: a stored morning drifts within
0.01 nm of the flight plan's own parse of the same response.

## Modes and windows

- **Balloon / Ultralight** switch (remembered; first visit follows the flight
  mode). Same data; the mode changes scoring and the Day view only.
- **Windows**: Morning (sunrise + 0, 120 min) always exists. Add / disable /
  delete others in ⚙ Limits & windows. Adding or widening fetches nothing: the
  month view offers *Backfill <window> hours for <month>?* (batched requests,
  merged into stored days; final days only gain hours). Deleting offers to remove
  hours no other window needs. Sunrise / sunset are computed on the device.
- All dates / hours are `America/Denver` (`HISTORY_TZ`), the zone the requests ask for.

## Verdicts and tracks

Computed on view from stored hours; nothing computed is stored.

- Launch = window start for the site and date + the mode's `launchOffsetMin`.
- **Altitudes are the Flight Plan's** (`flight-plan-store`: AGL / common MSL,
  the altitude list, cruise altitude, drift duration, compare). Changing them
  in either screen changes both. MSL *Auto* uses History's sites' elevations.
- Sampled every 15 min from launch to launch + duration, values interpolated
  between hours (precip / CAPE / weather code take the worse hour); wind aloft
  is `windAt` at the cruise altitude, as the plan reads it.
- Red: surface, gust or (Balloon) cruise-altitude wind over its limit; any
  precipitation; weather code 95–99; CAPE over the limit. Yellow: any value ≥ 80%
  of its limit. Green otherwise. Grey: data missing, or an MSL cruise altitude
  at or below the site.
- Year / Month: 60 min at the cruise altitude; *All sites* shows the best site,
  or pick one site; window picker (default Morning) or *Any window*.
- Day view (Balloon): `plan-logic.buildSitePlan` on each stored day at the
  launch time — every altitude's `driftTrack`, end zones — drawn with the plan's
  map layers (`plan-layers`), `SiteResultCard`, `DriftOptions`, `AltitudeControls`.
  Saved forecasts: dashed grey at the cruise altitude. Compare: landing miss
  (cruise-altitude end points), mean speed / direction error at the cruise
  altitude and at the surface (Ultralight: surface and gust).

Defaults (placeholders, tune in settings): Balloon 8 / 10 / 15 kt, CAPE 500;
Ultralight 10 / 12 kt, CAPE 500.

## Files

| Layer | Files |
|---|---|
| Data | `src/data/logic/history/` — `time.ts` (zone dates, sunrise, windows), `wind.ts` (reduce, back to plan soundings), `open-meteo.ts` (batched requests + fallback), `sites.ts` (sites, defaults), `backfill.ts` (needs, merge, status), `verdict.ts`, `compare.ts`, `day.ts`, `view.ts`, `route.ts`, `io.ts`; stores in `db.ts` (DB v9: `limits`, `windows`, `actuals`, `forecasts`, `months`, keyed by `siteId`) |
| State | `src/state/history-store.ts`; `fetchHistory` on places in `src/state/places-store.ts`; altitudes in `flight-plan-store.ts` |
| UI | `src/ui/pages/history/*`, `src/ui/pages/map/history-layers.ts` (forecast overlay), `src/ui/hooks/useHistoryRoute.ts`, `useHistoryContext.ts`; shared with Flight Plan: `pages/plan/AltitudeControls.tsx`, `DriftOptions.tsx`, `HourScrubber.tsx` (`DriftLegend`), `SiteResultCard.tsx`, `map/plan-layers.ts`; Save forecast in `pages/plan/PlanPage.tsx`; Export / Import in Settings → Wind History data |

Known limits: constant altitude, no climb or descent; no valley drainage, fog
or inversions in the model data.
