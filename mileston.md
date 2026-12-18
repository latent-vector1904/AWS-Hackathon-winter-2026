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
