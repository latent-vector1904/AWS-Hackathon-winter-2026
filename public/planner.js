export const parks = [
  ["Lodhi Garden", 28.5931, 77.2197],
  ["Nehru Park", 28.5904, 77.1937],
  ["India Gate lawns", 28.6129, 77.2295],
  ["Sanjay Van", 28.529, 77.18],
  ["Nehru Stadium, Gurugram", 28.466, 77.03],
  ["Noida Stadium", 28.586, 77.343],
  ["Leisure Valley Park", 28.47, 77.066],
  ["Swarna Jayanti Park", 28.643, 77.366],
];
export const activities = ["Walk", "Run", "Cycle", "Cricket"];
export const durations = [30, 60, 90, 120];
export const dayAt = (offset = 0, now = Date.now()) =>
  new Date(now + 19800000 + offset * 86400000).toISOString().slice(0, 10);

export function forecastHours(now) {
  return Array.from(
    { length: 96 },
    (_, i) =>
      dayAt(Math.floor(i / 24), now) +
      "T" +
      String(i % 24).padStart(2, "0") +
      ":00",
  );
}
export function currentMinute(now = Date.now()) {
  const d = new Date(now + 19800000);
  return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
}
export function valid(p) {
  return (
    p &&
    parks.some(([name]) => name === p.park) &&
    activities.includes(p.activity) &&
    (p.exact
      ? p.duration === p.to - p.from && p.duration > 0
      : durations.includes(p.duration)) &&
    [0, 1, 2].some((i) => dayAt(i) === p.day) &&
    [p.from, p.to].every(
      (n) =>
        Number.isInteger(n) &&
        n >= 0 &&
        n <= 1440 &&
        n % (p.exact ? 15 : 30) === 0,
    ) &&
    p.from + p.duration <= p.to
  );
}
// Integrate a piecewise-linear concentration curve, splitting at hour boundaries.
export function estimate(values, start, end) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    end <= start
  )
    return null;
  let exposure = 0;
  for (let t = start; t < end;) {
    const i = Math.floor(t / 60),
      a = values[i],
      b = values[i + 1];
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0)
      return null;
    const next = Math.min(end, (i + 1) * 60);
    const midFraction = (t + next - 120 * i) / 120;
    exposure += ((a + (b - a) * midFraction) * (next - t)) / 60;
    t = next;
  }
  return { start, mean: (exposure * 60) / (end - start), exposure };
}
export function rank(values, { from, to, duration }, earliest = 0) {
  const slots = [];
  for (
    let start = Math.max(from, Math.ceil(earliest / 30) * 30);
    start + duration <= to;
    start += 30
  ) {
    const slot = estimate(values, start, start + duration);
    if (slot) slots.push({ start, mean: slot.mean });
  }
  return slots.sort((a, b) => a.mean - b.mean || a.start - b.start);
}
export function compare(a, b) {
  if (!a || !b) return "missing";
  if (a.grid === b.grid || a.values.every((v, i) => v === b.values[i]))
    return "shared";
  if (!a.best || !b.best) return "missing";
  return a.best.mean.toFixed(1) === b.best.mean.toFixed(1)
    ? "equal"
    : "different";
}

// Keep the lowest mean first, then the next lowest that fits without overlap.
export function topWindows(slots, duration, distinct = true) {
  const picks = [];
  for (const slot of slots) {
    if (
      !distinct ||
      picks.every((x) => Math.abs(x.start - slot.start) >= duration)
    )
      picks.push(slot);
    if (picks.length === 3) break;
  }
  return picks;
}

// EPA Exposure Factors Handbook, highlights chapter 6, table 6-2.
// Illustrative group means in litres per minute, both sexes combined.
export const exampleRates = {
  "21–30": { Light: 12, Moderate: 26, High: 50 },
  "31–40": { Light: 12, Moderate: 27, High: 49 },
  "41–50": { Light: 13, Moderate: 28, High: 52 },
  "51–60": { Light: 13, Moderate: 29, High: 53 },
  "61–70": { Light: 12, Moderate: 26, High: 47 },
  "71–80": { Light: 12, Moderate: 25, High: 47 },
  "81+": { Light: 12, Moderate: 25, High: 48 },
};
export const litres = exampleRates["21–30"];
export const typicalEffort = {
  Walk: "Light",
  Run: "High",
  Cycle: "Moderate",
  Cricket: "Moderate",
};
export function inhaled(mean, minutes, effort, rates = litres) {
  return (mean * minutes * rates[effort]) / 1000;
}

export function rainRisk(probabilities, start, duration) {
  if (!probabilities) return null;
  // Open-Meteo labels precipitation probability by the end of the preceding hour.
  let peak = 0;
  for (
    let i = Math.floor(start / 60) + 1;
    i <= Math.ceil((start + duration) / 60);
    i++
  ) {
    const probability = probabilities[i];
    if (!Number.isFinite(probability) || probability < 0 || probability > 100)
      return null;
    peak = Math.max(peak, probability);
  }
  return peak;
}
export function weatherOrder(slots, rain, duration, preferDry) {
  if (!preferDry || !rain) return slots;
  const dry = (s) => {
    const risk = rainRisk(rain, s.start, duration);
    return risk !== null && risk < 40;
  };
  return [...slots.filter(dry), ...slots.filter((s) => !dry(s))];
}
