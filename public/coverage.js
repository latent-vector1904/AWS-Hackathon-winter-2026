export function distance([, lat, lon], site) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat - site.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(site.lat * rad) *
      Math.sin(((lon - site.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(a, 1)));
}
export function nearby(park, stations) {
  return stations
    .map((s) => ({ ...s, km: distance(park, s) }))
    .sort((a, b) => a.km - b.km);
}
export function freshness(reading, now = Date.now()) {
  if (!reading) return "No reading";
  if (reading.source === "archive") return "Historical";
  return now - reading.at <= 7200000 ? "Recent" : "Outdated";
}
