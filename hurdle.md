# Vayu · Development hurdles

Use a stable ID for each issue. Add dated updates under the same ID as work progresses.

## H-001 · Nearby parks returned identical forecasts

**2026-12-17 · Open**

- **Observed** — A [48-hour Open-Meteo query](https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.5931,28.5904&longitude=77.2197,77.1937&hourly=pm2_5&timezone=Asia%2FKolkata&forecast_days=2) returned identical hourly PM2.5 forecasts for Lodhi Garden and Nehru Park in Delhi. Rerunning this rolling query will fetch different dates.
- **Impact** — These forecasts alone cannot justify recommending one park over the other. The [CAMS global forecast](https://open-meteo.com/en/docs/air-quality-api) uses a grid of roughly 45 km.
- **Decision** — Compare time windows using the regional forecast. Show station readings separately with their age and distance. When the evidence cannot distinguish parks, report a tie.
- **Next check** — Implement and test a shared-forecast case and a stale-station case. Neither should produce an unsupported park ranking.

**2026-12-17 · Forecast case addressed**

- Compared the live multi-location response. Even returned grid coordinates can coincide when the reported hourly series vary. The comparison now identifies ties in the recommended window and rounded mean, flags shared coverage and does not select a winning park.
- Verified matching series and matching grids with separate test cases. The Chrome smoke test exercised all eight location rows. Station freshness remains pending under H-002.

**2026-12-17 · Stale station case verified**

- Station values remain separate from the regional ranking. A browser test supplied different recent, outdated and missing readings while holding forecasts constant. All seven alternative parks remained tied with the selected park. The initial check for the exact tie text missed a nested label, so the test now checks each row for the tie message.

**2026-12-18 · Day 2** — Shared regional forecasts still produce ties. Added a separate observed comparison with distance, freshness, disagreement and shared-monitor checks. Tested nearby, distant, stale, conflicting and missing data. No local difference is fabricated.

## H-002 · OpenAQ requires authentication

**2026-12-17 · Open**

- **Observed** — An unauthenticated request to the OpenAQ v3 locations endpoint returned an unauthorized response. The [Lodhi Road station](https://explore.openaq.org/locations/5634) is listed publicly, but the backend data path remains untested.
- **Proposed solution** — Configure an [OpenAQ key](https://docs.openaq.org/using-the-api/api-key) as a server-side secret and send it in the X-API-Key header.
- **Next check** — Fetch a PM2.5 observation, verify its timestamp and units, then test the forecast-only fallback when observations are unavailable.

**2026-12-17 · Forecast-only path verified**

- The app now works with no key using regional forecasts alone. It labels the source and fetch time. No authenticated station call or station fallback has been tested.

**2026-12-17 · Keyless archive verified, authenticated API pending**

- Implemented server-only OpenAQ v3 access with sensor, unit, timestamp and value checks. The API success and rejection paths were tested with fixtures only. Live validation still requires a key.
- Found and retrieved real CPCB records via [OpenAQ on AWS S3](https://docs.openaq.org/aws/about) without credentials. Added historical fallback and a station-independent forecast path. Verified the missing station and failed feed cases in Chrome.

**2026-12-18 · Day 2** — No OpenAQ credential is configured. The authenticated branch remains fixture-tested only. Added a distinct explanation when recent evidence is missing. Live verification remains open. The final local server check returned seven archived observations and no current readings.

## H-003 · Python HTTPS requests failed certificate verification

**2026-12-17 · Workaround verified**

- **Observed** — Python urllib failed certificate validation during API checks.
- **What worked** — Retried using curl with certificate verification enabled. Open-Meteo returned 48 hourly values per park and OpenAQ returned its authentication response.
- **Remaining work** — Test HTTPS in the actual backend environment. If the error recurs, inspect the Python trust store and certificate chain. Keep verification enabled.

**2026-12-17 · Resolved for the current backend**

- The Node server fetched the live Open-Meteo response using standard HTTPS validation. The end-to-end test repeated this successfully. The Python trust store was not changed.

## H-004 · Public station archive lags behind the forecast

**2026-12-17 · Mitigated**

- **Observed** — The Lodhi Road file for December 16 was unavailable. The archive listing ended at December 13. Displaying the last observation as current would mislead users.
- **Action** — Check the files for four and five days ago, always label archive values historical, show the measurement time in IST, and link directly to the file. If neither file yields a valid reading, report that data is missing. Never use these observations to pick a future time.
- **Verified** — All seven tracked stations returned December 13 PM2.5 records. Lodhi Road reported 85.5 µg/m³ at 22:30 IST. The map showed its distance from Lodhi Garden as 0.8 km. A live API check is still pending under H-002.

**2026-12-18 · Day 2** — Checked the Lodhi Road bucket listing on December 18. Its latest record was December 14. Expanded archive lookup to check three through five days ago and kept archive data ineligible for current comparisons.

## H-005 · Saving an alternative time would replace it with the top recommendation

**2026-12-17 · Resolved**

- **Observed** — The original save endpoint accepted the availability range and always recomputed its best start. This could discard a second, third or custom choice.
- **Action** — Send the exact bounds of the selected session. The server validates the 15-minute grid, duration and date, then computes the forecast independently. Older requests without exact bounds can still ask for the best available time.
- **Verified** — A server test submitted incorrect client metrics and received the independently calculated average and exposure. Chrome saved a 7:15–8:00 AM plan and a separate browser session displayed the same time and exposure.

## H-006 · Forecast disappeared after midnight IST

**2026-12-18 · Resolved**

- **Observed** — At 00:02 IST the local service was stopped. Separately, the rolling four-day Open-Meteo response began on December 17. The old equality check rejected all eight locations because the first timestamp was not December 18 at midnight.
- **Action** — Compared rolling forecasts with an explicit December 18–21 request. The explicit request returned the intended dates. Requests now use Indian calendar dates and align each hourly value by timestamp. Missing hours stay empty and only incomplete windows are skipped. Browser date selection uses the actual series start. Restarted the local server and separated connectivity errors from provider failures.
- **Verified** — The live local planner returned three windows for every combination of eight locations and three days with default availability. Added regression tests for midnight, year rollover, extra dates, gaps and unusable data.

## H-007 · Browser check treated exposure units as a separate line

**2026-12-18 · Resolved**

- **Observed** — The slider smoke test compared displayed exposure strings. Chrome added a line break before the unit inside the summary even though both values matched.
- **Action and verification** — Compared the summary text content with the custom result to keep the numeric and unit checks independent of visual wrapping. The full drag and sharing test passed.

## H-008 · Ranked sessions overlapped

**2026-12-18 · Resolved** — Three consecutive 90-minute options could share most of their time. The default now keeps the first choice and greedily skips overlaps, returning fewer slots when necessary. Tests cover adjacent sessions, a short available range and switching back to unrestricted ranking.

## H-009 · Activities previously changed only the label

**2026-12-18 · Addressed with an illustrative model** — Added adjustable breathing assumptions for each activity. Tested that changing effort changes intake while holding time and concentration constant. This cannot establish personal intake or safety. The selected effort is included in saved snapshots.

**2026-12-18 · Older adult examples verified** — One example for ages 21–30 left older walkers without a suitable point of reference. Checked [EPA Table 6-2](https://www.epa.gov/sites/default/files/2015-06/documents/efh_highlights_chap6.pdf) and added estimates at the chosen effort for seven adult age groups in the calculation dialog. No age is collected. Tests verified the 71–80 and 81+ examples and the mobile table. The main card and saved plan retain the labelled 21–30 example.

## H-010 · Planning with Strands without a hosted model key

**2026-12-18 · Local path verified, hosted verification pending** — Cedar already controls plan access, but a planning assistant that required a cloud key would leave the demo unusable offline from the model provider. Added a validated Strands tool shared by an English and Hindi phrase parser and an optional Groq-backed Strands agent. Only the tool’s computed results reach the UI. Checks in both languages within the local workflow and a simulated streaming tool call passed, including a check that model-written pollution numbers are ignored. A live provider call needs a Groq key and user opt-in.

## H-011 · Map availability and guide browser check

**2026-12-18 · Resolved** — A forecast map alone would fail to communicate hourly values when tiles were blocked. Added a matching keyboard-accessible park list. With tiles blocked, Chrome showed eight markers and the list, updated the hour, and opened the selected park. The first smoke run timed out because the hidden planner summary came before the visible guide. Scoped the selector to the visible guide and reran both Chrome workflows successfully.

## H-012 · Gaps in the weather series

**2026-12-18 · Resolved in regression test** — Code review found that slicing weather rows by position could shift later rain probabilities into the wrong window after a missing hour. A synthetic gap reproduced the risk. Weather now matches the same IST timestamps as air forecasts, rejects probabilities outside 0–100 and leaves gaps empty. The new test confirms the 2 AM sample remains at 2 AM when 1 AM is absent and concurrent callers share one request.

## H-013 · Local server stopped during T3 restart

**2026-12-20 · Service restored** — T3 cancelled the running development server. Port 3000 had no listener and the local homepage refused connections. Restarted Vayu with `npm start`. The homepage returned HTTP 200, the forecast covered eight parks and a test walk returned three windows. A future T3 restart may stop this process again.
