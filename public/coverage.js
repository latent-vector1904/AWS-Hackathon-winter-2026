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
  if (
    !reading ||
    !Number.isFinite(reading.at) ||
    reading.at > now ||
    !Number.isFinite(reading.value) ||
    reading.value < 0
  )
    return "No reading";
  if (reading.source === "archive") return "Historical";
  return now - reading.at <= 7200000 ? "Recent" : "Outdated";
}

// Evidence about local observations is independent of tomorrow's forecast.
// Choose recent nearby observations over a closer station that stopped reporting.
export function evidence(park, stations, now = Date.now()) {
  const sorted = nearby(park, stations || []);
  const recent = sorted.filter((s) => freshness(s.reading, now) === "Recent");
  const local = recent.filter((s) => s.km <= 3);
  const site = local[0] ?? sorted.find((s) => s.reading) ?? sorted[0];
  const weak = (reason) => ({ site, level: "Limited", reason, usable: false });
  if (!site?.reading) return weak("No measured PM2.5 available.");
  if (!local.length) {
    if (recent.length)
      return {
        ...weak("Nearest recent monitor is over 3 km away."),
        site: recent[0],
      };
    return weak(
      site.reading.source === "archive"
        ? "Only historical records available."
        : "No reading in the past 2 hours.",
    );
  }
  const peers = local.filter(
    (s) => Math.abs(s.reading.at - site.reading.at) <= 3600000,
  );
  if (peers.length > 1) {
    const points = peers.map((s) => s.reading.value);
    const spread = Math.max(...points) - Math.min(...points);
    if (spread > Math.max(10, Math.min(...points) * 0.25))
      return weak("Nearby monitors disagree.");
    return {
      site,
      level: "Corroborated",
      reason: peers.length + " nearby monitors agree.",
      usable: true,
    };
  }
  return {
    site,
    level: "Single source",
    reason: "One recent monitor within 3 km.",
    usable: true,
  };
}

export function contrast(a, b) {
  if (!a.usable || !b.usable) return "Insufficient local evidence";
  if (a.site.id === b.site.id) return "Same monitor";
  if (Math.abs(a.site.reading.at - b.site.reading.at) > 3600000)
    return "Readings over an hour apart";
  const diff = b.site.reading.value - a.site.reading.value;
  if (Math.abs(diff) < 0.1) return "Same measured level";
  return (
    Math.abs(diff).toFixed(1) +
    " µg/m³ " +
    (diff > 0 ? "higher" : "lower") +
    " at monitor"
  );
}
