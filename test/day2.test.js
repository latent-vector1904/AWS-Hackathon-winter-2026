import { test } from "node:test";
import assert from "node:assert/strict";
import { evidence, contrast } from "../public/coverage.js";
const now = Date.now(),
  park = ["park", 28, 77];
const site = (id, km, minutes, value, source = "api") => ({
  id,
  lat: 28 + km / 111,
  lon: 77,
  reading: { at: now - minutes * 60000, value, source },
});
test("local support filters old, archived and distant readings before comparing", () => {
  const a = site(1, 0.5, 10, 65),
    b = site(2, 12, 300, 48);
  const get = (...s) => evidence(park, s, now);
  assert.equal(contrast(get(a), get(b)), "Insufficient local evidence");
  assert.equal(get(site(4, 0.1, 30, 46, "archive")).usable, false);
  assert.equal(get(site(4, 7, 30, 46)).usable, false);
  assert.equal(get(site(3, 0.1, 150, 40), a).site.id, 1);
  assert.equal(get(a, site(3, 1, 15, 40)).usable, false);
  assert.equal(get(a, site(3, 1, 20, 66)).level, "Corroborated");
  assert.equal(contrast(get(a), get(a)), "Same monitor");
  assert.match(contrast(get(a), get(site(3, 1, 15, 40))), /25.0.*lower/);
  assert.equal(get().usable, false);
});
import {
  topWindows,
  inhaled,
  exampleRates,
  weatherOrder,
  rainRisk,
} from "../public/planner.js";
test("distinct alternatives keep the best session and never overlap", () => {
  const slots = [120, 90, 150, 30, 210].map((start) => ({ start }));
  assert.deepEqual(
    topWindows(slots, 90).map((s) => s.start),
    [120, 30, 210],
  );
  assert.deepEqual(topWindows(slots, 90, false), slots.slice(0, 3));
  assert.deepEqual(topWindows(slots.slice(0, 3), 90), [slots[0]]);
});
test("activity scenario changes intake at a fixed concentration", () => {
  assert.equal(inhaled(40, 30, "Light"), 14.4);
  assert.equal(inhaled(40, 30, "High"), 60);
});
test("older adult examples use the same ambient hours and separate breathing rates", () => {
  assert.equal(inhaled(40, 30, "Moderate", exampleRates["71–80"]), 30);
  assert.equal(inhaled(40, 30, "High", exampleRates["81+"]), 57.6);
});
test("weather preference uses entire period and leaves unknown windows unpromoted", () => {
  const rain = [100, 60, 0, 10, null];
  const slots = [0, 180, 60].map((start) => ({ start }));
  assert.equal(rainRisk(rain, 45, 30), 60);
  assert.equal(rainRisk(rain, 180, 30), null);
  assert.deepEqual(
    weatherOrder(slots, rain, 60, true).map((s) => s.start),
    [60, 0, 180],
  );
  assert.deepEqual(weatherOrder(slots, undefined, 60, true), slots);
});

import { suggest } from "../assistant.js";
import OpenAI from "openai";
import { dayAt, parks } from "../public/planner.js";
const forecast = async () => ({
  day: dayAt(),
  areas: parks.map((_, i) => ({ values: Array(96).fill(22 + i) })),
});
const ask = (text) => suggest({ text, park: "Nehru Park" }, forecast);
test("local Strands planning handles both languages, ranges and unsupported durations", async () => {
  const plan = await ask("Cricket for 90 min tomorrow from 8 AM to 5 PM");
  assert.equal(plan.mode, "rules");
  assert.equal(plan.day, dayAt(1));
  assert.equal(plan.to, 1020);
  assert.deepEqual(
    plan.options.map((s) => s.start),
    [480, 570, 660],
  );
  const hi = await ask("कल सुबह लोधी गार्डन में ३० मिनट सैर");
  assert.equal(hi.park, "Lodhi Garden");
  assert.equal(hi.duration, 30);
  assert.equal(hi.options[0].mean, 22);
  assert.equal(await ask("Cricket for 12 minutes"), null);
  assert.equal(await ask("Run 7:15 to 8:30"), null);
  assert.equal(await ask("Buy a car"), null);
});
test("a simulated cloud tool call uses real forecast math and ignores freeform model numbers", async () => {
  let turns = 0;
  const input = {
    park: "Nehru Park",
    activity: "Run",
    offset: 1,
    from: 360,
    to: 720,
    duration: 60,
  };
  const client = new OpenAI({
    apiKey: "fixture",
    baseURL: "https://api.groq.com/openai/v1",
    fetch: async (_, opts) => {
      const req = JSON.parse(opts.body);
      assert.equal(req.tools[0].function.name, "plan_windows");
      turns++;
      const delta =
        turns === 1
          ? {
              role: "assistant",
              tool_calls: [
                {
                  index: 0,
                  id: "call1",
                  type: "function",
                  function: {
                    name: "plan_windows",
                    arguments: JSON.stringify(input),
                  },
                },
              ],
            }
          : { role: "assistant", content: "PM2.5 is 999" };
      const chunk = (delta, finish_reason = null) =>
        "data: " +
        JSON.stringify({
          id: "chatcmpl-fixture",
          created: 100,
          model: req.model,
          object: "chat.completion.chunk",
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        "\n\n";
      return new Response(
        chunk(delta) +
          chunk({}, turns === 1 ? "tool_calls" : "stop") +
          "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } },
      );
    },
  });
  const plan = await suggest(
    { text: "Run tomorrow morning", park: input.park, useAI: true },
    forecast,
    { client },
  );
  assert.equal(plan.mode, "groq");
  assert.equal(plan.options[0].mean, 23);
  assert.equal(turns, 2);
});
import { weatherFeed } from "../public/weather.js";
test("a missing hourly weather sample stays missing, and parallel requests use one fetch", async () => {
  let requests = 0;
  const weather = weatherFeed(async (url) => {
    requests++;
    const d = url.searchParams.get("start_date");
    return Response.json(
      parks.map(() => ({
        hourly: {
          time: [d + "T00:00", d + "T02:00", d + "T03:00"],
          precipitation_probability: [70, 10, 105],
          temperature_2m: [20, 21, 22],
        },
      })),
    );
  });
  const [first, second] = await Promise.all([weather(), weather()]);
  assert.equal(requests, 1);
  assert.equal(first, second);
  assert.deepEqual(first.areas[0].rain.slice(0, 4), [70, null, 10, null]);
  assert.deepEqual(first.areas[0].temp.slice(0, 4), [20, null, 21, 22]);
});

test("rate-limited weather requests back off and expose only the upstream status", async () => {
  let calls = 0;
  const get = weatherFeed(async () => {
    calls++;
    return new Response("provider detail", {
      status: 429,
      headers: { "Retry-After": "120" },
    });
  });
  await assert.rejects(get(), { upstreamStatus: 429, retrySeconds: 120 });
  await assert.rejects(get(), { upstreamStatus: 429 });
  assert.equal(calls, 1);
});
