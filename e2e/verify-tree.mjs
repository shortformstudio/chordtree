/* chordtree verification: chrome, the odometer lever, the rubber band,
 * the group move, and the three voices.
 *
 *   node e2e/verify-tree.mjs        (expo web on 8094)
 *
 * writes pngs to $STAFF_SHOTS or /tmp/chordtry-tree and prints one json
 * report of every assertion it made.
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(path.join(process.env.HOME, "Documents/DEVELOPMENT/package.json"));
const { chromium } = require("playwright");

const URL = process.env.CHORDTRY_URL || "http://localhost:8094";
const OUT = process.env.STAFF_SHOTS || "/tmp/chordtry-tree";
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

const report = {};
const canvas = async () => {
  const box = await page.locator('[data-testid="staff-canvas"]').boundingBox();
  if (!box) throw new Error("staff canvas not found");
  return box;
};
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
await page.waitForTimeout(1200);

/* ── 1. chrome: chordtree, no subtitle, no status block ──────────────────── */
report.chrome = await page.evaluate(() => {
  const header = document.querySelector('[data-testid="app-header"]');
  const wordmark = document.querySelector('[data-testid="wordmark"]');
  const text = document.body.innerText;
  return {
    title: document.title,
    wordmark: wordmark?.textContent ?? null,
    headerChildren: header ? header.children.length : -1,
    hasSubtitle: text.includes("two octaves") || text.includes("full staff"),
    range: document.querySelector('[data-testid="range-label"]')?.textContent ?? null,
  };
});
await shot("01-chrome");

/* ── 2. the odometer: eight drums, taller rows ───────────────────────────── */
const box = await canvas();
report.staff = await page.evaluate(() => {
  const col = document.querySelector('[data-testid="pitch-column"]');
  // a label renders as nested nodes, so count letters against the last one kept
  const letters = [];
  if (col) {
    for (const node of col.querySelectorAll("div,span")) {
      const t = (node.textContent || "").trim();
      if (/^[a-g]$/.test(t) && t !== letters[letters.length - 1]) letters.push(t);
    }
  }
  const c = document.querySelector('[data-testid="staff-canvas"]').getBoundingClientRect();
  return { drums: letters.length, letters, height: Math.round(c.height) };
});
report.staff.rowHeight = report.staff.height / 13;
report.staff.tallerThanBefore = report.staff.rowHeight >= 30; // was ~18 at 25 rows
await shot("02-odometer");

/* ── 3. the lever: roll down five semitones, then into the floor ─────────── */
const colBox = await page.locator('[data-testid="pitch-column"]').boundingBox();
const colRow = colBox.height / 13;
const roll = async (rows) => {
  const from = { x: colBox.x + colBox.width / 2, y: colBox.y + colBox.height * 0.5 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const steps = Math.min(40, Math.max(1, Math.round(Math.abs(rows) * 4)));
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(from.x, from.y + (colRow * rows * i) / steps);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  return page.locator('[data-testid="range-label"]').textContent();
};

report.lever = {};
report.lever.start = await page.locator('[data-testid="range-label"]').textContent();
report.lever.afterFiveDown = await roll(5); // down the column → down the keyboard
await shot("03-rolled-down");
report.lever.intoTheFloor = await roll(30); // thirty more: must stop at the floor
report.lever.floor = report.lever.intoTheFloor;

/* ── 4. back to the start, then place and gather two blocks ──────────────── */
await page.reload({ waitUntil: "domcontentloaded" });
await page.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
await page.waitForTimeout(900);

const grid = await canvas();
const rowH = grid.height / 13;
const cell = (fx, fy) => ({ x: grid.x + grid.width * fx, y: grid.y + grid.height * fy });

const first = cell(0.25, 0.62);
const second = cell(0.45, 0.38);
await page.mouse.click(first.x, first.y);
await page.waitForTimeout(250);
await page.mouse.click(second.x, second.y);
await page.waitForTimeout(250);
report.placed = await page.locator('[data-testid="note-block"]').count();

// rubber band across both
const bandFrom = cell(0.18, 0.28);
const bandTo = cell(0.55, 0.72);
await page.mouse.move(bandFrom.x, bandFrom.y);
await page.mouse.down();
for (let i = 1; i <= 8; i += 1) {
  await page.mouse.move(
    bandFrom.x + ((bandTo.x - bandFrom.x) * i) / 8,
    bandFrom.y + ((bandTo.y - bandFrom.y) * i) / 8,
  );
  await page.waitForTimeout(20);
}
await page.mouse.up();
await page.waitForTimeout(300);
report.selectionAfterBand = await page.locator('[data-testid="selection-label"]').textContent();
await shot("04-rubber-band");

/* ── 5. drag one block: the whole selection travels ──────────────────────── */
const before = await page.locator('[data-testid="note-block"]').evaluateAll((nodes) =>
  nodes.map((n) => {
    const r = n.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top) };
  }),
);

const handle = await page.locator('[data-testid="note-block"]').first().boundingBox();
const dragTo = { x: handle.x + handle.width / 2 + 90, y: handle.y + handle.height / 2 - rowH * 2 };
await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
await page.mouse.down();
for (let i = 1; i <= 8; i += 1) {
  await page.mouse.move(
    handle.x + handle.width / 2 + (90 * i) / 8,
    handle.y + handle.height / 2 - ((rowH * 2 * i) / 8),
  );
  await page.waitForTimeout(20);
}
await page.mouse.up();
await page.waitForTimeout(400);

const after = await page.locator('[data-testid="note-block"]').evaluateAll((nodes) =>
  nodes.map((n) => {
    const r = n.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top) };
  }),
);
report.groupMove = {
  before,
  after,
  count: after.length,
  movedTogether:
    after.length === 2 &&
    before.length === 2 &&
    after[0].x - before[0].x === after[1].x - before[1].x &&
    after[0].y - before[0].y === after[1].y - before[1].y &&
    after[0].x !== before[0].x,
  selectionStillBoth: (await page.locator('[data-testid="selection-label"]').textContent()) === "2 notes",
};
await shot("05-group-move");

/* ── 6. the three voices ─────────────────────────────────────────────────── */
const voices = {};
for (const label of ["rhodes", "ethereal", "cello"]) {
  const pill = page.locator(`[aria-label="${label} voice"]`);
  voices[label] = (await pill.count()) > 0;
  if (!voices[label]) continue;
  await pill.click();
  await page.waitForTimeout(150);
}
// with cello live, its fill carries the cyan wash and the other two do not
{
  const fills = {};
  for (const label of ["rhodes", "ethereal", "cello"]) {
    fills[label] = await page
      .locator(`[aria-label="${label} voice"]`)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  }
  const cyan = (fill) => /34,\s*211,\s*238/.test(fill || "");
  voices.fills = fills;
  voices.celloIsLive = cyan(fills.cello);
  voices.othersResting = !cyan(fills.rhodes) && !cyan(fills.ethereal);
}
report.voices = voices;
await shot("06-voices");

report.errors = errors;
console.log(JSON.stringify(report, null, 2));
await browser.close();
