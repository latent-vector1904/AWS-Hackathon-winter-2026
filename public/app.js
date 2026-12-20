import { weatherFeed } from "./weather.js";
import { nearby, freshness, evidence, contrast } from "./coverage.js";
import {
  parks,
  activities,
  durations,
  dayAt,
  currentMinute,
  rank,
  estimate,
  compare,
  topWindows,
  typicalEffort,
  litres,
  exampleRates,
  inhaled,
  rainRisk,
  weatherOrder,
} from "./planner.js";
const $ = (id) => document.getElementById(id);
const icon = (name) => '<i data-lucide="' + name + '"></i>';
const icons = () => window.lucide.createIcons();
const activityIcons = ["footprints", "person-standing", "bike", "volleyball"];
const clock = (m, styled = false) => {
  let h = Math.floor(m / 60) % 24,
    suffix = h >= 12 ? "PM" : "AM";
  return (
    (h % 12 || 12) +
    ":" +
    String(m % 60).padStart(2, "0") +
    " " +
    (styled ? "<span>" + suffix + "</span>" : suffix)
  );
};
const date = (day) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
const timeRange = (start, duration, style = false) =>
  clock(start, style) + " – " + clock(start + duration, style);
const stamp = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  });
const metric = (x) => x.toFixed(1) + " µg/m³";
let page = "planner",
  data,
  day = dayAt(1),
  duration = 60,
  activity = "Walk",
  selected,
  weather,
  plans = [],
  timer;
function notify(msg) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 3500);
}
async function request(path, method = "GET", body, key) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "X-HOWA": "1", ...(key ? { "X-Plan-Key": key } : {}) },
    body: body && JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
function dialog(html) {
  $("content").innerHTML = html;
  if (!$("modal").open) $("modal").showModal();
  icons();
}
document.querySelector(".close").onclick = () => $("modal").close();
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  icons();
}
theme(localStorage.theme === "dark");
$("theme").onclick = () => {
  localStorage.theme = document.documentElement.classList.contains("dark")
    ? "light"
    : "dark";
  theme(localStorage.theme === "dark");
};
$("place").innerHTML = parks
  .map(([name]) => "<option>" + name + "</option>")
  .join("");
for (const id of ["from", "to"]) {
  $(id).innerHTML = Array.from({ length: 48 }, (_, i) => {
    const m = (i + (id === "to" ? 1 : 0)) * 30;
    return (
      '<option value="' +
      m +
      '">' +
      (m === 1440 ? "Midnight" : clock(m)) +
      "</option>"
    );
  }).join("");
}
$("from").value = 360;
$("to").value = 1080;
function choices(id, items, active, labels, change) {
  $(id).innerHTML = items
    .map(
      (v, i) =>
        '<button type="button" aria-pressed="' +
        (v === active) +
        '" class="' +
        (v === active ? "on" : "") +
        '">' +
        labels[i] +
        "</button>",
    )
    .join("");
  Array.from($(id).children).forEach(
    (b, i) =>
      (b.onclick = () => {
        change(items[i]);
        for (const el of $(id).children) {
          el.classList.toggle("on", el === b);
          el.setAttribute("aria-pressed", el === b);
        }
        render();
      }),
  );
}
function activityControls() {
  choices(
    "activities",
    activities,
    activity,
    activities.map((a, i) => icon(activityIcons[i]) + a),
    (v) => {
      activity = v;
      $("effort").value = typicalEffort[v];
    },
  );
  choices(
    "durations",
    durations,
    duration,
    ["30 min", "1 hr", "1.5 hr", "2 hrs"],
    (v) => (duration = v),
  );
}
activityControls();
$("tryWalk").onclick = () => {
  choice = 0;
  activity = "Walk";
  $("effort").value = "Light";
  duration = 30;
  day = dayAt(1);
  $("place").value = "Lodhi Garden";
  $("from").value = 360;
  $("to").value = 600;
  activityControls();
  dates();
  go("planner");
  $("place").focus({ preventScroll: true });
};
function dates() {
  const dates = [0, 1, 2].map((i) => dayAt(i));
  if (!dates.includes(day)) day = dates[1];
  choices(
    "days",
    dates,
    day,
    ["Today", "Tomorrow", date(dates[2])],
    (v) => (day = v),
  );
}
dates();
for (const id of ["from", "to", "place", "distinct", "dry", "effort"])
  $(id).onchange = () => render();
const params = () => ({
  park: $("place").value,
  effort: $("effort").value,
  from: +$("from").value,
  to: +$("to").value,
  activity,
  duration,
  day,
});
function getArea(index) {
  // Resolve the selected date relative to the loaded series, even during rollover.
  const offset = (Date.parse(day) - Date.parse(data.day)) / 3600000;
  const area = data.areas[index],
    values = offset < 0 ? [] : area.values.slice(offset, offset + 25);
  const localWeather = weather?.day === data.day ? weather.areas[index] : null;
  const rain = localWeather?.rain.slice(offset, offset + 25);
  const temp = localWeather?.temp.slice(offset, offset + 25);
  const slots = weatherOrder(
    rank(values, params(), day === dayAt() ? currentMinute() : 0),
    rain,
    duration,
    $("dry").checked,
  );
  const picks = topWindows(slots, duration, $("distinct").checked);
  return { values, grid: area.grid, slots, picks, rain, temp, best: slots[0] };
}
const ranks = ["1st", "2nd", "3rd"];
const exposureText = (value) => value.toFixed(1) + " µg·h/m³";
let choice = 0,
  active,
  custom,
  lastSettings;
