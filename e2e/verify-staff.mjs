/* visual + behavioural verification for the chordtry staff pass.
 * run: node /tmp/verify-chordtry-grid.mjs   (chordtry metro on 8094) */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(path.join(process.env.HOME, "Documents/DEVELOPMENT/package.json"));
const { chromium } = require("playwright");

const URL = process.env.CHORDTRY_URL || "http://localhost:8094";
const OUT = process.env.STAFF_SHOTS || "/tmp/chordtry-grid";
fs.mkdirSync(OUT, { recursive: true });

const launch = async () => {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    return chromium.launch({ headless: true, channel: "chrome" });
  }
};

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 90000 });
await page.waitForTimeout(1200);

/* ── 1. what the staff is made of ─────────────────────────────────────────── */
const anatomy = await page.evaluate(() => {
  const canvas = document.querySelector('[data-testid="staff-canvas"]');
  if (!canvas) return null;
  const box = canvas.getBoundingClientRect();
  const kids = Array.from(canvas.querySelectorAll(":scope > div"));
  const verticals = kids
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width <= 1.5 && r.height > box.height * 0.5)
    .map((r) => Math.round(r.left - box.left));
  const ticks = kids
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width <= 1.5 && r.height <= box.height * 0.5)
    .map((r) => Math.round(r.height));
  const bands = kids
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > box.width * 0.9 && r.height > 4 && r.height < box.height * 0.2)
    .map((r) => ({ top: Math.round(r.top - box.top), h: Math.round(r.height) }));
  return {
    canvas: { w: Math.round(box.width), h: Math.round(box.height) },
    fullHeightVerticals: verticals,
    beatTicks: ticks,
    horizontalBands: bands.length,
    bandHeights: bands.map((b) => b.h).slice(0, 30),
  };
});

await page.screenshot({ path: path.join(OUT, "01-staff-empty.png") });

/* ── 2. place a block ─────────────────────────────────────────────────────── */
const canvasBox = await page.evaluate(() => {
  const box = document.querySelector('[data-testid="staff-canvas"]')?.getBoundingClientRect();
  return box ? { x: box.left, y: box.top, w: box.width, h: box.height } : null;
});
if (!canvasBox) throw new Error("staff canvas not found");

const rowH = canvasBox.h / 25;
const placeAt = { x: canvasBox.x + canvasBox.w * 0.3, y: canvasBox.y + canvasBox.h * 0.55 };
await page.mouse.click(placeAt.x, placeAt.y);
// a freshly placed note arrives already selected, so either label counts
const note = page.locator('[aria-label$="drag to move"]').first();
await note.waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
const before = await note.boundingBox();
/** the block must land on the row the click pointed at */
const tapAligned = before
  ? Math.abs(before.y + before.height / 2 - placeAt.y) <= rowH
  : false;
await page.screenshot({ path: path.join(OUT, "02-note-placed.png") });

/* ── 3. drag it across the staff ──────────────────────────────────────────── */
const from = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
const delta = { x: 118, y: -rowH * 2 };
await page.mouse.move(from.x, from.y);
await page.mouse.down();
for (let i = 1; i <= 8; i += 1) {
  await page.mouse.move(from.x + (delta.x * i) / 8, from.y + (delta.y * i) / 8);
  await page.waitForTimeout(25);
}
await page.screenshot({ path: path.join(OUT, "03-mid-drag.png") });
await page.mouse.up();
await page.waitForTimeout(400);

const selected = page.locator('[aria-label="selected note — drag to move"]').first();
const after = await selected.boundingBox().catch(() => null);
await page.screenshot({ path: path.join(OUT, "04-after-drag.png") });

const snapped = after
  ? Math.abs((after.y - before.y) / rowH - Math.round((after.y - before.y) / rowH)) <= 0.34
  : false;
const moved = after ? Math.abs(after.x - before.x) > 40 && Math.abs(after.y - before.y) > 4 : false;
/** the drag went up, so the block must have gone up with it */
const directionOk = after ? after.y < before.y : false;

/* ── 4. lengthen it with the handle ───────────────────────────────────────── */
let lengthened = null;
if (after) {
  const handle = page.locator('[aria-label="drag to change length"]');
  if (await handle.count()) {
    const hb = await handle.boundingBox();
    const w0 = (await selected.boundingBox()).width;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 70, hb.y + hb.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const w1 = await selected.boundingBox().then((b) => b.width).catch(() => 0);
    lengthened = w1 - w0;
  }
}
await page.screenshot({ path: path.join(OUT, "05-lengthened.png") });

console.log(
  JSON.stringify(
    { errors, anatomy, placed: !!before, before, after, moved, snapped, directionOk, tapAligned, lengthened },
    null,
    2,
  ),
);
await browser.close();
