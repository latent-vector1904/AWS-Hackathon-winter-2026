# Vayu · Milestone log

## 2026-12-17 · Project selection and feasibility

**Stage** — Research complete for the initial forecast prototype. Application development has not started.

### Completed

- Reviewed the [Winter Hacks brief](https://www.wemakedevs.org/aws/winter#brief) and [rules](https://www.wemakedevs.org/aws/winter/rules). Created an [interactive event explainer](output/winter-hacks.html).
- Chose **Vayu**, a solo project based on Clear Air Window. The first use case is choosing a time and place for an outdoor activity in Delhi.
- Set a ₹0 target and chose online services for heavy computation. AWS Strands Agents is the planned AWS integration. No cloud deployment or agent integration has been completed.
- Tested Open-Meteo for two Delhi parks. Both returned 48 identical hourly PM2.5 values in the comparison. This established a limit on location comparisons (H-001). Used curl after Python certificate errors (H-003).
- Located the Lodhi Road station in OpenAQ and confirmed the API requires a key (H-002).

### Next milestone · First working planner

Accept an activity duration and available hours, compare complete time windows using forecast PM2.5, and show a tie when the parks share the same forecast. Verify with a repeatable test. Add station data once authenticated access works.

## 2026-12-17 · Running planner and private sharing

**Decision** — Use a lightweight Node service with SQLite and the open-source Cedar policy engine. This replaces the proposed Strands dependency for the first version. It avoids paid inference and needs no API credentials.

**Implemented**

- Live Open-Meteo forecasts for eight Delhi NCR locations. Three dates, four activity labels, adjustable duration and availability, interactive hourly chart and ranked complete windows in IST.
- Regional comparisons with ties and a coverage explanation (H-001). No station observations or AI summaries yet (H-002). Verified live Node HTTPS access (H-003).
- Saved snapshots tied to a browser cookie. Cedar controls owner actions and read-only links with revocation. Added a demo walkthrough in [README.md](README.md).
- Responsive layout, light and dark themes. Local service only. No cloud deployment or public submission.

**Verified** — All six deterministic tests passed. The Chrome smoke test used live forecasts and two isolated sessions. It exercised form errors, time options, eight comparison rows, bookmarking, link creation, guest reading, revocation, denial and deletion. Checked page widths from 320 to 1440 pixels.

**Next** — When an OpenAQ key becomes available, verify station timestamps and units, then add observation freshness and distance separately from the regional forecast. Record the Cedar allow and deny flow for the submission.

## 2026-12-17 · Station observations and interactive coverage map

**Implemented** — Added seven tracked Delhi NCR stations, straight-line distances, source links, measurement times in IST and freshness labels. The interactive Leaflet map opens on demand and compares the chosen park with a selectable station. Each comparison row shows nearby station coverage. Station readings do not change forecast rankings (H-001).

**Data** — The server can query OpenAQ v3 with an optional server-side key and independently read historical CPCB observations from the public OpenAQ AWS S3 archive (H-002, H-004). Cached observations are separate from forecasts. Chose two hours as the display cutoff for recent API observations. All archive results are historical.

**Verified** — Retrieved December 13 data from seven real archive files and checked the map in Chrome at desktop and phone widths. All 11 automated tests, the browser station checks and the live forecast smoke test passed. Fixtures covered API responses, missing readings, failed tiles and service loss. No live authenticated API response has been verified.

**Next** — Verify a real authenticated OpenAQ reading against the source when a key is available. The optional AI assistant and public deployment remain separate future work.

## 2026-12-17 · In-app guide

**Implemented** — Added How it works to the main navigation and a direct link at /#how-it-works. The guide explains Vayu, the four planning steps, PM2.5, shared forecasts (H-001) and historical station data (H-004). Its example loads a 30-minute walk at Lodhi Garden tomorrow between 6 AM and 10 AM.

**Verified** — The Chrome smoke test reloaded the guide link, opened an FAQ, applied the example and checked the resulting planner inputs. Tested widths from 320 to 1440 pixels. All 11 automated tests and both browser checks passed.

**Next** — Use the guide example in the demo and verify authenticated station readings when a key is available.

## 2026-12-17 · Ranked windows and estimated PM2.5 exposure

**Implemented** — Added three selectable time windows ranked by average forecast PM2.5, with fewer options when necessary. The chart follows the selection. A custom selector accepts 15-minute increments across the selected day. Recommendations can overlap because starts are evaluated every 30 minutes. Bookmarks and sharing preserve the selected time (H-005).

**Method** — Integrated hourly PM2.5 between exact endpoints to estimate ambient exposure in µg·h/m³. The guide explains why this cannot measure inhaled dose.

**Verified** — All 14 automated tests and both browser checks passed. Checked partial hours, midnight, missing data, ties, limited availability, invalid intervals, custom bookmarks and read-only sharing. Inspected desktop and mobile layouts.

**Next** — Validate recent station observations with a real OpenAQ credential when available (H-002).

## 2026-12-18 · Forecast recovery at midnight

**Implemented** — Fixed H-006 by requesting explicit dates in IST, mapping hourly measurements to their timestamps and keeping incomplete data out of rankings. Restarted the local service and clarified connection errors.

**Verified** — All 17 tests and both browser scripts passed. A separate live Chrome check returned three recommendations for each of the 24 location and date combinations with default settings.

**Next** — Verify authenticated station data when the OpenAQ key becomes available (H-002).

## 2026-12-18 · Custom window slider

**Implemented** — Added a slider that shifts both endpoints together in 15-minute increments, preserves duration and updates the chart and exposure while moving. The existing time fields adjust the duration. Added instructions to How it works.

**Verified** — Tested mouse dragging, keyboard steps, midnight limits, invalid intervals and exposure consistency (H-007). Checked a mobile touch interaction and desktop layout in Chrome. All 17 tests and both browser checks passed.

**Next** — Verify current OpenAQ observations once credentials are available (H-002).

# Day 2 · December 18, 2026

The midnight forecast fix and custom slider above were the first two Day 2 changes (H-006, H-007). The following entries track the review fixes.

## 01 · Station evidence and comparison

**Implemented** — Compare now shows each monitor’s value, age, timestamp and distance. Vayu prefers a recent local station over a stale one, checks other nearby readings for disagreement and explains why a park comparison may be inconclusive. The archive lookup checks one additional day (H-001, H-002, H-004).

**Verified** — 18 tests and the station browser check passed. The December 18 archive check found December 14 as the latest Lodhi Road file. The authenticated OpenAQ response still requires a key.

**Next** — Offer distinct times and explain activity assumptions.

## 02 · Separate choices, activity assumptions and weather

**Implemented** — The default picker takes the lowest ranked option then skips conflicting intervals. The overlap switch restores the original list. Added an adjustable breathing-rate scenario based on EPA Table 6-2, separate from ambient exposure. Added an optional preference for windows with less than 40% rain probability in every covered hour (H-008, H-009).

**Verified** — 21 tests and the live forecast browser workflow passed. Open-Meteo returned temperature and precipitation probabilities for all eight locations.

**Next** — Add the bilingual planner and forecast map.

## 03 · English and Hindi planning

**Implemented** — A request can preview and apply a schedule. Common phrases use local rules and a Strands tool. The optional Groq agent requires server configuration and a separate opt-in for each request (H-010).

**Verified** — All 23 tests passed, including the key-free planner and a simulated two-turn cloud exchange. No live model call was made. The wider interface is still in English.

**Next** — Explore regional forecasts by hour from Compare and verify the new controls on mobile.

## 04 · Hourly comparison map and mobile checks

**Implemented** — Compare includes a date-aware hourly slider, park markers and a list of regional concentrations. Selecting a park opens the planner. Archive mode now explains that the current station service is disconnected (H-001, H-002, H-011).

**Verified** — Chrome passed the live forecast and sharing workflow. Fixture checks covered blocked tiles, keyboard hour changes, ties, rain preference, effort, overlapping starts, Hindi preview and apply, and missing weather and station feeds.

**Next** — Review UI, documentation and final test coverage.

## 05 · Forecast integrity and map readability

**Implemented** — Matched weather by timestamp and validated observations before comparing them (H-012, H-001). Added a daily concentration scale to the map, a selection ring and bilingual examples in the guide.

**Verified** — Inspected the live planner and comparison layouts at 1250 px and the comparison at 350 px. All 24 automated tests passed after the timestamp fix.

**Next** — Repeat both browser checks with the final layout and reconcile the setup notes.

## 06 · Day 2 closeout · December 18, 2026

**Implemented** — Added an effort comparison across seven adult age groups in the calculation dialog (H-009). Updated README setup, demo, station limits, weather method, privacy and verification instructions.

**Verified** — All 25 tests passed. Both Chrome workflows passed, including the mobile calculation table, cached and missing weather cases covered across the automated suite, and the live forecast, save, share and revoke workflow. The local server on port 3000 returned forecasts and weather for eight parks. All seven station readings came from the archive. English cricket and Hindi walk requests each returned three distinct options in local mode. The dependency audit reported zero known vulnerabilities and the whitespace check passed.

**Decision** — Keep local rules as the default. Use separate suggestions unless the user enables overlaps. Keep the below-40% rain preference optional. Treat air concentration, modelled inhalation and observed station readings as separate quantities.

**Next** — Verify a current OpenAQ observation with its timestamp and units (H-002, H-004) and test an opted-in live Groq request (H-010) when credentials are available. The hosted model has only been exercised through a simulated provider.

## 2026-12-20 · Local service recovery

**Restored and verified** — Restarted the local Vayu server after the T3 restart (H-013). The homepage returned HTTP 200. The December 20 forecast included all eight parks, and a 30-minute walk at Lodhi Garden returned three windows for December 21. No application code changed during recovery.

**Next** — Continue the live provider checks under H-002 and H-010 when credentials are available.
