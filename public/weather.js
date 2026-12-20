import { parks, dayAt, forecastHours } from "./planner.js";
export function weatherFeed(fetcher = fetch) {
  let pending, cached, failure;
  return async () => {
    const now = Date.now(),
      day = dayAt(0, now);
    if (cached?.day === day && now - cached.fetched < 1800000) return cached;
    if (failure?.until > now) throw failure.error;
    if (!pending) {
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: parks.map((p) => p[1]).join(","),
        longitude: parks.map((p) => p[2]).join(","),
        hourly: "precipitation_probability,temperature_2m",
        timezone: "Asia/Kolkata",
        start_date: day,
        end_date: dayAt(3, now),
      });
      pending = fetcher(url, {
        signal: AbortSignal.timeout(8000),
        credentials: "omit",
        referrerPolicy: "no-referrer",
      })
        .then(async (r) => {
          if (!r.ok) {
            const seconds = Number(r.headers?.get("retry-after"));
            throw Object.assign(Error("Weather provider unavailable"), {
              upstreamStatus: r.status,
              retrySeconds:
                seconds > 0 && Number.isFinite(seconds)
                  ? seconds
                  : r.status === 429
                    ? 900
                    : 60,
            });
          }
          const rows = await r.json();
          if (!Array.isArray(rows) || rows.length !== parks.length)
            throw Error("Missing park weather");
          const hours = forecastHours(now);
          const areas = rows.map(({ hourly }) => {
            if (!Array.isArray(hourly?.time)) return null;
            const offsets = new Map(hourly.time.map((time, i) => [time, i]));
            const align = (series, min = -Infinity, max = Infinity) =>
              hours.map((time) => {
                const value = series?.[offsets.get(time)];
                return Number.isFinite(value) && value >= min && value <= max
                  ? value
                  : null;
              });
            return {
              rain: align(hourly.precipitation_probability, 0, 100),
              temp: align(hourly.temperature_2m),
            };
          });
          if (!areas.some((area) => area?.rain.some(Number.isFinite)))
            throw Error("Missing rain forecast");
          failure = undefined;
          return (cached = { day, fetched: now, areas });
        })
        .catch((error) => {
          // Share a cooldown across visitors instead of repeatedly hitting a failed provider.
          failure = {
            error,
            until: Date.now() + (error.retrySeconds ?? 60) * 1000,
          };
          throw error;
        })
        .finally(() => (pending = null));
    }
    return pending;
  };
}
