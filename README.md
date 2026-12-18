# Vayu

Vayu helps someone planning a walk, run, bike ride or cricket session in Delhi NCR compare complete time windows using forecast PM2.5. Start with tomorrow, pick a location and adjust the duration and hours. Compare keeps those constraints across eight locations.

## Run

Use Node 24 or newer and npm. No cloud account, API key or local ML model is needed. Forecasts require internet access.

```sh
npm ci
npm start
```

Open http://127.0.0.1:3000. Use the same hostname for every visit. The server defaults to loopback and stores snapshots in a local SQLite file. PORT, HOST and DB_PATH are optional environment variables. For Codespaces use a private forwarded port and a persistent workspace. Links from a local instance work only for browsers that can reach that same instance.

## Show the AWS integration in a demo

A cricket captain can give teammates read access to one session without sharing the rest of the schedule. The [competition brief](https://www.wemakedevs.org/aws/winter#brief) lists Cedar as eligible. The API executes [Cedar](https://github.com/cedar-policy/cedar) using its Node WebAssembly package. Read [the policy](plans.cedar) and the allowed function in [the server](server.js).

1. Choose Cricket and 1.5 hr. Compare Lodhi Garden and Nehru Park. Explain why regional estimates cannot settle a close park comparison.
2. Bookmark the recommendation. In Saved plans, create a link and copy it. Open the link in a private window on the same computer. Show the read-only snapshot and the Cedar response header in the Network panel.
3. Revoke the link as the owner. Paste the original link into the private window again. Show the denial and the corresponding Cedar rule. Revocation blocks future requests. It cannot erase copies someone already viewed.

A random browser cookie identifies the owner for 30 days. Clearing it loses management access. Anyone with the link can read the snapshot until revoked or deleted. Do not use sensitive locations for demos. A public production service would need durable accounts, retention controls, abuse limits and persistent storage.

## Forecast method and limits

[Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) supplies hourly PM2.5 in µg/m³ from the [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/). Data attribution under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Vayu caches responses for 30 minutes. Fetch time describes when the app obtained the forecast. It is not a station timestamp.

Vayu interpolates linearly between hourly values, checks starts every half hour in IST, rejects incomplete windows and ranks by average predicted concentration. When means tie, earlier times come first. The planner shows the first three eligible windows or fewer if availability is limited. Its percentage compares the selected window to the mean of all eligible windows of that duration, including overlapping ones. The activity name labels the plan. This calculation cannot establish a safe time, local sensor reading, AQI or individual inhaled dose. Park coordinates are approximate. No generative AI is active.

## Custom windows and exposure

Select a ranked window or set start and end times in 15-minute increments on the selected day. Custom times can fall outside the availability used for ranking. The highlighted chart interval, bookmark and sharing link follow the selection. A custom end time of midnight means the end of that day.

Vayu integrates the hourly forecast across the exact interval in hours. Estimated ambient PM2.5 exposure in µg·h/m³ equals mean concentration times elapsed hours. For example, 40 µg/m³ for 45 minutes gives 30 µg·h/m³. This estimate describes the air over the interval. Estimating inhaled mass would require breathing data. See the [EPA Exposure Factors Handbook, chapter 1](https://www.epa.gov/system/files/documents/2025-01/efh-chapter01_508_0.pdf#page=15).

## Station coverage

Open **Station map** below the hourly graph. Green marks the park and blue marks the monitored sites. The menu orders seven tracked stations by straight-line distance. This is a subset of the network. Even the closest monitor can be far from the selected park. Station readings are separate from time rankings.

- Without a key, Vayu reads [OpenAQ daily files on AWS S3](https://docs.openaq.org/aws/about) for four days ago, then five days ago if missing. All such records are historical. The archive export can lag. Data comes from CPCB via [OpenAQ](https://explore.openaq.org/), with the reporting agency and source link shown per station.
- For the optional [OpenAQ v3 API](https://docs.openaq.org/using-the-api/api-key), set OPENAQ_API_KEY in the server environment or a local ignored .env file, then restart with npm start. The server joins sensor metadata to latest readings, checks units and timestamps, and uses the archive if the API is unavailable. The two-hour recent threshold is a display choice. A recent reading does not certify local air quality.
- The server caches responses for 15 minutes and reuses successful daily archives. Missing observations do not block the forecast. The map uses [Leaflet](https://leafletjs.com/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Only opening the map requests external tiles. Review the [tile policy](https://operations.osmfoundation.org/policies/tiles/) before scaling.

## Verification and credits

- `npm test` runs deterministic planning, time-zone, station, Cedar and HTTP checks using memory-only data.
- `npm run smoke` uses installed Google Chrome via Playwright and a temporary in-memory server. It needs the live forecast endpoint.
- `npm run check-stations` uses a local Chrome session with fixtures for fresh, stale and missing observations. It also tests unavailable map tiles, shared forecast ties and a failed station feed.
- Icons by [Lucide](https://lucide.dev/license), font [Manrope](https://github.com/sharanda/manrope) via Fontsource under SIL OFL, [Cedar](https://github.com/cedar-policy/cedar) under Apache 2.0. Node dependencies are pinned in the lockfile.
- AI coding assistance from OpenAI Codex. Include this disclosure in the hackathon write-up.