for (const id of ["customFrom", "customTo"]) {
  for (let i = 0; i < 96; i++) {
    const m = 15 * (i + (id === "customTo" ? 1 : 0));
    $(id).add(new Option(m === 1440 ? "Midnight" : clock(m), m));
  }
  $(id).onchange = () => {
    choice = "custom";
    render();
  };
}
$("customFrom").value = 420;
$("customTo").value = 480;
const slider = $("windowSlider");
function syncSlider(start, end) {
  const length = end - start;
  slider.disabled = length <= 0 || length === 1440;
  slider.max = length > 0 ? 1440 - length : 1440;
  slider.value = start;
  slider.style.setProperty(
    "--period",
    (Math.max(0, length) / 1440) * 100 + "%",
  );
  const label = length > 0 ? timeRange(start, length) : "Invalid window";
  $("sliderTimes").textContent = label;
  slider.setAttribute("aria-valuetext", label);
  $("shiftHint").textContent = slider.disabled
    ? "Adjust the start and end times to choose a movable window."
    : "Drag to shift this " + length + "-minute window in 15-minute steps.";
}
slider.oninput = () => {
  const length = +$("customTo").value - +$("customFrom").value;
  $("customFrom").value = slider.value;
  $("customTo").value = +slider.value + length;
  choice = "custom";
  render(true);
};
$("jumpCustom").onclick = () => {
  $("custom").scrollIntoView({ block: "center" });
  (slider.disabled ? $("customFrom") : slider).focus({ preventScroll: true });
};
$("useCustom").onclick = () => {
  choice = "custom";
  render();
  $("hero").scrollIntoView({ block: "start" });
  $("save").focus({ preventScroll: true });
};
function customWindow(values) {
  const start = +$("customFrom").value,
    end = +$("customTo").value;
  syncSlider(start, end);
  const result = estimate(values, start, end);
  const issue =
    end <= start
      ? "Choose an end time after the start time."
      : day === dayAt() && start < currentMinute()
        ? "Choose a future start time or a different day."
        : !result
          ? "The forecast is incomplete for this window."
          : "";
  $("customPlace").textContent = params().park + " · " + date(day) + " · IST";
  $("useCustom").disabled = !!issue;
  $("customResult").innerHTML = issue
    ? '<span role="alert">' + issue + "</span>"
    : "<div><small>Avg. PM2.5</small><strong>" +
      metric(result.mean) +
      "</strong></div><div><small>Exposure · " +
      (end - start) +
      " min</small><strong>" +
      exposureText(result.exposure) +
      "</strong></div>";
  return issue ? null : { ...result, duration: end - start };
}
function showZones(slots) {
  const focusIndex = [...$("zones").children].indexOf(document.activeElement);
  const top = selected.picks;
  $("zones").innerHTML = top
    .map(
      (s, i) =>
        '<button type="button" aria-pressed="' +
        (choice === i) +
        '"><span>' +
        ranks[i] +
        " best</span><b>" +
        timeRange(s.start, duration) +
        "</b><small>" +
        metric(s.mean) +
        "</small><small>" +
        exposureText((s.mean * duration) / 60) +
        " exposure</small></button>",
    )
    .join("");
  $("zoneNote").textContent = !top.length
    ? "No complete windows in this range."
    : ($("distinct").checked
        ? "Ranked without overlap. "
        : "Overlapping starts included. ") +
      ($("dry").checked && selected.rain
        ? "Windows below 40% rain chance first, then PM2.5. "
        : "Lowest average PM2.5 first. ") +
      (top.length < 3
        ? "Showing " +
          top.length +
          " available option" +
          (top.length === 1 ? "" : "s") +
          "."
        : "");
  Array.from($("zones").children).forEach(
    (b, i) =>
      (b.onclick = () => {
        choice = i;
        render();
      }),
  );
  if (focusIndex >= 0)
    $("zones").children[focusIndex]?.focus({ preventScroll: true });
}
function render(sliding = false) {
  $("forecastExplorer").hidden = page !== "compare" || !data;
  $("ask").hidden = page !== "planner";
  $("custom").hidden = page !== "planner" || !data;
  const planning = page === "planner" || page === "compare";
  $("days").hidden = $("coverage").hidden = !planning;
  $("status").hidden = !planning || !$("retry") || !!data;
  if (planning && !sliding) showCoverage();
  for (const name of ["planner", "compare", "saved", "guide"])
    $(name).hidden = name !== page;
  if (page === "guide") return;
  if (page === "saved") {
    saved();
    return;
  }
  $("results").hidden = !data;
  if (!data) return;
  const p = params();
  if (!sliding) {
    selected = getArea($("place").selectedIndex);
    if (!selected.rain?.some(Number.isFinite)) $("dry").checked = false;
  }
  const { best, slots } = selected;
  const settings = JSON.stringify([p, $("distinct").checked, $("dry").checked]);
  if (lastSettings !== settings) choice = 0;
  lastSettings = settings;
  custom = customWindow(selected.values);
  if (choice !== "custom" && !selected.picks[choice]) choice = 0;
  active =
    choice === "custom"
      ? custom
      : selected.picks[choice] && { ...selected.picks[choice], duration };
  if (sliding) {
    $("zones")
      .querySelector('[aria-pressed="true"]')
      ?.setAttribute("aria-pressed", "false");
    $("zoneNote").textContent = $("zoneNote").dataset.base;
  } else {
    showZones(slots);
    $("zoneNote").dataset.base = $("zoneNote").textContent;
  }
  const label =
    choice === "custom"
      ? "Custom window"
      : choice === 0
        ? "Best window"
        : ranks[choice] + " best window";
  $("activeLabel").textContent = $("bandLabel").textContent = active
    ? label
    : "No selection";
  const error =
    p.to - p.from < duration
      ? "Widen the time range to fit your activity."
      : !best
        ? "No complete window left. Choose another day or a later end time."
        : "";
  $("formError").textContent = error;
  $("formError").hidden = !error;
  $("save").hidden = !active;
  $("settings").querySelector(".primary").disabled = !!error;
  $("window").innerHTML = active
    ? timeRange(active.start, active.duration, true)
    : "No window available";
  if (!sliding)
    $("summary").innerHTML =
      icon(activityIcons[activities.indexOf(activity)]) +
      activity +
      " · " +
      p.park +
      " · " +
      date(day);
  $("stats").innerHTML = "";
  if (active) {
    $("stats").innerHTML =
      "<div><strong>" +
      active.mean.toFixed(1) +
      " <small>µg/m³</small></strong>Avg. PM2.5</div><div><strong>" +
      ((active.mean * active.duration) / 60).toFixed(1) +
      " <small>µg·h/m³</small></strong>Est. exposure · " +
      active.duration +
      " min</div>";
  }
  if (active && slots.length && active.duration === duration) {
    const average =
      slots.reduce((sum, slot) => sum + slot.mean, 0) / slots.length;
    const difference = average
      ? Math.round((active.mean / average - 1) * 100)
      : 0;
    if (difference)
      $("zoneNote").textContent +=
        " Selected PM2.5 is " +
        Math.abs(difference) +
        "% " +
        (difference < 0 ? "lower" : "higher") +
        " than the average of all time options.";
  }
  showActivity();
  $("refresh").textContent = "Fetched " + stamp(data.fetched);
  if (page === "compare") comparison();
  else chart();
  if (!sliding) icons();
}
function showActivity() {
  const effort = $("effort").value;
  const hasRain = selected.rain?.some(Number.isFinite);
  $("dry").disabled = !hasRain;
  const r = active
    ? rainRisk(selected.rain, active.start, active.duration)
    : null;
  const temp = active ? selected.temp?.[Math.floor(active.start / 60)] : null;
  $("weatherStatus").textContent =
    weather === undefined
      ? "Checking weather…"
      : !hasRain
        ? "Weather unavailable · PM2.5 only"
        : !active
          ? "Choose a time for weather"
          : r === null
            ? "No weather for this window"
            : (Number.isFinite(temp)
                ? Math.round(temp) + "°C near start · "
                : "") +
              r +
              "% peak hourly rain chance";
  $("activityEstimate").innerHTML = active
    ? "<div><b>" +
      effort +
      " effort · " +
      litres[effort] +
      " L/min</b><br><small>Example for adults aged 21–30</small></div><div><b>" +
      inhaled(active.mean, active.duration, effort).toFixed(1) +
      ' µg</b><br><small>Modelled inhaled PM2.5</small></div><button id="whyEffort" class="text">How is this calculated?</button>'
    : "";
  if (active)
    $("whyEffort").onclick = () =>
      dialog(
        "<h2>Activity estimate</h2><p>For " +
          active.duration +
          " minutes at " +
          litres[effort] +
          " L/min, the assumed air volume is " +
          ((active.duration * litres[effort]) / 1000).toFixed(2) +
          " m³. We multiply it by the average forecast concentration to estimate the mass entering the airways.</p><p>The light, moderate and high settings use population averages of 12, 26 and 50 L/min for ages 21–30. These examples cannot predict your breathing rate or how much stays in your lungs. Adjust effort for your pace.</p>" +
          '<table class="rates"><caption>' +
          effort +
          " effort · " +
          active.duration +
          " minutes at " +
          metric(active.mean) +
          "</caption><thead><tr><th>Age (years)</th><th>Air (L/min)</th><th>PM2.5 (µg)</th></tr></thead><tbody>" +
          Object.entries(exampleRates)
            .map(
              ([ages, rates]) =>
                '<tr><th scope="row">' +
                ages +
                "</th><td>" +
                rates[effort] +
                "</td><td>" +
                inhaled(active.mean, active.duration, effort, rates).toFixed(
                  1,
                ) +
                "</td></tr>",
            )
            .join("") +
          '</tbody></table><p>These are examples for the same outdoor conditions. The table does not measure health risk.</p><a href="https://www.epa.gov/sites/default/files/2015-06/documents/efh_highlights_chap6.pdf">EPA inhalation rates · Table 6-2 ↗</a>',
      );
}
function chart() {
  const el = $("plot"),
    w = el.clientWidth,
    h = el.clientHeight;
  if (!selected || !w) return;
  const { values } = selected;
  const highlighted = active;
  const start = Math.max(
    0,
    Math.min(
      5,
      Math.floor(Math.min(+$("from").value, active?.start ?? 1440) / 60) - 1,
    ),
  );
  const end = Math.min(
    24,
    Math.max(
      21,
      Math.ceil(
        Math.max(+$("to").value, active ? active.start + active.duration : 0) /
          60,
      ) + 1,
    ),
  );
  const step = Math.max(
    1,
    Math.ceil(
      Math.max(0, ...values.slice(start, end + 1).filter(Number.isFinite)) / 40,
    ) * 10,
  );
  const x = (t) => 38 + ((w - 54) * (t - start)) / (end - start),
    y = (v) => h - 29 - ((h - 49) * v) / (4 * step);
  let lines = "",
    curve = "",
    area = "",
    prev;
  for (let i = 0; i <= 4; i++) {
    const v = i * step;
    lines +=
      '<path d="M38 ' +
      y(v) +
      "H" +
      (w - 16) +
      '" stroke="var(--edge)" stroke-dasharray="4 4"/><text x="28" y="' +
      (y(v) + 4) +
      '" text-anchor="end">' +
      v +
      "</text>";
  }
  for (let t = start; t <= end; t++) {
    const v = values[t];
    if ((t - start) % (w < 495 ? 4 : 2) === 0)
      lines +=
        '<text text-anchor="middle" x="' +
        x(t) +
        '" y="' +
        (h - 4) +
        '">' +
        (t % 12 || 12) +
        (t >= 12 && t !== 24 ? " PM" : " AM") +
        "</text>";
    if (!Number.isFinite(v)) {
      prev = null;
      continue;
    }
    curve += (prev ? "L" : "M") + x(t) + " " + y(v);
    if (prev)
      area +=
        "M" +
        x(t - 1) +
        " " +
        y(0) +
        "V" +
        y(prev.v) +
        "L" +
        x(t) +
        " " +
        y(v) +
        "V" +
        y(0) +
        "Z";
    prev = { v };
  }
  let band = "";
  if (highlighted) {
    const a = x(highlighted.start / 60),
      b = x((highlighted.start + highlighted.duration) / 60);
    const midpoint = (highlighted.start + highlighted.duration / 2) / 60;
    const hour = Math.floor(midpoint);
    const point =
      values[hour] + (values[hour + 1] - values[hour]) * (midpoint - hour);
    band =
      '<rect x="' +
      a +
      '" y="10" width="' +
      (b - a) +
      '" height="' +
      (h - 39) +
      '" rx="4" fill="var(--accent)" opacity=".15"/><path d="M' +
      a +
      " 10V" +
      y(0) +
      "M" +
      b +
      " 10V" +
      y(0) +
      '" stroke="var(--accent)" stroke-dasharray="4 3"/><circle cx="' +
      (a + b) / 2 +
      '" cy="' +
      y(point) +
      '" r="5.5" fill="var(--teal)" stroke="var(--card)" stroke-width="2.5"/>';
  }
  el.innerHTML =
    '<svg width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".015"/></linearGradient></defs>' +
    lines +
    '<path d="' +
    area +
    '" fill="url(#shade)"/><path d="' +
    curve +
    '" stroke="var(--accent)" fill="none" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
    band +
    '<path id="cursor" stroke="var(--muted)" stroke-dasharray="3 2"/></svg><div id="tip" role="status" hidden></div>';
  let hour = start;
  function inspect(t) {
    hour = Math.max(start, Math.min(end, t));
    $("cursor").setAttribute("d", "M" + x(hour) + " 12V" + y(0));
    const tip = $("tip");
    tip.textContent =
      clock(hour * 60) +
      " · " +
      (Number.isFinite(values[hour]) ? metric(values[hour]) : "Unavailable");
    tip.hidden = false;
    tip.style.left =
      Math.max(
        0,
        Math.min(w - tip.offsetWidth, x(hour) - tip.offsetWidth / 2),
      ) + "px";
  }
  el.onpointermove = (e) =>
    inspect(
      Math.round(
        start +
          ((e.clientX - el.getBoundingClientRect().left - 38) * (end - start)) /
            (w - 54),
      ),
    );
  el.onpointerdown = el.onpointermove;
  el.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      inspect(hour + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  el.onblur = el.onpointerleave = () => {
    $("tip").hidden = true;
    $("cursor").setAttribute("d", "");
  };
}
new ResizeObserver(chart).observe($("plot"));
$("source").onclick = () =>
  dialog(
    "<h2>Forecast details</h2><p>Open-Meteo supplied the CAMS regional PM2.5 forecast, fetched " +
      stamp(data.fetched) +
      " IST on " +
      date(data.day) +
      '. The global model uses a roughly 45 km grid. These are forecasts, not park sensors.</p><p>HOWA checks starts every 30 minutes and averages the forecast over the entire activity, interpolating between hours. The planner can skip overlaps and prefer lower rain probabilities before comparing PM2.5. When averages tie, earlier starts come first. You can also choose a custom range in 15-minute steps across the selected day.</p><p>Effort sets an example breathing rate. This is an illustrative estimate, not a measurement of your personal dose. Lower pollution can still be hazardous.</p><a href="https://open-meteo.com/en/docs/air-quality-api">View data source ↗</a>',
  );
$("settings").onsubmit = (e) => {
  e.preventDefault();
  if (!selected?.best) return;
  dialog(
    "<h2>Time options</h2><p>" +
      params().park +
      " · " +
      date(day) +
      " · " +
      duration +
      " min<br>All start times, including overlaps. Your weather preference applies.</p>" +
      selected.slots
        .map(
          (s) =>
            '<div class="row option"><b>' +
            timeRange(s.start, duration) +
            "</b><span>" +
            metric(s.mean) +
            "<br>" +
            exposureText((s.mean * duration) / 60) +
            "</span></div>",
        )
        .join(""),
  );
};
function comparison() {
  drawForecast();
  const p = params();
  $("comparison").innerHTML =
    "<h2>" +
    activity +
    " · " +
    duration +
    " min · " +
    date(day) +
    "</h2><p>" +
    clock(p.from) +
    " – " +
    clock(p.to) +
    " IST. Compare regional estimates with " +
    p.park +
    ($("dry").checked
      ? ". Windows below 40% rain chance come first where weather is available."
      : ".") +
    " The regional model covers roughly 45 km. Small differences cannot reliably distinguish individual parks.</p>" +
    '<div id="decision" class="decision" aria-live="polite"></div><details class="evidenceRules"><summary>How we compare monitors</summary><p>We look for a reading within 3 km and 2 hours. We compare distinct stations sampled within an hour of each other. If nearby readings differ by more than both 10 µg/m³ and 25% of the lower value, we flag disagreement. These are planning rules, not validated accuracy limits. They describe recent measurements only.</p></details>' +
    parks
      .map(([name], i) => {
        const a = getArea(i),
          b = a.best;
        const relation = {
          missing: "No comparison",
          shared: "Shared forecast area",
          equal: "Equal estimate",
          different: "Regional estimate",
        }[compare(selected, a)];
        const tied =
          selected.best &&
          b &&
          selected.best.start === b.start &&
          selected.best.mean.toFixed(1) === b.mean.toFixed(1);
        return (
          '<div class="line"><strong>' +
          name +
          '<small class="monitor" data-park="' +
          i +
          '"></small></strong><div><small>Best window</small>' +
          (b ? timeRange(b.start, duration) : "None available") +
          "</div><div><small>Avg. PM2.5</small>" +
          (b ? metric(b.mean) : "—") +
          "</div><div><small>Data coverage</small>" +
          (name === p.park
            ? "Selected park"
            : tied
              ? "Tied with selection"
              : relation) +
          '</div><button class="text" data-index="' +
          i +
          '">Plan here ' +
          icon("arrow-right") +
          "</button><div class='monitor-detail'></div></div>"
        );
      })
      .join("");
  updateRows();
  $("comparison")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          $("place").selectedIndex = +b.dataset.index;
          go("planner");
        }),
    );
}
function go(name) {
  if (name === "guide") history.replaceState(null, "", "#how-it-works");
  else if (location.hash === "#how-it-works")
    history.replaceState(null, "", location.pathname + location.search);
  page = name;
  for (const b of document.querySelectorAll("nav button")) {
    b.classList.toggle("on", b.dataset.page === name);
    b.setAttribute("aria-pressed", b.dataset.page === name);
  }
  $("title").textContent = {
    planner: "Outdoor planner",
    compare: "Compare locations",
    saved: "Saved plans",
    guide: "What is HOWA?",
  }[name];
  $("sub").textContent = {
    guide:
      "HOWA finds a time for outdoor activities in Delhi NCR when air pollution is forecast to be lower.",
    planner: "Find the right time and place to play. Compare forecast PM2.5.",
    compare: "See how the same activity looks across Delhi NCR.",
    saved:
      "Forecast snapshots saved in this browser. Plans stay private until you share a link.",
  }[name];
  render();
  window.scrollTo(0, 0);
}
document
  .querySelectorAll("nav button")
  .forEach((b) => (b.onclick = () => go(b.dataset.page)));
