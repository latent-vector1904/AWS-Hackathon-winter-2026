import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rank,
  estimate,
  compare,
  parks,
  dayAt,
  currentMinute,
} from "../public/planner.js";
import { app, allowed } from "../server.js";

test("IST boundaries do not depend on server time zone", () => {
  const t = Date.parse("2026-12-18T18:30:00Z");
  assert.equal(dayAt(0, t), "2026-12-19");
  assert.equal(currentMinute(t), 0);
  assert.equal(dayAt(1, t - 1), "2026-12-19");
});
test("90 minute integration and half-hour starts", () => {
  const slots = rank([30, 10, 20], { from: 0, to: 120, duration: 90 });
  assert.equal(slots.length, 2);
  assert.deepEqual(slots[0], { start: 30, mean: 15 });
  assert.equal(slots[1].mean, 17.5);
});
test("invalid, past, and incomplete slots never win", () => {
  const p = { from: 0, to: 180, duration: 60 };
  assert.deepEqual(rank([0, 0, 20, 20], p, 91), [{ start: 120, mean: 20 }]);
  assert.deepEqual(rank([10, null, 0, 10], p), [{ start: 120, mean: 5 }]);
  assert.deepEqual(rank([0, 0], { ...p, to: 30 }), []);
  assert.deepEqual(rank([0, 0, 0, 0], p, 121), []);
});
test("shared grids and matching series cannot establish a winner", () => {
  const a = { values: [0, 5], grid: "x", best: { mean: 2.5 } };
  assert.equal(compare(a, { ...a, grid: "y" }), "shared");
  assert.equal(compare(a, { ...a, values: [3, 8] }), "shared");
  assert.equal(compare(a, null), "missing");
});
test("Cedar enforces owner and read-only capabilities", () => {
  const row = { id: "1", owner: "me", token: "t" };
  for (const action of ["share", "revoke", "delete", "read"]) {
    assert.equal(allowed("me", action, row), true);
    assert.equal(allowed("other", action, row, "t"), action === "read");
    assert.equal(allowed("other", action, row, "x"), false);
  }
  assert.equal(allowed("other", "read", { ...row, token: null }), false);
  assert.equal(allowed("me", "unknown", row), false);
});
test("HTTP saved plans use recalculated forecasts, private listing and revocable shares", async (t) => {
  const server = app(":memory:", async () => ({
    day: dayAt(),
    fetched: Date.now(),
    areas: [{ values: Array(96).fill(10) }],
  }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/plans";
  const api = (route = "", method = "GET", cookie = "", key = "", body) =>
    fetch(url + route, {
      method,
      headers: { cookie, "x-howa": "1", "x-plan-key": key },
      body: JSON.stringify(body),
    });
  const p = {
    day: dayAt(1),
    park: parks[0][0],
    from: 360,
    to: 720,
    activity: "Walk",
    duration: 60,
    mean: 1000,
  };
  assert.equal(
    (await api("", "POST", "", "", { ...p, duration: -1 })).status,
    400,
  );
  const r = await api("", "POST", "", "", p);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.match(cookie, /^howa=/);
  const legacyCookie = cookie.replace(/^howa=/, "vayu=");
  const plan = await r.json();
  assert.equal(plan.mean, 10);
  const path = "/" + plan.id;
  assert.equal((await api(path)).status, 403);
  assert.equal((await api(path, "GET", legacyCookie)).status, 200);
  assert.deepEqual(await (await api()).json(), []);
  assert.equal((await (await api("", "GET", cookie)).json()).length, 1);
  const { token } = await (await api(path + "/share", "POST", cookie)).json();
  assert.ok(token);
  const shared = await api(path, "GET", "", token);
  assert.equal(shared.headers.get("x-cedar-decision"), "allow");
  assert.equal((await shared.json()).token, undefined);
  assert.equal((await api(path, "DELETE", "", token)).status, 403);
  assert.equal((await api(path + "/revoke", "POST", cookie)).status, 200);
  assert.equal((await api(path, "GET", "", token)).status, 403);
  assert.equal((await api(path, "DELETE", cookie)).status, 200);
  assert.equal((await api(path, "GET", cookie)).status, 403);
});

test("exposure integrates quarter-hour endpoints across changing hourly values", () => {
  assert.deepEqual(estimate([40, 40], 15, 45), {
    start: 15,
    mean: 40,
    exposure: 20,
  });
  assert.deepEqual(estimate([0, 60, 0], 45, 75), {
    start: 45,
    mean: 52.5,
    exposure: 26.25,
  });
  assert.equal(estimate(Array(25).fill(1), 0, 1440).exposure, 24);
  for (const [a, b] of [
    [20, 20],
    [60, 10],
    [-1, 30],
    [0, 1441],
    [0, 90],
  ])
    assert.equal(estimate([10, 20, null], a, b), null);
});
test("top three ranks use chronological tie breaks and honor constrained availability", () => {
  const p = { duration: 60, from: 0, to: 180 };
  assert.deepEqual(
    rank([30, 10, 10, 30], p)
      .slice(0, 3)
      .map((s) => s.start),
    [60, 30, 90],
  );
  assert.equal(rank([30, 10, 10, 30], p, 90).length, 2);
});
test("save a custom window exactly and compute its metrics on the server", async (t) => {
  const server = app(":memory:", async () => ({
    day: dayAt(),
    fetched: Date.now(),
    areas: [{ values: Array(96).fill(40) }],
  }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const save = (extra) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/plans", {
      method: "POST",
      headers: { "x-howa": "1" },
      body: JSON.stringify({
        park: parks[0][0],
        day: dayAt(1),
        activity: "Run",
        from: 435,
        to: 480,
        duration: 45,
        exact: true,
        mean: 4,
        exposure: 3,
        ...extra,
      }),
    });
  const saved = await (await save({})).json();
  assert.equal(saved.start, 435);
  assert.equal(saved.duration, 45);
  assert.equal(saved.mean, 40);
  assert.equal(saved.exposure, 30);
  assert.equal((await save({ duration: 60 })).status, 400);
  assert.equal((await save({ from: 436, duration: 44 })).status, 400);
});
