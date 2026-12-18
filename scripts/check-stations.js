import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { app } from "../server.js";
import { sites } from "../stations.js";
import { dayAt, parks } from "../public/planner.js";

const forecast = () => ({
  day: dayAt(),
  fetched: Date.now(),
  areas: parks.map(() => ({ values: Array(96).fill(22), grid: "same" })),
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
const server = app(":memory:", forecast, readings);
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
  await p.click('[data-index="2"]');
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
  failed = true;
  await p.reload();
  await p.getByText(/Station data unavailable/).waitFor();
  await p.waitForSelector("#stats strong");
  assert.equal(await p.innerText("#window"), before);
  assert.deepEqual(errors, []);
  console.log(
    "Pass: offline tiles, station changes, responsive map, ties and forecast fallback.",
  );
} finally {
  await b.close();
  server.close();
}
