# HOWA · How’s the Hawa?

*Find the right time and place to play.*

[Winter Hacks · Clear Air Window](https://www.wemakedevs.org/aws/winter#brief)

HOWA helps a cricket captain in Delhi NCR schedule outdoor practice during winter smog. It ranks complete practice sessions by forecast PM2.5 and shows how much evidence each ground has from nearby monitors. When two grounds share a regional forecast, the captain can still find a better time to play.

**[Try HOWA live](https://howa-air.onrender.com/)** · [Run locally](#run-locally) · [How comparisons work](#when-one-ground-has-better-monitoring) · [AWS integration](#where-aws-fits) · [Tests](#verification)

## A 90-minute cricket practice

In a forecast for **21 December 2026**, the best 90-minute slot at Lodhi Garden was **2:00–3:30 PM IST**. Its predicted average PM2.5 was 50.8 µg/m³, 44% below the average across eligible starts between 8 AM and 5 PM. The percentage compares equal-length sessions at the same ground. Forecasts change, and even the lowest estimate can mean high pollution.

## When one ground has better monitoring

Suppose a captain sees these two readings. Which ground has cleaner air?

| Illustrative reading | PM2.5 | Distance to monitor | Last report | HOWA’s assessment |
|---|---:|---:|---:|---|
| Ground A | 85 µg/m³ | 0.8 km | 15 minutes ago | One recent nearby observation |
| Ground B | 55 µg/m³ | 12 km | 5 hours ago | Too distant and too old |

**There is too little evidence to call Ground B cleaner.** HOWA shows the distance, reporting time and reason for that conclusion alongside each ground’s forecast. The captain can pick a convenient ground, compare practice times and check the monitors again before leaving.

The [comparison logic](public/coverage.js) applies three rules across eight locations and seven tracked monitors.

- **Freshness and distance.** A current comparison requires a reading within 3 km and no more than two hours old. Archived readings always appear as historical.
- **Comparable observations.** Two grounds must have distinct monitors reporting within an hour of one another. A shared monitor cannot establish a difference.
- **Agreement.** HOWA flags conflicting nearby readings when the spread exceeds both 10 µg/m³ and 25% of the lower reading.

These are planning heuristics. The regional forecast covers roughly 45 km, so nearby grounds can tie. Station observations describe conditions at the time of measurement and never determine tomorrow’s ranking.

## Where AWS fits

| Technology | Role in HOWA | Implementation |
|---|---|---|
| **AWS Strands Agents SDK** | The English and Hindi phrase parser invokes the `plan_windows` tool directly. It validates the schedule and computes options from forecast data. The default path runs without a language model. | [Planning tool](assistant.js) |
| **Cedar** | The server evaluates a policy for each saved plan. Only the owner can manage it. A teammate with a valid link can read that snapshot until the owner revokes access. | [Policy](plans.cedar) · [Server enforcement](server.js) |
| **Amazon S3** | HOWA reads compressed daily files from OpenAQ’s public archive, checks PM2.5 units and timestamps, and labels each observation as historical. | [Station feed](stations.js) |

## Run locally

Use Node.js 24 or newer, npm and an internet connection for forecasts. The default experience requires no AWS account, API keys or local model.

```sh
npm ci
npm start
```

Open [HOWA on localhost](http://127.0.0.1:3000).

1. **Plan a session.** Select Lodhi Garden. Open **Plan in your own words**, enter `Cricket for 90 min tomorrow from 8 AM to 5 PM` and apply the preview. A Hindi example is `कल सुबह लोधी गार्डन में 30 मिनट सैर`.
2. **Compare grounds.** Open **Compare** to keep the schedule fixed across eight locations. Move the hourly map slider and inspect the monitor timestamps beside each result.
3. **Check an alternative.** Use **Custom window** to move a session in 15-minute steps. The chart and estimated exposure update with the selection.
4. **Share one plan.** Bookmark the session, create a link in **Saved plans** and open it in a private browser window on the same computer. Revoke it in the original window and open the same copied link again in the private window to see Cedar deny access.

The hosted demo may take a minute to wake up. Saved plans and shared links use local SQLite storage and can disappear when the demo sleeps, restarts or redeploys. A browser cookie identifies the owner for 30 days. Clearing it removes management access. Anyone with a valid link can view the snapshot if they can reach the same server. Revocation blocks subsequent requests.

<details>
<summary>How HOWA ranks sessions and estimates exposure</summary>

The [planner](public/planner.js) checks starts every 30 minutes in IST and interpolates between hourly forecast values. It skips incomplete sessions and ranks the rest by average PM2.5, breaking ties in favour of earlier starts. By default, it keeps up to three non-overlapping options. If the server cannot reach Open-Meteo, the browser requests weather directly for the same eight public locations. If both requests fail, HOWA ranks sessions using PM2.5 alone. The optional [weather preference](public/weather.js) prioritises sessions with rain probability below 40% in every covered hour.

Estimated ambient exposure equals average PM2.5 multiplied by hours outdoors. In the example above, 50.8 µg/m³ × 1.5 hours gives **76.2 µg·h/m³**. A separate effort estimate uses group-average breathing rates from [EPA Table 6-2](https://www.epa.gov/sites/default/files/2015-06/documents/efh_highlights_chap6.pdf). These examples cannot establish a person’s actual inhaled dose or a safe time to exercise.

</details>

<details>
<summary>Optional data and model providers</summary>

Set server-side variables in a local `.env` file and restart the server.

- `OPENAQ_API_KEY` enables requests for the latest [OpenAQ observations](https://docs.openaq.org/using-the-api/api-key). If a current reading is unavailable, HOWA can show historical data or continue with forecasts alone.
- `GROQ_API_KEY` enables an opt-in Strands agent. Selecting it sends the request and selected park to Groq. The same planning tool computes the results. Automated tests use a simulated model response.

</details>

## Verification

| Command | Coverage |
|---|---|
| `npm test` | 26 tests covering ranking, exposure, time boundaries, monitor reliability, bilingual planning, Cedar policies and API behaviour |
| `npm run smoke` | Live forecast, planning, comparison, sharing, revocation and responsive layouts |
| `npm run check-stations` | Controlled cases for stale or missing readings, tied forecasts, offline maps and unavailable weather |

The two browser checks use Playwright with Google Chrome installed locally.

## Data and credits

- Forecasts from [Open-Meteo air quality](https://open-meteo.com/en/docs/air-quality-api), [CAMS](https://atmosphere.copernicus.eu/) and [Open-Meteo weather](https://open-meteo.com/en/docs) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- CPCB station observations via [OpenAQ](https://explore.openaq.org/) and its [public S3 archive](https://docs.openaq.org/aws/about).
- [Strands Agents SDK](https://strandsagents.com/) and [Cedar](https://github.com/cedar-policy/cedar). Maps by [Leaflet](https://leafletjs.com/) with © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Lucide icons](https://lucide.dev/license) and [Manrope](https://github.com/sharanda/manrope) via Fontsource.
- AI coding assistance from OpenAI Codex.
