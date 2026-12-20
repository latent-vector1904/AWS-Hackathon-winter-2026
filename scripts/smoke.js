import { chromium } from "playwright-core";
import { app } from "../server.js";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
const server = app(":memory:");
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port;
try {
  const errors = [];
  const p = await browser.newPage();
  p.on("pageerror", (err) => errors.push(err.message));
  p.setDefaultTimeout(12000);
  await p.goto(url);
  assert.equal(await p.title(), "HOWA · How’s the Hawa?");
  await p.getByRole("link", { name: "HOWA home" }).waitFor();
  assert.ok(
    await p.locator(".brand img").evaluate((img) => img.naturalWidth > 0),
  );
  await p.waitForSelector("#stats strong");
  await p.click('[data-page="guide"]');
  assert.equal(new URL(p.url()).hash, "#how-it-works");
  await p.reload();
  await p.getByText("How to use HOWA").waitFor();
  await p.locator("#guide summary").first().click();
  await p.click("#tryWalk");
  assert.equal(await p.inputValue("#place"), "Lodhi Garden");
  assert.equal(await p.inputValue("#from"), "360");
  assert.equal(await p.inputValue("#to"), "600");
  assert.equal(await p.innerText("#durations .on"), "30 min");
  assert.equal(await p.innerText("#days .on"), "Tomorrow");
  await p.waitForSelector("#stats strong");
  await p.click("#activities button:last-child");
  await p.click("#durations button:nth-child(3)");
  await p.selectOption("#from", "480");
  await p.selectOption("#to", "510");
  await p.waitForSelector("#formError");
  await p.selectOption("#to", "960");
  await p.click("#settings .primary");
  await p.waitForSelector(".option");
  await p.click(".close");
  await p.click('[data-page="compare"]');
  await p.waitForSelector(".line");
  assert.equal(await p.locator(".line").count(), 8);
  await p.click('[data-index="1"]');
  assert.equal(await p.locator("#zones button").count(), 3);
  for (const index of [1, 2, 0]) {
    const zone = p.locator("#zones button").nth(index);
    const times = await zone.locator("b").innerText();
    await zone.click();
    assert.equal(await p.innerText("#window"), times);
    assert.equal(await zone.getAttribute("aria-pressed"), "true");
  }
  await p.click("#jumpCustom");
  await p.selectOption("#customFrom", "435");
  await p.selectOption("#customTo", "420");
  assert.equal(await p.isDisabled("#useCustom"), true);
  assert.equal(await p.isHidden("#save"), true);
  assert.equal(await p.isDisabled("#windowSlider"), true);
  await p.selectOption("#customTo", "480");
  const slider = p.locator("#windowSlider");
  assert.equal(await slider.inputValue(), "435");
  await slider.press("ArrowRight");
  assert.equal(await p.inputValue("#customFrom"), "450");
  assert.equal(await p.inputValue("#customTo"), "495");
  assert.equal(await p.innerText("#window"), "7:30 AM – 8:15 AM");
  await slider.press("End");
  assert.equal(await p.inputValue("#customTo"), "1440");
  await slider.press("Home");
  assert.equal(await p.inputValue("#customFrom"), "0");
  assert.equal(await p.inputValue("#customTo"), "45");
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  const y = box.y + box.height / 2;
  await p.mouse.move(box.x + 15, y);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, y, { steps: 10 });
  await p.mouse.up();
  const moved = +(await p.inputValue("#customFrom"));
  assert.ok(moved > 600 && moved < 840 && moved % 15 === 0);
  assert.equal(+(await p.inputValue("#customTo")), moved + 45);
  assert.equal(await p.innerText("#sliderTimes"), await p.innerText("#window"));
  assert.equal(
    await p.locator("#customResult strong").last().innerText(),
    await p.locator("#stats strong").last().textContent(),
  );
  await p.selectOption("#customFrom", "435");
  await p.selectOption("#customTo", "480");
  await p.click("#useCustom");
  assert.equal(await p.innerText("#window"), "7:15 AM – 8:00 AM");
  assert.equal(await p.innerText("#activeLabel"), "Custom window");
  const exposure = await p.locator("#customResult strong").last().innerText();
  assert.match(exposure, /µg·h/);
  await p.click("#save");
  await p.waitForSelector("#toast");
  await p.click('[data-page="saved"]');
  await p.click('[data-action="share"]');
  await p.click("#generate");
  const link = await p.inputValue("#link");
  const guest = await browser.newPage();
  guest.setDefaultTimeout(6000);
  await guest.goto(link);
  await guest.getByText("Shared plan", { exact: true }).waitFor();
  assert.ok((await guest.innerText("#content")).includes(exposure));
  assert.ok((await guest.innerText("#content")).includes("7:15 AM – 8:00 AM"));
  await guest.getByText("Nehru Park", { exact: true }).last().waitFor();
  await p.click("#revoke");
  await p.waitForSelector("#modal", { state: "hidden" });
  await guest.goto(link);
  await guest.getByText("Plan unavailable", { exact: true }).waitFor();
  await p.click('[data-action="delete"]');
  await p.click("#delete");
  await p.click("#back");
  await p.click("#theme");
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 810 });
    for (const name of ["compare", "saved", "guide", "planner"]) {
      await p.click('[data-page="' + name + '"]');
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        width + " " + name + " overflow",
      );
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "Pass: live forecast, planner, comparison, sharing, revocation, deletion, responsive layouts.",
  );
} finally {
  await browser.close();
  server.close();
}
