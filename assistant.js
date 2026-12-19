import { tool, Agent } from "@strands-agents/sdk";
import { OpenAIModel } from "@strands-agents/sdk/models/openai";
import { z } from "zod";
import {
  activities,
  parks,
  durations,
  dayAt,
  currentMinute,
  rank,
  topWindows,
} from "./public/planner.js";
const schema = z
  .object({
    activity: z.enum(activities),
    park: z.enum(parks.map((p) => p[0])),
    offset: z.number().int().min(0).max(2),
    duration: z.literal(durations),
    from: z.number().int().min(0).max(1410).multipleOf(30),
    to: z.number().int().min(30).max(1440).multipleOf(30),
  })
  .strict();
const aliases = [
  /lodhi|lodi|लोधी/,
  /nehru park|नेहरू पार्क/,
  /india gate|इंडिया गेट/,
  /sanjay van|संजय वन/,
  /nehru stadium|नेहरू स्टेडियम/,
  /noida|नोएडा/,
  /leisure valley|लेज़र वैली/,
  /swarna|स्वर्ण/,
];
function clockValue(h, m, part) {
  let n = Number(h);
  if (n > 23 || (part && (!n || n > 12))) return NaN;
  if (part) n = (n % 12) + (part === "pm" ? 12 : 0);
  return n * 60 + Number(m || 0);
}
export function interpret(text, park) {
  const q = text
    .toLowerCase()
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 2406))
    .replace(/(\d)\s*बजे/g, "$1");
  const activity = [
    /walk|सैर|टहल|पैदल/,
    /run|jog|दौड़/,
    /cycl|bike|साइकिल/,
    /cricket|क्रिकेट/,
  ].findIndex((re) => re.test(q));
  if (activity < 0) return null;
  const place = aliases.findIndex((re) => re.test(q));
  const minutes = q.match(/(\d+)\s*(?:min|मिनट)/);
  const hours = q.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|घंट)/);
  if (minutes && hours) return null;
  const duration = minutes ? +minutes[1] : hours ? +hours[1] * 60 : 60;
  let [from, to] = /morning|सुबह|subah/.test(q)
    ? [360, 720]
    : /evening|शाम|shaam/.test(q)
      ? [960, 1200]
      : /afternoon|दोपहर/.test(q)
        ? [720, 1020]
        : [360, 1080];
  const range = q.match(
    /(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:to|and|से|se|[-–])\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?/,
  );
  if (range) {
    const [, h, m, a, k, n, b] = range;
    if (+m >= 60 || +n >= 60) return null;
    const defaultPart = from === 960 ? "pm" : undefined;
    from = clockValue(h, m, a || (+h < +k ? b : undefined) || defaultPart);
    to = clockValue(k, n, b || defaultPart);
  }
  if (!range && /\d\s*(?:am|pm)\b|\d:\d|बजे/.test(text.toLowerCase()))
    return null;
  const offset = /परसों|day after tomorrow/.test(q)
    ? 2
    : /today|आज|aaj/.test(q)
      ? 0
      : 1;
  return {
    activity: activities[activity],
    park: parks[place]?.[0] ?? park,
    from,
    to,
    duration,
    offset,
  };
}
export async function suggest(
  { text, park, useAI },
  getForecast,
  { key = process.env.GROQ_API_KEY, client } = {},
) {
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 260 ||
    !parks.some((a) => a[0] === park)
  )
    return null;
  let result;
  const planner = tool({
    name: "plan_windows",
    description:
      "Find up to three distinct lowest-PM2.5 time windows in IST. Offsets today=0, tomorrow=1, day after tomorrow=2. Times are minutes past midnight.",
    inputSchema: schema,
    callback: async (input) => {
      if (result) return result;
      const p = schema.parse(input);
      if (p.from + p.duration > p.to) throw Error("Time range too short");
      const data = await getForecast();
      if (dayAt() !== data.day) throw Error("Forecast needs refresh");
      const values = data.areas[
        parks.findIndex((a) => a[0] === p.park)
      ].values.slice(24 * p.offset, 24 * p.offset + 25);
      const options = topWindows(
        rank(values, p, p.offset === 0 ? currentMinute() : 0),
        p.duration,
      );
      result = { ...p, day: dayAt(p.offset), options };
      return result;
    },
  });
  if (useAI === true) {
    if (!key && !client) return null;
    const model = new OpenAIModel({
      api: "chat",
      modelId: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      temperature: 0,
      maxTokens: 300,
      params: { stream_options: null },
      ...(client
        ? { client }
        : {
            apiKey: key,
            clientConfig: {
              baseURL: "https://api.groq.com/openai/v1",
              maxRetries: 0,
              timeout: 9500,
            },
          }),
    });
    const agent = new Agent({
      model,
      tools: [planner],
      printer: false,
      retryStrategy: null,
      systemPrompt:
        "Parse an English, Hindi or Hinglish outdoor schedule. Call plan_windows once. Use only supported locations, half hour boundaries, and durations 30, 60, 90, 120. Default to " +
        park +
        ", tomorrow, 60 minutes, 06:00-18:00 if omitted. Return without a tool call if invalid, unsupported or unrelated. Never give health advice. After the tool, stop.",
    });
    try {
      await agent.invoke(text, {
        cancelSignal: AbortSignal.timeout(14000),
        limits: { turns: 2 },
      });
    } finally {
      await agent.shutdown();
    }
    return result ? { ...result, mode: "groq" } : null;
  }
  const parsed = schema.safeParse(interpret(text, park));
  if (
    !parsed.success ||
    parsed.data.from + parsed.data.duration > parsed.data.to
  )
    return null;
  return { ...(await planner.invoke(parsed.data)), mode: "rules" };
}
