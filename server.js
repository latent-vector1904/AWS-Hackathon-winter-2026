import { weatherFeed } from "./public/weather.js";
import { stationFeed } from "./stations.js";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import cedar from "@cedar-policy/cedar-wasm/nodejs";
import {
  parks,
  dayAt,
  forecastHours,
  currentMinute,
  estimate,
  rank,
  valid,
  litres,
  typicalEffort,
} from "./public/planner.js";
import { pathToFileURL } from "node:url";

const policies = {
  staticPolicies: readFileSync(
    new URL("./plans.cedar", import.meta.url),
    "utf8",
  ),
};
export function allowed(user, action, plan, key) {
  const resource = { type: "Plan", id: plan.id };
  const result = cedar.isAuthorized({
    principal: { type: "User", id: user },
    action: { type: "Action", id: action },
    resource,
    context: { validLink: Boolean(plan.token && key === plan.token) },
    policies,
    entities: [
      {
        uid: resource,
        attrs: { owner: { __entity: { type: "User", id: plan.owner } } },
        parents: [],
      },
    ],
  });
  return result.type === "success" && result.response.decision === "allow";
}
export function forecastURL(now) {
  const url = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
  url.search = new URLSearchParams({
    latitude: parks.map((p) => p[1]).join(","),
    longitude: parks.map((p) => p[2]).join(","),
    hourly: "pm2_5",
    timezone: "Asia/Kolkata",
    start_date: dayAt(0, now),
    end_date: dayAt(3, now),
  });
  return url;
}

// A rolling response may still start yesterday just after midnight IST.
// Match local timestamps instead of assuming the first entry is today's midnight.
export function alignForecast(rows, now) {
  if (!Array.isArray(rows) || rows.length !== parks.length)
    throw Error("Incomplete forecast");
  const hours = forecastHours(now);
  const areas = rows.map(({ latitude, longitude, hourly }) => {
    const byTime = new Map(
      hourly.time.map((time, i) => [time, hourly.pm2_5[i]]),
    );
    const values = hours.map((time) => {
      const value = byTime.get(time);
      return Number.isFinite(value) && value >= 0 ? value : null;
    });
    return { grid: latitude + "," + longitude, values };
  });
  if (
    !areas.some(({ values }) =>
      values.slice(0, 72).some((v, i) => v !== null && values[i + 1] !== null),
    )
  )
    throw Error("No usable forecast");
  return { day: dayAt(0, now), fetched: now, areas };
}

