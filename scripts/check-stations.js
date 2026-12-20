import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { app } from "../server.js";
import { sites } from "../stations.js";
import { dayAt, parks } from "../public/planner.js";

const forecast = () => ({
  day: dayAt(),
  fetched: Date.now(),
  areas: parks.map(() => ({
    values: Array.from({ length: 96 }, (_, i) => 22 + (i % 24)),
    grid: "same",
  })),
});
let failed = false;
const readings = () => {
  if (failed) throw Error("Station feed offline");
  return {
    stations: sites.map((s, i) => ({
      ...s,
      reading:
        i === 2
          ? null
          : {
              value: 99 + i,
              at: Date.now() - (i === 0 ? 4 : 1) * 3600000,
              source: "api",
            },
    })),
  };
};
const weather = () => {
  if (failed) throw Error("No weather");
  return {
    day: dayAt(),
    areas: parks.map(() => ({
      temp: Array(96).fill(24),
      rain: Array.from({ length: 96 }, (_, i) => (i % 24 === 7 ? 80 : 10)),
    })),
  };
};
const server = app(":memory:", forecast, readings, weather);
const b = await chromium.launch({ channel: "chrome" });
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const p = await b.newPage({ viewport: { width: 375, height: 850 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  p.setDefaultTimeout(5000);
  await p.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.waitForSelector("#stats strong");
  const before = await p.innerText("#window");
  await p.waitForSelector("#dry:enabled");
  await p.check("#dry");
  assert.notEqual(await p.innerText("#window"), before);
  await p.uncheck("#dry");
  const second = await p.innerText("#zones button:nth-child(2) b");
  await p.uncheck("#distinct");
  assert.notEqual(await p.innerText("#zones button:nth-child(2) b"), second);
  await p.check("#distinct");
  await p.click("#activities button:nth-child(2)");
  assert.equal(await p.inputValue("#effort"), "High");
  assert.match(await p.innerText("#activityEstimate"), /50 L/);
  assert.equal(await p.innerText("#window"), before);
  await p.click("#whyEffort");
  assert.equal(await p.locator(".rates tbody tr").count(), 7);
  assert.match(await p.innerText(".rates"), /71–80/);
  await p.click(".close");
  await p.click("#toggleMap");
  await p.getByText("Outdated PM2.5").waitFor();
  await p.selectOption("#site", "17");
  await p.getByText("Recent PM2.5").waitFor();
  await p.selectOption("#site", "10484");
  await p.getByText("No usable reading").waitFor();
  await p.getByText(/Some map tiles could not load/).waitFor();
  await p.click('[data-page="compare"]');
  assert.equal(
    await p.locator(".line").filter({ hasText: "Tied with selection" }).count(),
    7,
  );
  await p.click("#forecastExplorer summary");
  await p.waitForSelector("#parkReadings button");
  await p.getByText(/Map tiles unavailable/).waitFor();
  assert.equal(await p.locator(".parkDot").count(), 8);
  assert.match(await p.innerText("#parkReadings button:first-child"), /30.0/);
  await p.press("#forecastHour", "ArrowRight");
  assert.match(await p.innerText("#parkReadings button:first-child"), /31.0/);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.click("#parkReadings button:nth-child(3)");
  assert.equal(await p.inputValue("#site"), "6929");
  assert.equal(await p.innerText("#window"), before);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 780 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.click("#ask summary");
  await p.click(".examples [lang=hi]");
  await p.click("#askButton");
  await p.waitForSelector("#answer button");
  assert.equal(await p.locator("#answer li").count(), 3);
  await p.click("#answer button");
  assert.equal(await p.inputValue("#place"), "Lodhi Garden");
  assert.equal(await p.innerText("#durations .on"), "30 min");
  assert.equal(await p.inputValue("#to"), "720");
  let directRequests = 0;
  await p.route("https://api.open-meteo.com/**", async (route) => {
    directRequests++;
    if (directRequests > 1) return route.abort();
    const day = new URL(route.request().url()).searchParams.get("start_date");
    assert.equal(day, dayAt());
    assert.equal(route.request().headers().cookie, undefined);
    const time = Array.from(
      { length: 24 },
      (_, hour) => dayAt(1) + "T" + String(hour).padStart(2, "0") + ":00",
    );
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: parks.map(() => ({
        hourly: {
          time,
          temperature_2m: time.map(() => 27),
          precipitation_probability: time.map((_, i) => (i === 7 ? 70 : 11)),
        },
      })),
    });
  });
  failed = true;
  await p.reload();
  await p.waitForSelector("#dry:enabled");
  await p.waitForSelector("#stats strong");
  assert.match(await p.innerText("#weatherStatus"), /27°C.*70%/);
  await p.check("#dry");
  assert.notEqual(await p.innerText("#window"), before);
  assert.equal(directRequests, 1);
  await p.reload();
  await p.getByText(/Station data unavailable/).waitFor();
  await p.getByText(/Weather unavailable/).waitFor();
  assert.equal(await p.isDisabled("#dry"), true);
  assert.equal(directRequests, 2);
  await p.waitForSelector("#stats strong");
  assert.equal(await p.innerText("#window"), before);
  assert.deepEqual(errors, []);
  console.log(
    "Pass: weather, separate windows, effort, offline maps, station changes, ties, Hindi planning and feed failures.",
  );
} finally {
  await b.close();
  server.close();
}
