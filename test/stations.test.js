import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import {
  parseArchive,
  parseApi,
  stationFeed,
  sites,
  archiveURL,
} from "../stations.js";
import { nearby, freshness } from "../public/coverage.js";
import { parks } from "../public/planner.js";

const now = Date.parse("2026-12-17T12:00:00Z");
const apiTime = "2026-12-17T11:30:00Z";
const id = 5634;
const csv = `location_id,location,datetime,parameter,units,value
5634,"Lodhi Road, Delhi",2026-12-13T22:30:00+05:30,pm25,µg/m³,85.5
5634,A,2026-12-13T23:00:00+05:30,pm25,ppm,100
5634,B,2026-12-13T23:00:00+05:30,pm25,µg/m³,-9
5634,C,2026-12-13T23:00:00+05:30,pm10,µg/m³,67
5634,D,2026-12-13T23:00:00+05:30,pm25,µg/m³,
5634,E,2026-12-13T11:00:00+05:30,pm25,µg/m³,10
5634,F,2027-01-01T11:00:00+05:30,pm25,µg/m³,8
`;
const meta = {
  results: [
    {
      id,
      sensors: [
        { id: 11, parameter: { name: "pm25", units: "µg/m³" } },
        { id: 12, parameter: { name: "pm10", units: "µg/m³" } },
      ],
    },
  ],
};
const sample = {
  locationsId: id,
  sensorsId: 11,
  datetime: { utc: apiTime },
  value: 17.5,
};
test("archive uses time zone, location, parameter, units and newest valid value", () => {
  assert.deepEqual(parseArchive(csv, id, now), {
    at: Date.parse("2026-12-13T17:00:00Z"),
    value: 85.5,
  });
  assert.equal(parseArchive(csv, 999, now), null);
  assert.match(
    archiveURL(17, "2027-01-02"),
    /year=2027\/month=01\/location-17-20270102.csv.gz$/,
  );
});
test("API pairs by sensor ID, rejects unknown units, future and bad readings", () => {
  const results = [
    sample,
    { ...sample, sensorsId: 12, value: 123 },
    { ...sample, locationsId: 11 },
    { ...sample, value: -9 },
    { ...sample, datetime: { utc: "2027-01-02T00:00:00Z" } },
  ];
  assert.deepEqual(parseApi(meta, { results }, id, now), {
    at: Date.parse(apiTime),
    value: 17.5,
  });
  assert.equal(parseApi(meta, { results: results.slice(1) }, id, now), null);
  assert.equal(
    parseApi(
      {
        results: [
          {
            id,
            sensors: [{ id: 11, parameter: { name: "pm25", units: "ppm" } }],
          },
        ],
      },
      { results },
      id,
      now,
    ),
    null,
  );
});
test("recent, outdated, historical and unavailable remain distinct", () => {
  assert.equal(freshness(null, now), "No reading");
  assert.equal(
    freshness({ value: 42, at: now - 7200000, source: "api" }, now),
    "Recent",
  );
  assert.equal(
    freshness({ value: 42, at: now - 7200001, source: "api" }, now),
    "Outdated",
  );
  assert.equal(
    freshness({ value: 42, at: now, source: "archive" }, now),
    "Historical",
  );
  const [first] = nearby(parks[0], sites);
  assert.equal(first.id, id);
  assert.equal(first.km.toFixed(1), "0.8");
});
test("configured service sends credentials only to the API and caches concurrent reads", async () => {
  let calls = 0;
  const get = stationFeed({
    key: "test",
    clock: () => now,
    fetcher: async (url, options) => {
      calls++;
      if (url.startsWith("https://api.openaq.org/")) {
        assert.equal(options.headers["X-API-Key"], "test");
        if (url.includes("/5634"))
          return Response.json(
            url.endsWith("latest") ? { results: [sample] } : meta,
          );
        return new Response(null, { status: 401 });
      }
      assert.equal(options.headers, undefined);
      return new Response(null, { status: 404 });
    },
  });
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(a, b);
  assert.equal(a.stations[0].reading.source, "api");
  assert.equal(a.stations[1].reading, null);
  assert.equal(calls, sites.length * 2 + (sites.length - 1) * 3);
});
test("rejected key falls back to gzipped AWS archive and missing sites do not block results", async () => {
  const get = stationFeed({
    key: "test",
    clock: () => now,
    fetcher: async (url, options) => {
      if (url.startsWith("https://api.openaq.org/"))
        return new Response(null, { status: 403 });
      if (options.headers || url !== archiveURL(id, "2026-12-13"))
        throw Error("not available");
      return new Response(gzipSync(csv));
    },
  });
  const { stations } = await get();
  assert.equal(stations[0].reading.source, "archive");
  assert.equal(stations[0].reading.value, 85.5);
  assert.equal(stations[1].reading, null);
});