let cache, pending;
export async function forecast() {
  if (cache && cache.day === dayAt() && Date.now() - cache.fetched < 1800000)
    return cache;
  if (!pending)
    pending = fetch(forecastURL(Date.now()), {
      signal: AbortSignal.timeout(10000),
    })
      .then(async (r) => {
        if (!r.ok) throw Error("Forecast unavailable");
        cache = alignForecast(await r.json(), Date.now());
        return cache;
      })
      .finally(() => (pending = null));
  return pending;
}
const assets = {
  "/leaflet.js": ["node_modules/leaflet/dist/leaflet.js", "text/javascript"],
  "/leaflet.css": ["node_modules/leaflet/dist/leaflet.css", "text/css"],
  "/coverage.js": ["public/coverage.js", "text/javascript"],
  "/icon.svg": ["public/icon.svg", "image/svg+xml"],
  "/": ["public/index.html", "text/html"],
  "/app.js": ["public/app.js", "text/javascript"],
  "/weather.js": ["public/weather.js", "text/javascript"],
  "/planner.js": ["public/planner.js", "text/javascript"],
  "/style.css": ["public/style.css", "text/css"],
  "/park.svg": ["public/park.svg", "image/svg+xml"],
  "/icons.js": [
    "node_modules/lucide/dist/umd/lucide.min.js",
    "text/javascript",
  ],
  "/font.woff2": [
    "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
    "font/woff2",
  ],
};
export function app(
  // Keep existing installations on their original plan database.
  path = existsSync("vayu.sqlite") ? "vayu.sqlite" : "howa.sqlite",
  getForecast = forecast,
  getStations = stationFeed(),
  getWeather = weatherFeed(),
) {
  let lastAI = 0;
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,owner TEXT,token TEXT,data TEXT); CREATE INDEX IF NOT EXISTS byOwner ON plans(owner)",
  );
  const server = createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' https://api.open-meteo.com; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    );
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      const method = req.method;
      // Preserve ownership for returning browsers until their original cookie expires.
      const cookies = req.headers.cookie ?? "";
      let sid =
        cookies.match(/(?:^|; *)howa=([a-f0-9-]{36})(?:;|$)/)?.[1] ??
        cookies.match(/(?:^|; *)vayu=([a-f0-9-]{36})(?:;|$)/)?.[1];
      if (!sid) {
        sid = randomUUID();
        res.setHeader(
          "Set-Cookie",
          "howa=" +
            sid +
            "; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000" +
            (req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""),
        );
      }
      const owner = createHash("sha256").update(sid).digest("hex");
      if (method === "GET" && Object.hasOwn(assets, pathname)) {
        const [file, type] = assets[pathname];
        res.setHeader("Content-Type", type);
        return res.end(readFileSync(new URL(file, import.meta.url)));
      }
      if (method === "GET" && pathname === "/api/weather") {
        try {
          return send(200, await getWeather());
        } catch (error) {
          const reason = error.upstreamStatus
            ? "provider"
            : error.name === "TimeoutError"
              ? "timeout"
              : error instanceof TypeError
                ? "network"
                : "invalid-response";
          return send(503, {
            error: "Weather unavailable",
            reason,
            upstreamStatus: error.upstreamStatus,
          });
        }
      }
      if (method === "GET" && pathname === "/api/stations")
        return send(200, await getStations());
      if (method === "GET" && pathname === "/api/forecast")
        return send(200, await getForecast());
      if (
        method !== "GET" &&
        ((req.headers["x-howa"] !== "1" && req.headers["x-vayu"] !== "1") ||
          req.headers["sec-fetch-site"] === "cross-site")
      )
        return send(403, { error: "Request rejected" });
      if (pathname === "/api/assistant" && method === "GET")
        return send(200, { enabled: Boolean(process.env.GROQ_API_KEY) });
      if (pathname === "/api/assistant" && method === "POST") {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1600)
            return send(413, { error: "Shorten your question." });
        }
        const input = JSON.parse(body);
        if (!input || typeof input.text !== "string")
          return send(400, { error: "Enter a planning request." });
        if (input?.useAI === true) {
          if (!process.env.GROQ_API_KEY)
            return send(503, {
              error: "Cloud AI is not configured. Use local mode.",
            });
          if (Date.now() - lastAI < 6000)
            return send(429, {
              error: "Please wait a few seconds before trying again.",
            });
          lastAI = Date.now();
        }
        const { suggest } = await import("./assistant.js");
        const result = await suggest(input, getForecast);
        return result
          ? send(200, result)
          : send(400, {
              error: "Check the activity, duration and time range.",
            });
      }
      const present = (row) => ({
        ...JSON.parse(row.data),
        id: row.id,
        shared: !!row.token,
        ...(row.owner === owner ? { token: row.token } : {}),
      });
      if (pathname === "/api/plans") {
        if (method === "GET")
          return send(
            200,
            db
              .prepare("SELECT * FROM plans WHERE owner=? ORDER BY rowid DESC")
              .all(owner)
              .filter((row) => allowed(owner, "read", row))
              .map(present),
          );
        if (method === "POST") {
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 2048) return send(413, { error: "Too large" });
          }
          const { day, park, activity, from, to, duration, exact, effort } =
            JSON.parse(body);
          const p = {
            day,
            park,
            activity,
            from,
            to,
            duration,
            exact: exact === true,
            effort:
              typeof effort === "string" && Object.hasOwn(litres, effort)
                ? effort
                : typicalEffort[activity],
          };
          if (!valid(p))
            return send(400, { error: "Check your time range and day." });
          const data = await getForecast();
          const i = [0, 1, 2].findIndex((n) => dayAt(n) === day);
          const values = data.areas[
            parks.findIndex((a) => a[0] === park)
          ].values.slice(i * 24, i * 24 + 25);
          const earliest = i === 0 ? currentMinute() : 0;
          const best = p.exact
            ? from >= earliest && estimate(values, from, to)
            : rank(values, p, earliest)[0];
          if (!best || data.day !== dayAt())
            return send(409, { error: "Refresh to get the latest forecast." });
          const id = randomUUID();
          const record = { ...p, ...best, fetched: data.fetched };
          db.prepare("INSERT INTO plans VALUES(?,?,NULL,?)").run(
            id,
            owner,
            JSON.stringify(record),
          );
          return send(201, { id, ...record, shared: false });
        }
      }
      const match = pathname.match(
        /^\/api\/plans\/([a-f0-9-]{36})(?:\/(share|revoke))?$/,
      );
      if (match) {
        const [, id, op] = match;
        const action = op
          ? method === "POST" && op
          : { GET: "read", DELETE: "delete" }[method];
        const row = db.prepare("SELECT * FROM plans WHERE id=?").get(id);
        if (
          !row ||
          !action ||
          !allowed(owner, action, row, req.headers["x-plan-key"])
        )
          return send(403, {
            error: "Private or expired plan link.",
            policy: "Cedar",
            decision: "deny",
          });
        res.setHeader("X-Cedar-Decision", "allow");
        if (op) {
          row.token = op === "share" ? randomUUID() : null;
          db.prepare("UPDATE plans SET token=? WHERE id=?").run(row.token, id);
        }
        if (action === "delete")
          db.prepare("DELETE FROM plans WHERE id=?").run(id);
        return send(200, present(row));
      }
      send(404, { error: "Unknown route" });
    } catch (e) {
      send(e instanceof SyntaxError ? 400 : 503, {
        error: "Could not complete the request. Please retry.",
      });
    }
  });
  server.on("close", () => db.close());
  return server;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  app(process.env.DB_PATH).listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () => console.log("HOWA running on port " + (process.env.PORT || 3000)),
  );
