# Wind History

For any past morning: was each launch site flyable, and where would a 60 or
90 minute balloon flight at 500 or 1,000 ft AGL have gone. It also keeps
forecasts saved while planning, so predicted can be compared with what happened.
Client-only: IndexedDB, no server storage, no new Netlify functions.

Open it from More → **History** (or `#/history`, `#/history/2026`,
`#/history/2026-11`, `#/history/2026-11-03`, `#/history/settings`).

## Sites and groups

- **Launch sites are Places** of type *Launch site*. A launch site joins Wind
  History by being put in a **group** (its place form: Group, own weather point,
  Balloon / Ultralight). Ungrouped launch sites aren't scored.
- **Groups** (a town) are managed on the Places page: name, weather point
  (average of its sites, or a set point), colour. Deleting a group ungroups its sites.
- Weather is fetched once per **weather point**: each group's point (if any of its
  sites use it) plus each site with `ownWeatherPoint`. Tracks start at each site.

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
for a 90 min flight after the latest launch offset) are kept, keyed "07", "08"…
Wind at exactly 500 / 1,000 ft above the point's model ground is interpolated
with the flight plan's own code (`parseSiteForecast` → `windAt`, u/v in height)
and stored as integer u/v knots. Row: `[sfcKt, sfcDir, gustKt, u500, v500,
u1000, v1000, tempC, precipMm, capeJkg, wxCode]`. About 300 bytes a day per point.

## Modes and windows

- **Balloon / Ultralight** switch (remembered; first visit follows the flight
  mode). Same data; the mode changes scoring and the Day view only.
- **Windows**: Morning (sunrise + 0, 120 min) always exists. Add / disable /
  delete others in ⚙ Limits & windows. Adding or widening fetches nothing: the
  month view offers *Backfill <window> hours for <month>?* (one request per point,
  merged into stored days; final days only gain hours). Deleting offers to remove
  hours no other window needs. Sunrise / sunset are computed on the device.
- All dates / hours are `America/Denver` (`HISTORY_TZ`), the zone the requests ask for.

## Verdicts and tracks

Computed on view from stored hours; nothing computed is stored.

- Launch = window start for the site and date + the mode's `launchOffsetMin`.
- Sampled every 15 min from launch to launch + 60 / 90, values interpolated
  between hours (precip / CAPE / weather code take the worse hour).
- Red: surface, gust or (Balloon) flight-altitude wind over its limit; any
  precipitation; weather code 95–99; CAPE over the limit. Yellow: any value ≥ 80%
  of its limit. Green otherwise. Grey: data missing.
- Year / Month: 60 min at the better altitude; a group is its best site; window
  picker (default Morning) or *Any window*.
- Tracks: `drift-logic.driftTrack` (one-minute steps, wind linear in time) at
  one altitude, 90 min, marked at 60; end points checked against rated areas
  (`zoneAt`). Same function on actuals and forecasts, so Compare is a diff:
  landing miss (60 min end points per altitude), mean speed / direction error
  aloft (Ultralight: surface and gust).

Defaults (placeholders, tune in settings): Balloon 8 / 10 / 15 kt, CAPE 500;
Ultralight 10 / 12 kt, CAPE 500.

## Files

| Layer | Files |
|---|---|
| Data | `src/data/logic/history/` — `time.ts` (zone dates, sunrise, windows), `wind.ts` (reduce), `open-meteo.ts` (requests + fallback), `sites.ts` (groups, points, defaults), `backfill.ts` (needs, merge, status), `verdict.ts`, `track.ts`, `compare.ts`, `day.ts`, `view.ts`, `route.ts`, `io.ts`; stores in `db.ts` (DB v8: `groups`, `limits`, `windows`, `actuals`, `forecasts`, `months`) |
| State | `src/state/history-store.ts`; groups in `src/state/places-store.ts` |
| UI | `src/ui/pages/history/*`, `src/ui/pages/places/GroupsPanel.tsx`, `src/ui/pages/map/history-layers.ts`, `src/ui/hooks/useHistoryRoute.ts`, `useHistoryContext.ts`; Save forecast in `pages/plan/PlanPage.tsx`; Export / Import in Settings → Wind History data |

Known limits: constant altitude, no climb or descent; no valley drainage, fog
or inversions in the model data.
