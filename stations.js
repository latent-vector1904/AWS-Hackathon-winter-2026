import { gunzipSync } from "node:zlib";
import { parse } from "csv-parse/sync";
import { dayAt } from "./public/planner.js";

// OpenAQ location IDs and coordinates cross-checked with CPCB archive rows.
// An explicit set bounds requests and makes coverage gaps visible.
export const sites = [
  [5634, "Lodhi Road · IMD", 28.5918245, 77.2273074],
  [17, "R K Puram · DPCC", 28.563262, 77.186937],
  [10484, "Sri Aurobindo Marg · DPCC", 28.531346, 77.190156],
  [6929, "Major Dhyan Chand National Stadium · DPCC", 28.611281, 77.237738],
  [5616, "Sector 62, Noida · IMD", 28.6245479, 77.3577104],
  [6980, "Sector 1, Noida · UPPCB", 28.589247, 77.321962],
  [10921, "NISE Gwal Pahari · IMD", 28.422681, 77.148944],
].map(([id, name, lat, lon]) => ({ id, name, lat, lon }));

export function archiveURL(id, date) {
  const [year, month] = date.split("-");
  return (
    "https://openaq-data-archive.s3.amazonaws.com/records/csv.gz/locationid=" +
    id +
    "/year=" +
    year +
    "/month=" +
    month +
    "/location-" +
    id +
    "-" +
    date.replaceAll("-", "") +
    ".csv.gz"
  );
}
const micrograms = (u) =>
  ["µg/m³", "μg/m³", "ug/m3", "µg/m3", "μg/m3"].includes(u);
function latest(rows, now) {
  let best = null;
  for (const { value, time } of rows) {
    if (typeof time !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(time)) continue;
    const at = Date.parse(time);
    if (
      Number.isFinite(value) &&
      value >= 0 &&
      Number.isFinite(at) &&
      at <= now &&
      (!best || at > best.at)
    )
      best = { at, value };
  }
  return best;
}
export function parseArchive(csv, id, now) {
  const rows = parse(csv, { columns: true, skip_empty_lines: true });
  return latest(
    rows
      .filter(
        (r) =>
          Number(r.location_id) === id &&
          r.parameter === "pm25" &&
          micrograms(r.units) &&
          r.value?.trim(),
      )
      .map((r) => ({ value: Number(r.value), time: r.datetime })),
    now,
  );
}
export function parseApi(meta, readings, id, now) {
  const sensors = meta.results.find((r) => r.id === id)?.sensors ?? [];
  const valid = new Set(
    sensors
      .filter(
        (s) => s.parameter?.name === "pm25" && micrograms(s.parameter.units),
      )
      .map((s) => s.id),
  );
  return latest(
    readings.results
      .filter((r) => r.locationsId === id && valid.has(r.sensorsId))
      .map((r) => ({ value: r.value, time: r.datetime?.utc })),
    now,
  );
}
async function api(fetcher, key, id, now) {
  const get = async (suffix) => {
    const response = await fetcher(
      "https://api.openaq.org/v3/locations/" + id + suffix,
      {
        headers: { "X-API-Key": key },
        signal: AbortSignal.timeout(4500),
        redirect: "error",
      },
    );
    if (!response.ok) throw Error("OpenAQ unavailable");
    return response.json();
  };
  const [meta, readings] = await Promise.all([get(""), get("/latest")]);
  return parseApi(meta, readings, id, now);
}
async function archive(fetcher, id, now) {
  // OpenAQ daily exports arrive several days after measurement.
  for (const offset of [-3, -4, -5]) {
    const url = archiveURL(id, dayAt(offset, now));
    const r = await fetcher(url, { signal: AbortSignal.timeout(3500) }).catch(
      () => null,
    );
    if (!r) continue;
    if (!r.ok) continue;
    const raw = Buffer.from(await r.arrayBuffer());
    const csv =
      raw[0] === 0x1f ? gunzipSync(raw, { maxOutputLength: 2000000 }) : raw;
    const result = parseArchive(csv.toString("utf8"), id, now);
    if (result) return { ...result, source: "archive", url };
  }
  return null;
}
export function stationFeed({
  key = process.env.OPENAQ_API_KEY,
  fetcher = fetch,
  clock = Date.now,
} = {}) {
  let cached, pending;
  const archives = new Map();
  async function observation(site, now) {
    const current = key
      ? await api(fetcher, key, site.id, now).catch(() => null)
      : null;
    if (current && now - current.at < 3 * 86400000)
      return { ...current, source: "api" };
    let record = archives.get(site.id);
    if (record?.day !== dayAt(0, now)) {
      const reading = await archive(fetcher, site.id, now).catch(() => null);
      record = { day: dayAt(0, now), reading };
      if (reading) archives.set(site.id, record);
    }
    if (current && current.at > (record.reading?.at ?? 0))
      return { ...current, source: "api" };
    return record.reading;
  }
  return async () => {
    const now = clock();
    if (
      cached &&
      now - cached.fetched < 900000 &&
      dayAt(0, now) === dayAt(0, cached.fetched)
    )
      return cached;
    if (!pending)
      pending = Promise.all(
        sites.map(async (s) => ({ ...s, reading: await observation(s, now) })),
      )
        .then(
          (stations) =>
            (cached = { stations, fetched: now, apiConfigured: Boolean(key) }),
        )
        .finally(() => (pending = null));
    return pending;
  };
}
