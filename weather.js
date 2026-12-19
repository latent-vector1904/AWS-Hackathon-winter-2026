import { parks, dayAt, forecastHours } from "./public/planner.js";
export function weatherFeed(fetcher = fetch) {
  let pending, cached;
  return async () => {
    const now = Date.now(),
      day = dayAt(0, now);
    if (cached?.day === day && now - cached.fetched < 1800000) return cached;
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
      pending = fetcher(url, { signal: AbortSignal.timeout(8000) })
        .then(async (r) => {
          if (!r.ok) throw Error("Weather unavailable");
          const rows = await r.json();
          if (rows.length !== parks.length) throw Error("Missing park weather");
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
          return (cached = { day, fetched: now, areas });
        })
        .finally(() => (pending = null));
    }
    return pending;
  };
}
