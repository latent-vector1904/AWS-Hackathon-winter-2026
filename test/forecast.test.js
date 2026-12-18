import { test } from "node:test";
import assert from "node:assert/strict";
import { alignForecast, forecastURL } from "../server.js";
import { parks, rank } from "../public/planner.js";

const now = Date.parse("2026-12-18T00:02:00+05:30");
function series(length = 120) {
  const time = Array.from({ length }, (_, i) =>
    new Date(Date.UTC(2026, 11, 17, i)).toISOString().slice(0, 16),
  );
  return parks.map(([, latitude, longitude]) => ({
    latitude,
    longitude,
    hourly: { time, pm2_5: time.map((_, i) => i) },
  }));
}
test("forecast requests exact India dates after midnight, including year rollover", () => {
  const query = forecastURL(now).searchParams;
  assert.equal(query.get("start_date"), "2026-12-18");
  assert.equal(query.get("end_date"), "2026-12-21");
  assert.equal(query.get("timezone"), "Asia/Kolkata");
  assert.equal(
    forecastURL(Date.parse("2026-12-30T18:30Z")).searchParams.get("end_date"),
    "2027-01-03",
  );
});
test("midnight IST accepts an extra leading day and keeps all three days aligned", () => {
  const result = alignForecast(series(), now);
  assert.equal(result.day, "2026-12-18");
  for (const { values } of result.areas) {
    assert.deepEqual(
      [values[0], values[24], values[48], values[72]],
      [24, 48, 72, 96],
    );
    assert.equal(
      rank(values.slice(48, 73), { from: 1380, to: 1440, duration: 60 })[0]
        .mean,
      95.5,
    );
  }
});
test("partial data retains usable slots without inventing or shifting missing hours", () => {
  const rows = series(96);
  rows[0].hourly.time.splice(25, 1);
  rows[0].hourly.pm2_5.splice(25, 1);
  const { values } = alignForecast(rows, now).areas[0];
  assert.deepEqual(values.slice(0, 4), [24, null, 26, 27]);
  assert.equal(values[72], null);
  assert.deepEqual(rank(values, { from: 0, to: 180, duration: 60 }), [
    { start: 120, mean: 26.5 },
  ]);
  assert.throws(() => alignForecast(series(24), now), /No usable forecast/);
});