$("save").onclick = async () => {
  $("save").disabled = true;
  try {
    if (!active) return;
    const plan = await request("plans", "POST", {
      ...params(),
      exact: true,
      from: active.start,
      to: active.start + active.duration,
      duration: active.duration,
    });
    plans.unshift(plan);
    notify("Saved to your plans");
  } catch (e) {
    notify(e.message);
  } finally {
    $("save").disabled = false;
  }
};
const details = (p) =>
  "<small>" +
  p.activity +
  " · " +
  date(p.day) +
  " · " +
  p.duration +
  " min</small><h2>" +
  p.park +
  "</h2><b>" +
  timeRange(p.start, p.duration) +
  " IST</b><p>" +
  metric(p.mean) +
  " average PM2.5<br>" +
  exposureText((p.mean * p.duration) / 60) +
  " estimated exposure<br>" +
  (p.effort
    ? p.effort +
      " effort · " +
      inhaled(p.mean, p.duration, p.effort).toFixed(1) +
      " µg modelled intake (ages 21–30 example)<br>"
    : "") +
  "Forecast fetched " +
  date(dayAt(0, p.fetched)) +
  " at " +
  stamp(p.fetched) +
  " IST</p>";
async function saved() {
  try {
    plans = await request("plans");
    $("saved").innerHTML = plans.length
      ? plans
          .map(
            (p, i) =>
              '<article class="card plan">' +
              details(p) +
              '<div class="actions"><button class="outline" data-action="share" data-id="' +
              i +
              '">' +
              icon(p.shared ? "link" : "share-2") +
              (p.shared ? "Manage link" : "Share plan") +
              '</button><button class="outline" aria-label="Delete plan" data-action="delete" data-id="' +
              i +
              '">' +
              icon("trash-2") +
              "</button></div></article>",
          )
          .join("")
      : '<article class="card plan"><h2>No saved plans yet</h2><p>Use the bookmark on a recommended window to keep a copy.</p><button class="primary" id="back">Open planner</button></article>';
    if ($("back")) $("back").onclick = () => go("planner");
    icons();
  } catch (e) {
    $("saved").textContent = e.message;
  }
}
$("saved").onclick = (e) => {
  const b = e.target.closest("[data-id]");
  if (!b) return;
  const p = plans[b.dataset.id];
  if (b.dataset.action === "delete") {
    dialog(
      "<h2>Delete this plan?</h2><p>" +
        p.park +
        " · " +
        date(p.day) +
        '. Any existing link will stop working.</p><button class="primary" id="delete">Delete plan</button>',
    );
    $("delete").onclick = () => changePlan(p, "delete");
  } else share(p);
};
async function changePlan(p, action) {
  try {
    const result = await request(
      "plans/" + p.id + (action === "delete" ? "" : "/" + action),
      action === "delete" ? "DELETE" : "POST",
    );
    if (action === "share") share(result);
    else {
      $("modal").close();
      notify(action === "delete" ? "Plan deleted" : "Link revoked");
    }
    saved();
  } catch (e) {
    notify(e.message);
    $("modal").close();
  }
}
function share(p) {
  dialog(
    "<h2>Share plan</h2><p>Anyone with the link can view this location, time and forecast. Only your browser can change access or delete the plan.</p>" +
      (p.shared
        ? '<input readonly aria-label="Plan link" id="link"><div class="actions"><button class="primary" id="copy">Copy link</button><button class="outline" id="revoke">Revoke link</button></div>'
        : '<button class="primary" id="generate">Create read-only link</button>') +
      '<p class="lineage">' +
      icon("shield-check") +
      " Access enforced by Cedar</p>",
  );
  if (!p.shared) $("generate").onclick = () => changePlan(p, "share");
  else {
    $("link").value = location.origin + "/#plan/" + p.id + "/" + p.token;
    $("copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText($("link").value);
        $("copy").textContent = "Copied";
      } catch {
        $("link").select();
        $("copy").textContent = "Select & copy";
      }
    };
    $("revoke").onclick = () => changePlan(p, "revoke");
  }
}
async function openLink() {
  const m = location.hash.match(/^#plan\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/);
  if (!m) return;
  history.replaceState(null, "", "/");
  try {
    dialog(
      "<h2>Shared plan</h2>" +
        details(await request("plans/" + m[1], "GET", null, m[2])) +
        "<small>Read-only forecast snapshot · Cedar allowed access</small>",
    );
  } catch (e) {
    dialog('<h2>Plan unavailable</h2><p id="issue"></p>');
    $("issue").textContent =
      e.message === "Private or expired plan link."
        ? "Cedar denied access. This plan is private or the link has been revoked."
        : e.message;
  }
}
function followLink() {
  if (location.hash === "#how-it-works") go("guide");
  else openLink();
}
window.onhashchange = followLink;
async function load() {
  $("status").hidden = true;
  try {
    data = await request("forecast");
  } catch (error) {
    data = null;
    $("status").hidden = false;
    $("status").innerHTML =
      (error instanceof TypeError
        ? "Can’t reach the HOWA server. Check that it’s running."
        : "The forecast provider is unavailable. Try again in a moment.") +
      ' <button class="outline" id="retry">Retry</button>';
    $("retry").onclick = load;
    $("comparison").innerHTML = "";
    $("settings").querySelector(".primary").disabled = true;
    selected = null;
  }
  dates();
  render();
}
$("save").hidden = true;
$("settings").querySelector(".primary").disabled = true;
const directWeather = weatherFeed();
async function loadWeather() {
  try {
    const response = await fetch("/api/weather", {
      signal: AbortSignal.timeout(9500),
    });
    if (!response.ok) throw Error("Weather service unavailable");
    weather = await response.json();
  } catch {
    // Request only public park coordinates, without session cookies or user input.
    weather = await directWeather().catch(() => null);
  }
  $("dry").disabled = !weather;
  if (!weather) $("dry").checked = false;
  if (data && page !== "saved") render();
}
followLink();
load();
loadWeather();
setInterval(loadWeather, 1800000);
setInterval(() => {
  if (weather && weather.day !== dayAt()) loadWeather();
  if (!data || data.day !== dayAt() || Date.now() - data.fetched >= 1800000)
    load();
  else if (page !== "saved" && day === dayAt()) render();
}, 60000);

let stations,
  stationApi,
  map,
  layer,
  currentPark,
  tileProblem = false;
const km = (site) => site.km.toFixed(1) + " km";
function age(reading) {
  const min = Math.max(0, Math.floor((Date.now() - reading.at) / 60000));
  return min < 60
    ? min + " min ago"
    : min < 1440
      ? Math.floor(min / 60) + " hr ago"
      : Math.floor(min / 1440) + (min < 2880 ? " day ago" : " days ago");
}
function updateRows() {
  if (page !== "compare" || !$("decision") || !data) return;
  const evidenceList = parks.map((park) => evidence(park, stations));
  const index = $("place").selectedIndex;
  const reference = evidenceList[index];
  const rows = getArea(index);
  const count = evidenceList.filter((e) => e.usable).length;
  const matching = parks.filter((_, i) => {
    const best = getArea(i).best;
    return best && best.start === rows.best?.start;
  }).length;
  const comparable = evidenceList.filter(
    (e) =>
      e.usable &&
      reference.usable &&
      e.site.id !== reference.site.id &&
      Math.abs(e.site.reading.at - reference.site.reading.at) <= 3600000,
  ).length;
  $("decision").innerHTML =
    "<b>" +
    (rows.best
      ? matching +
        " of " +
        parks.length +
        " locations favour " +
        timeRange(rows.best.start, duration)
      : "No full window at the selected park") +
    "</b><div>" +
    (!stations
      ? "Checking local monitors…"
      : comparable
        ? count +
          " locations have recent nearby observations. Compare the monitor values below separately from the forecast."
        : "No reliable local comparison with " +
          parks[index][0] +
          ". " +
          (reference.usable
            ? "Other sites lack comparable readings."
            : reference.reason) +
          " Choose a convenient ground and compare times instead.") +
    "</div>";
  for (const el of document.querySelectorAll(".monitor")) {
    const i = +el.dataset.park;
    const e = evidenceList[i],
      s = e.site,
      r = s?.reading;
    el.textContent = stations
      ? e.level + " · " + (s ? km(s) + " to station" : "No station")
      : "Checking stations…";
    const detail = el.closest(".line").querySelector(".monitor-detail");
    if (!stations || !detail) continue;
    detail.replaceChildren();
    const name = document.createElement("span");
    name.textContent = r
      ? s.name +
        " · " +
        freshness(r) +
        " · " +
        metric(r.value) +
        " · " +
        date(dayAt(0, r.at)) +
        " " +
        stamp(r.at) +
        " IST (" +
        age(r) +
        ")"
      : "No usable reading";
    const reason = document.createElement("span");
    reason.textContent =
      e.reason +
      (i !== index && e.usable ? " " + contrast(reference, e) + "." : "");
    detail.append(name, reason);
  }
}
function showCoverage() {
  const park = parks[$("place").selectedIndex];
  if (!stations) return;
  if (!stations.length) {
    $("nearest").textContent =
      "Station data unavailable. Forecasts work independently.";
    $("coverageReason").textContent = "";
    $("toggleMap").disabled = true;
    toggleMap(false);
    return;
  }
  $("toggleMap").disabled = false;
  const sorted = nearby(park, stations);
  const first = sorted[0];
  const reading = first.reading;
  const label = reading
    ? freshness(reading) + " · " + age(reading)
    : "No reading";
  $("nearest").textContent =
    "Nearest tracked station · " +
    first.name +
    " · " +
    km(first) +
    " from " +
    park[0] +
    " · " +
    label;
  const e = evidence(park, stations);
  $("coverageReason").textContent =
    e.level +
    " · " +
    e.reason +
    (stationApi === false
      ? " Archive mode. Current station feed is not connected."
      : "") +
    (e.usable && first.id !== e.site.id
      ? " Using " + e.site.name + " for comparison."
      : "");
  const old = currentPark === park ? $("site").value : null;
  $("site").replaceChildren(
    ...sorted.map((s) => new Option(s.name + " · " + km(s), s.id)),
  );
  if (old && sorted.some((s) => String(s.id) === old)) $("site").value = old;
  const changed = currentPark !== park;
  currentPark = park;
  if (!$("mapPanel").hidden) drawMap(changed);
}
function toggleMap(open) {
  $("mapPanel").hidden = !open;
  $("toggleMap").setAttribute("aria-expanded", open);
  $("toggleMap").innerHTML =
    icon(open ? "chevron-up" : "map") + (open ? "Hide map" : "Station map");
  icons();
  if (open) drawMap(true);
}
$("toggleMap").onclick = () => toggleMap($("mapPanel").hidden);
$("site").onchange = () => drawMap(true);
function drawMap(focus) {
  const park = currentPark,
    center = park.slice(1);
  const sorted = nearby(park, stations);
  const s = sorted.find((site) => site.id === +$("site").value);
  const r = s.reading;
  $("reading").innerHTML =
    "<small>" +
    km(s) +
    " straight line from " +
    park[0] +
    "</small>" +
    (r
      ? "<h3>" +
        freshness(r) +
        " PM2.5</h3><strong>" +
        metric(r.value) +
        "</strong><div>" +
        date(dayAt(0, r.at)) +
        " · " +
        stamp(r.at) +
        " IST · " +
        age(r) +
        "</div>"
      : "<h3>No usable reading</h3>") +
    "<p>" +
    (r?.source === "archive"
      ? "This archived reading does not describe current conditions. "
      : r
        ? "Readings older than two hours are marked outdated. "
        : "") +
    "Station readings never change the regional time ranking.</p>" +
    '<small>Closest of seven tracked stations shown first. <a target="_blank" rel="noopener" href="https://explore.openaq.org/locations/' +
    s.id +
    '">CPCB via OpenAQ ↗</a>' +
    (r?.url ? ' · <a href="' + r.url + '">AWS archive</a>' : "") +
    "</small>";
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false, maxZoom: 17, minZoom: 9 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    })
      .on("tileerror", () => {
        tileProblem = true;
        $("mapNote").textContent =
          "Some map tiles could not load. Use the station menu for distances.";
      })
      .addTo(map);
    layer = L.layerGroup().addTo(map);
    new ResizeObserver(() => map.invalidateSize()).observe($("map"));
  }
  if (!tileProblem)
    $("mapNote").textContent =
      "Green marks your park. Select a blue station to inspect its reading.";
  map.invalidateSize();
  layer.clearLayers();
  const end = [s.lat, s.lon];
  if (focus)
    map.fitBounds([center, end], {
      padding: [44, 48],
      maxZoom: 14,
      animate: false,
    });
  L.polyline([center, end], {
    color: "#145966",
    weight: 2,
    dashArray: "6 5",
  }).addTo(layer);
  for (const site of sorted) {
    const active = site.id === s.id;
    L.circleMarker([site.lat, site.lon], {
      radius: active ? 9 : 6,
      fillColor: "#285aad",
      fillOpacity: 1,
      color: "white",
      weight: 2,
    })
      .bindTooltip(site.name, {
        permanent: active,
        direction: "top",
        offset: [0, -9],
      })
      .on("click", () => {
        $("site").value = String(site.id);
        drawMap(true);
      })
      .addTo(layer);
  }
  L.circleMarker(center, {
    radius: 9,
    fillColor: "#007b63",
    fillOpacity: 1,
    color: "white",
    weight: 2,
  })
    .bindTooltip(park[0], {
      permanent: true,
      direction: "bottom",
      offset: [0, 9],
    })
    .addTo(layer);
}
async function loadStations() {
  try {
    const result = await request("stations");
    stations = result.stations;
    stationApi = result.apiConfigured;
  } catch {
    stations = [];
  }
  showCoverage();
  updateRows();
}
loadStations();
setInterval(loadStations, 900000);
setInterval(() => {
  if (page === "saved" || page === "guide") return;
  showCoverage();
  updateRows();
}, 60000);

request("assistant")
  .then(({ enabled }) => ($("cloudOption").hidden = !enabled))
  .catch(() => {});
$("askForm")
  .querySelectorAll(".examples button")
  .forEach(
    (b) =>
      (b.onclick = () => {
        $("question").value = b.textContent.trim();
        $("answer").hidden = true;
        $("question").focus();
      }),
  );
$("question").oninput = () => ($("answer").hidden = true);
$("askForm").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("question").value.trim();
  const hi = /[ऀ-ॿ]/.test(text);
  $("answer").lang = hi ? "hi" : "en";
  const output = $("answer");
  output.hidden = false;
  output.textContent = hi ? "समय जाँच रहे हैं…" : "Checking the forecast…";
  $("askButton").disabled = true;
  try {
    const input = { text, park: params().park, useAI: $("cloud").checked };
    $("cloud").checked = false;
    const plan = await request("assistant", "POST", input);
    if (text !== $("question").value.trim()) return;
    if (!data) await load();
    if (!data) throw Error("Refresh the forecast before applying a plan.");
    const title = document.createElement("strong");
    const label = hi
      ? ["सैर", "दौड़", "साइकिल", "क्रिकेट"][activities.indexOf(plan.activity)]
      : plan.activity;
    title.textContent =
      label +
      " · " +
      plan.park +
      " · " +
      date(plan.day) +
      " · " +
      plan.duration +
      (hi ? " मिनट" : " min") +
      " · " +
      timeRange(plan.from, plan.to - plan.from) +
      " IST";
    output.replaceChildren(title);
    const list = document.createElement("ol");
    for (const option of plan.options) {
      const li = document.createElement("li");
      li.textContent =
        timeRange(option.start, plan.duration) + " · " + metric(option.mean);
      list.append(li);
    }
    if (!plan.options.length)
      list.textContent = hi
        ? "इस अवधि में कोई समय उपलब्ध नहीं है।"
        : "No complete windows. Try later hours or another day.";
    const source = document.createElement("small");
    source.textContent =
      (plan.mode === "groq"
        ? "Groq + AWS Strands"
        : "Local rules + AWS Strands") +
      (hi
        ? " · पीएम 2.5 के अनुसार अलग समय, बारिश का फ़िल्टर बंद।"
        : " · Separate windows ranked by PM2.5, rain preference off.");
    output.append(list, source);
    if (!plan.options.length) return;
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "outline";
    apply.textContent = hi ? "प्लानर में देखें" : "Apply to planner";
    apply.onclick = () => {
      if (plan.day !== dayAt(plan.offset))
        return notify("The day changed. Run your request again.");
      activity = plan.activity;
      duration = plan.duration;
      day = plan.day;
      choice = 0;
      $("place").value = plan.park;
      $("effort").value = typicalEffort[activity];
      $("from").value = plan.from;
      $("to").value = plan.to;
      $("distinct").checked = true;
      $("dry").checked = false;
      activityControls();
      dates();
      $("ask").open = false;
      render();
      $("hero").scrollIntoView({ block: "center" });
    };
    output.append(apply);
  } catch (error) {
    output.textContent = hi
      ? "समय नहीं मिला। उदाहरण चुनें या प्लानर का उपयोग करें।"
      : error.message + " Try an example or use the planner.";
  } finally {
    $("askButton").disabled = false;
  }
};

let parkMap,
  parkMarkers = [];
function drawForecast() {
  if (page !== "compare" || !data || !$("forecastExplorer").open) return;
  const hour = +$("forecastHour").value;
  const when = date(day) + " · " + clock(hour * 60) + " IST";
  $("hourLabel").textContent = when;
  $("forecastHour").setAttribute("aria-valuetext", when);
  if (!parkMap) {
    parkMap = L.map("parkMap", {
      scrollWheelZoom: false,
      minZoom: 8,
      maxZoom: 16,
      zoomSnap: 0.25,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
      .on("tileerror", () => {
        $("tileStatus").textContent =
          "Map tiles unavailable. Use the park list for the same hourly forecasts.";
      })
      .addTo(parkMap);
    parkMarkers = parks.map(([name, lat, lon], i) => {
      const choose = () => {
        $("place").selectedIndex = i;
        go("planner");
      };
      const button = document.createElement("button");
      button.type = "button";
      button.onclick = choose;
      button.innerHTML = "<span>" + name + "</span><b></b>";
      $("parkReadings").append(button);
      const marker = L.marker([lat, lon], {
        icon: L.divIcon({ className: "parkDot", iconSize: [16, 16] }),
        title: name,
      })
        .bindTooltip(name, { direction: "top" })
        .on("click", choose)
        .addTo(parkMap);
      button.onfocus = button.onmouseenter = () => marker.openTooltip();
      button.onblur = button.onmouseleave = () => marker.closeTooltip();
      return marker;
    });
    const fit = () => {
      if ($("parkMap").clientWidth)
        parkMap.invalidateSize().fitBounds(
          parks.map(([, lat, lon]) => [lat, lon]),
          { padding: [27, 32], animate: false },
        );
    };
    fit();
    new ResizeObserver(fit).observe($("parkMap"));
  }
  const series = parks.map((_, i) => getArea(i).values.slice(0, 24));
  const max = Math.max(
    1,
    Math.ceil(Math.max(...series.flat().filter(Number.isFinite))),
  );
  $("mapMax").textContent = max + " µg/m³";
  parkMarkers.forEach((marker, i) => {
    const value = series[i][hour];
    marker.getElement().style.backgroundColor = Number.isFinite(value)
      ? "color-mix(in srgb, #2865b1, #92204d " + (100 * value) / max + "%)"
      : "#777";
    const reading = Number.isFinite(value) ? metric(value) : "Unavailable";
    const label = parks[i][0] + " · " + reading;
    const button = $("parkReadings").children[i];
    button.querySelector("b").textContent = reading;
    button.classList.toggle("current", i === $("place").selectedIndex);
    marker.setTooltipContent(label);
    marker.getElement().setAttribute("aria-label", label);
    marker
      .getElement()
      .classList.toggle("current", i === $("place").selectedIndex);
  });
}
$("forecastExplorer").ontoggle = drawForecast;
$("forecastHour").oninput = drawForecast;
