/* controls verification for the chordtree pass: the header, the tempo row,
 * the mic ladder, the metronome, the loop-length picker, tap tempo + wheel,
 * the armed ear, group resize, and the blue/gold chordtree solo.
 *
 *   node e2e/verify-controls.mjs        (expo web on 8094)
 *
 * writes pngs to $CTRL_SHOTS or /tmp/chordtree-controls and prints one json
 * report of every assertion it made.
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(path.join(process.env.HOME, "Documents/DEVELOPMENT/package.json"));
const { chromium } = require("playwright");

const URL = process.env.CHORDTRY_URL || "http://localhost:8094";
const OUT = process.env.CTRL_SHOTS || "/tmp/chordtree-controls";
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
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    report[`${name}Error`] = String(error?.message ?? error);
  }
};

const marquee = () => page.locator('[data-testid="status-marquee-text"]').textContent();
const noteBoxes = () =>
  page.locator('[data-testid="note-block"]').evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
    }),
  );

await page.addInitScript(() => {
  // the deployed shell offers Add-to-Home-Screen after 1.2s — pre-dismiss it for the gate
  try { localStorage.setItem("chordtree.install.dismissed.v1", "1"); } catch (e) {}
});
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
await page.waitForTimeout(1200);

/* ── 1. chrome: undo/redo beside the wordmark, the whole tempo row ────────── */
await step("chrome", async () => {
  report.chrome = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="app-header"]');
    const topRow = document.querySelector('[data-testid="top-control-row"]');
    const undoInHeader = Boolean(
      header?.querySelector('[data-testid="undo-redo-row"] [data-testid="undo-button"]'),
    );
    const count = (id) => document.querySelectorAll(`[data-testid="${id}"]`).length;
    const text = (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "").trim();
    const wordmark = document.querySelector('[data-testid="wordmark"]');
    const undoButton = document.querySelector('[data-testid="undo-button"]');
    const bpm = document.querySelector('[data-testid="bpm-bento"]');
    const metro = document.querySelector('[data-testid="metronome-key"]');
    const bpmBox = bpm?.getBoundingClientRect();
    const metroBox = metro?.getBoundingClientRect();
    return {
      undoInHeader,
      redoInHeader: Boolean(header?.querySelector('[data-testid="redo-button"]')),
      undoBentoBorder: undoButton ? getComputedStyle(undoButton).borderWidth : null,
      micIndicatorInHeader: count("mic-pickup-indicator"),
      headerImages: header ? header.querySelectorAll("img").length : -1,
      wordmarkGold: wordmark
        ? (() => {
            const style = getComputedStyle(wordmark);
            const shadow = style.textShadow || "";
            const color = style.color || "";
            return /255,\s*196,\s*77/.test(shadow) || /255,\s*233,\s*168/.test(color);
          })()
        : false,
      wordmarkOnRight: Boolean(wordmark && header && wordmark.getBoundingClientRect().left > header.getBoundingClientRect().left + header.clientWidth * 0.5),
      marqueeInTopRow: Boolean(topRow?.querySelector('[data-testid="status-marquee"]')),
      bpmOutsideTopRow: Boolean(bpm && !bpm.closest('[data-testid="top-control-row"]')),
      metronomeInTopRow: Boolean(topRow?.querySelector('[data-testid="metronome-key"]')),
      metronomeRightOfBpm: Boolean(
        bpmBox && metroBox && metroBox.left >= bpmBox.right - 1 && metroBox.top >= bpmBox.top - 4,
      ),
      armEar: count("arm-ear-button"),
      metronome: count("metronome-key"),
      loopLength: count("loop-length-selector"),
      oldTapKey: count("tap-bento"),
      deckEar: count("deck-ear-button"),
      micLadder: count("marquee-mic-ladder"),
      ladderSegments: document.querySelector('[data-testid="marquee-mic-ladder"]')?.children.length ?? 0,
      libraryText: text("library-button"),
      treesText: text("create-chordtree-button"),
      saveText: text("save-loop-button"),
      playPause: count("deck-play-pause-button"),
      bottomBarFits: (() => {
        const bar = document.querySelector('[data-testid="bottom-action-bar"]');
        const save = document.querySelector('[data-testid="save-loop-button"]');
        if (!bar || !save) return null;
        const b = bar.getBoundingClientRect();
        const s = save.getBoundingClientRect();
        return { saveRight: Math.round(s.right), barRight: Math.round(b.right), fits: s.right <= b.right - 2 };
      })(),
      gridBleeds: (() => {
        // measured against the app root, not the browser window: on the deployed
        // page a desktop gets the phone-stage shell, so the grid bleeds to the
        // stage edges rather than to the window edges.
        const canvas = document.querySelector('[data-testid="staff-canvas"]');
        const gutter = document.querySelector('[data-testid="pitch-column"]');
        const root = document.getElementById("root");
        if (!canvas || !gutter) return null;
        const c = canvas.getBoundingClientRect();
        const g = gutter.getBoundingClientRect();
        const r = root ? root.getBoundingClientRect() : { left: 0, right: window.innerWidth };
        return {
          canvasRight: Math.round(c.right),
          gutterLeft: Math.round(g.left),
          frameLeft: Math.round(r.left),
          frameRight: Math.round(r.right),
        };
      })(),
      earBorder: (() => {
        const ear = document.querySelector('[data-testid="arm-ear-button"]');
        return ear ? getComputedStyle(ear).borderColor : null;
      })(),
      wordmarkHalo: (() => {
        const wm = document.querySelector('[data-testid="wordmark"]');
        return wm ? (getComputedStyle(wm).textShadow || "none") : null;
      })(),
      collapseGone: count("collapse-controls-button") === 0,
      bottomBpm: Boolean(
        document.querySelector('[data-testid="bottom-action-bar"] [data-testid="bpm-bento"]'),
      ),
      bottomPlayPause: Boolean(
        document.querySelector(
          '[data-testid="bottom-action-bar"] [data-testid="deck-play-pause-button"]',
        ),
      ),
      bottomMetronome: Boolean(
        document.querySelector('[data-testid="bottom-action-bar"] [data-testid="metronome-key"]'),
      ),
      knobsBesideInstrument: (() => {
        const knobs = document.querySelector('[data-testid="effector-knobs-well"]');
        if (!knobs) return false;
        const panel = knobs.closest('[data-testid="voice-knobs-panel"]');
        const row = panel ? panel.parentElement : null;
        const instrument = row ? row.querySelector('[aria-label^="instrument"]') : null;
        return Boolean(instrument) && !knobs.closest('[data-testid="bottom-action-bar"]');
      })(),
    };
  });
  await shot("01-chrome");
});

/* ── 2. metronome: off by default, lit blue on, struck through off ────────── */
await step("metronome", async () => {
  const key = page.locator('[data-testid="metronome-key"]');
  const before = await key.getAttribute("aria-label");
  await key.click();
  await page.waitForTimeout(250);
  const on = await key.getAttribute("aria-label");
  const onMarquee = await marquee();
  await shot("02-metronome-on");
  await key.click();
  await page.waitForTimeout(250);
  const off = await key.getAttribute("aria-label");
  report.metronome = { before, on, off, marqueeWhileOn: onMarquee };
});

/* ── 2b. the click itself: count real audio ticks with the metronome on/off ── */
await step("metronomeClick", async () => {
  await page.evaluate(() => {
    window.__clicks = 0;
    const proto = window.AudioContext?.prototype;
    if (!proto || proto.__clickPatched) return;
    proto.__clickPatched = true;
    const originalCreate = proto.createBufferSource;
    proto.createBufferSource = function patched() {
      const source = originalCreate.apply(this, arguments);
      const originalStart = source.start;
      source.start = function started(...args) {
        if (source.buffer && source.buffer.length === 992) window.__clicks += 1;
        return originalStart.apply(this, args);
      };
      return source;
    };
  });

  const runFor = async (label) => {
    await page.evaluate(() => {
      window.__clicks = 0;
    });
    await page.locator('[data-testid="deck-play-pause-button"]').click();
    await page.waitForTimeout(1600);
    const clicks = await page.evaluate(() => window.__clicks ?? -1);
    await page.locator('[data-testid="deck-play-pause-button"]').click();
    await page.waitForTimeout(300);
    return clicks;
  };

  const key = page.locator('[data-testid="metronome-key"]');
  const isOn = (await key.getAttribute("aria-label")) === "metronome on";
  if (!isOn) {
    await key.click();
    await page.waitForTimeout(250);
  }
  const withClick = await runFor("on");
  await key.click();
  await page.waitForTimeout(250);
  const withoutClick = await runFor("off");
  await key.click();
  await page.waitForTimeout(250);

  report.metronomeClick = {
    clicksWhileOn: withClick,
    clicksWhileOff: withoutClick,
    ticksOnlyWhenOn: withClick > 0 && withoutClick === 0,
  };
  await shot("02b-metronome-click");
});

/* ── 2c. the grid: fixed row height, more rows in the taller frame ────────── */
await step("gridRows", async () => {
  const m = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="staff-canvas"]');
    const rows = document.querySelectorAll('[data-testid^="pitch-cell-"]').length;
    const h = canvas ? canvas.getBoundingClientRect().height : 0;
    return { height: Math.round(h), rows, rowH: rows > 0 ? Math.round((h / rows) * 100) / 100 : 0 };
  });
  report.gridRows = {
    ...m,
    rowHSteady: m.rowH >= 34 && m.rowH <= 56,
    rowsAtLeastAnOctave: m.rows >= 13,
    extraRowsRevealed: m.rows > 13,
  };
  await shot("02c-grid-rows");
});

/* ── 2d. double tap on the grid: places a note, deletes a note ────────────── */
await step("doubleTap", async () => {
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  mobile.on("pageerror", (e) => errors.push(`doubleTap pageerror: ${e.message}`));
await mobile.addInitScript(() => {
  // the deployed shell offers Add-to-Home-Screen after 1.2s — pre-dismiss it for the gate
  try { localStorage.setItem("chordtree.install.dismissed.v1", "1"); } catch (e) {}
});
  await mobile.goto(URL, { waitUntil: "domcontentloaded" });
  await mobile.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
  await mobile.waitForTimeout(1200);

  const grid = await mobile.locator('[data-testid="staff-canvas"]').boundingBox();
  const cx = grid.x + grid.width * 0.3;
  const cy = grid.y + grid.height * 0.5;
  const count = () => mobile.locator('[data-testid="note-block"]').count();
  const tap = async () => {
    await mobile.touchscreen.tap(cx, cy);
  };
  const doubleTap = async () => {
    await mobile.touchscreen.tap(cx, cy);
    await mobile.waitForTimeout(110);
    await mobile.touchscreen.tap(cx, cy);
  };

  await tap();
  await mobile.waitForTimeout(450);
  const singlePlaces = await count();

  await doubleTap(); // on the note: first tap deletes, second is swallowed
  await mobile.waitForTimeout(500);
  const doubleTapDeletes = await count();
  await mobile.screenshot({ path: path.join(OUT, "06-double-tap-deletes.png") });

  await mobile.waitForTimeout(350);
  await doubleTap(); // on empty ground: first tap places, second is swallowed
  await mobile.waitForTimeout(500);
  const doubleTapPlaces = await count();
  await mobile.screenshot({ path: path.join(OUT, "05-double-tap-places.png") });

  report.doubleTap = {
    singlePlaces: singlePlaces === 1,
    doubleTapDeletesNote: doubleTapDeletes === 0,
    doubleTapPlacesNote: doubleTapPlaces === 1,
    counts: { singlePlaces, doubleTapDeletes, doubleTapPlaces },
  };
  await mobile.close();
});

/* ── 3. loop length: 4 / 8 / 16 / 32 beats resize the grid under the notes ── */
await step("loopLength", async () => {
  // fresh page: the metronome run above leaves the transport paused with the
  // whole envelope open, which would skew the widths we are about to measure
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
  await page.waitForTimeout(900);

  const grid = await page.locator('[data-testid="staff-canvas"]').boundingBox();
  // three candidate cells near the head of the loop, so the note survives
  // every length we are about to pick: a fresh tap must land before we measure
  let first = null;
  for (const [fx, fy] of [
    [0.08, 0.5],
    [0.12, 0.58],
    [0.06, 0.44],
  ]) {
    await page.mouse.click(grid.x + grid.width * fx, grid.y + grid.height * fy);
    await page.waitForTimeout(300);
    const boxes = await noteBoxes();
    if (boxes.length > 0) {
      first = boxes[0];
      break;
    }
  }
  if (!first) throw new Error("no note placed");

  const picks = [];
  for (const beats of [16, 4, 8, 32, 16]) {
    await page.locator(`[data-testid="loop-beats-${beats}"]`).click();
    await page.waitForTimeout(350);
    const boxes = await noteBoxes();
    picks.push({ beats, notes: boxes.length, width: boxes[0]?.w ?? null, marquee: await marquee() });
  }
  const at = (beats, occurrence = 0) =>
    picks.filter((pick) => pick.beats === beats)[occurrence] ?? { width: null, notes: null };

  const grown = at(16, 0).width;
  const shrunk = at(4).width;
  report.loopLength = {
    placedAt: first,
    picks,
    widthAt16: grown,
    widthAt4: shrunk,
    doubledWhenHalved: Boolean(shrunk && grown && Math.abs(shrunk - grown * 2) <= 4),
    stillOneNote: (await noteBoxes()).length === 1,
    marquee: await marquee(),
  };
  await shot("03-loop-length");
});

/* ── 4. tap tempo on the number box, then the long-press wheel ────────────── */
await step("tapTempo", async () => {
  const box = page.locator('[data-testid="bpm-bento"]');
  const readBpm = async () => {
    const text = (await box.textContent()) ?? "";
    const match = /(\d+)/.exec(text);
    return match ? Number(match[1]) : null;
  };
  const start = await readBpm();
  await box.click();
  await page.waitForTimeout(430);
  await box.click();
  await page.waitForTimeout(400);
  const afterTaps = await readBpm();
  report.tapTempo = { start, afterTaps, changed: start !== afterTaps };
});

await step("bpmWheel", async () => {
  const box = page.locator('[data-testid="bpm-bento"]');
  const readBpm = async () => {
    const text = (await page.locator('[data-testid="bpm-wheel"]').textContent().catch(() => null)) ?? "";
    const match = /(\d+)/.exec(text);
    return match ? Number(match[1]) : null;
  };
  const bounds = await box.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(350);
  const opened = (await page.locator('[data-testid="bpm-wheel"]').count()) > 0;
  let before = null;
  let after = null;
  if (opened) {
    before = await readBpm();
    const panel = await page.locator('[data-testid="bpm-wheel"]').boundingBox();
    const cx = panel.x + panel.width / 2;
    const cy = panel.y + panel.height / 2;
    await page.mouse.move(cx, cy + 60);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(cx, cy + 60 - (120 * i) / 10);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page.waitForTimeout(250);
    after = await readBpm();
    await shot("04-bpm-wheel");
    await page.locator('[data-testid="bpm-wheel-backdrop"]').click({ position: { x: 12, y: 12 } });
    await page.waitForTimeout(250);
  }
  report.bpmWheel = {
    opened,
    before,
    after,
    roseWhileDragging: before !== null && after !== null && after > before,
    closed: (await page.locator('[data-testid="bpm-wheel"]').count()) === 0,
  };
});

/* ── 5. the armed ear: arm, marquee says so, disarm ───────────────────────── */
await step("armedEar", async () => {
  const ear = page.locator('[data-testid="arm-ear-button"]');
  const before = await ear.getAttribute("aria-label");
  await ear.click();
  await page.waitForTimeout(300);
  const armed = await ear.getAttribute("aria-label");
  const armedMarquee = await marquee();
  await shot("05-armed");
  await ear.click();
  await page.waitForTimeout(300);
  report.armedEar = {
    before,
    armed,
    disarmed: await ear.getAttribute("aria-label"),
    marqueeWhileArmed: armedMarquee,
    marqueeSaysHear: armedMarquee === "tap to see what you hear",
  };
});

/* ── 6. group resize: a selected pair extends together ────────────────────── */
await step("groupResize", async () => {
  const clear = page.locator('[aria-label="clear the note grid"]');
  if ((await clear.count()) > 0 && (await clear.isEnabled())) {
    await clear.click();
    await page.waitForTimeout(300);
  }

  const grid = await page.locator('[data-testid="staff-canvas"]').boundingBox();
  const cell = (fx, fy) => ({ x: grid.x + grid.width * fx, y: grid.y + grid.height * fy });

  await page.mouse.click(cell(0.2, 0.6).x, cell(0.2, 0.6).y);
  await page.waitForTimeout(250);
  await page.mouse.click(cell(0.42, 0.4).x, cell(0.42, 0.4).y);
  await page.waitForTimeout(250);

  // rubber band across both
  const from = cell(0.15, 0.3);
  const to = cell(0.5, 0.7);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  await page.waitForTimeout(350);

  const selection = await marquee();
  const before = await noteBoxes();
  if (before.length !== 2) throw new Error(`expected 2 notes, saw ${before.length}`);

  const handles = await page.locator('[data-testid="note-resize-handle"]').evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }),
  );
  if (handles.length < 2) throw new Error(`expected 2 resize handles, saw ${handles.length}`);

  const target = handles[0];
  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) {
    await page.mouse.move(target.x + (64 * i) / 8, target.y);
    await page.waitForTimeout(18);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);

  const after = await noteBoxes();
  const deltas = after.map((box, index) => box.w - before[index].w);
  report.groupResize = {
    selectionBefore: selection,
    selectionAfter: await marquee(),
    before,
    after,
    deltas,
    bothExtended:
      after.length === 2 &&
      deltas.every((d) => d > 0) &&
      Math.abs(deltas[0] - deltas[1]) <= 1, // edge rounding can differ by a pixel
    stillSelected: (await marquee()).includes("2 notes"),
  };
  await shot("06-group-resize");
});

/* ── 7. chordtree mode: blue originals, gold tree, one solo switch per side ─ */
await step("chordtreeSolo", async () => {
  await page.locator('[data-testid="create-chordtree-button"]').click();
  await page.waitForTimeout(900);

  const switchCount = await page.locator('[data-testid="tree-solo-switch"]').count();
  const userCount = await page.locator('[data-testid="note-block"]').count();
  const treeCount = await page.locator('[data-testid="variation-note-block"]').count();
  const originalBtn = page.locator('[data-testid="solo-original-button"]').first();
  const treeBtn = page.locator('[data-testid="solo-tree-button"]').first();

  const sample = async () =>
    page.evaluate(() => {
      const user = document.querySelector('[data-testid="note-block"]');
      const tree = document.querySelector('[data-testid="variation-note-block"]');
      const faceOf = (node) => {
        if (!node) return null;
        const gradient = Array.from(node.querySelectorAll("div")).find((child) =>
          (child.style.backgroundImage || "").includes("gradient"),
        );
        return gradient ? gradient.style.backgroundImage : null;
      };
      return {
        userOpacity: user ? Number(getComputedStyle(user).opacity) : null,
        treeOpacity: tree ? Number(getComputedStyle(tree).opacity) : null,
        userFace: faceOf(user),
        treeFace: faceOf(tree),
      };
    });
  const state = async () => ({
    ...(await sample()),
    original: await originalBtn.getAttribute("aria-label"),
    tree: await treeBtn.getAttribute("aria-label"),
  });

  const idle = await state(); // neither side soloed
  await originalBtn.click();
  await page.waitForTimeout(300);
  const soloOriginal = await state();
  await treeBtn.click();
  await page.waitForTimeout(300);
  const soloBoth = await state();
  await originalBtn.click();
  await page.waitForTimeout(300);
  const soloTreeOnly = await state();
  await treeBtn.click();
  await page.waitForTimeout(300);
  const backToIdle = await state();
  await shot("07-chordtree-solo");

  const snapshots = [idle, soloOriginal, soloBoth, soloTreeOnly, backToIdle];
  report.chordtreeSolo = {
    switchCount,
    userCount,
    treeCount,
    idle,
    soloOriginal,
    soloBoth,
    soloTreeOnly,
    backToIdle,
    blueIsBlue: Boolean(idle.userFace && /38,\s*124,\s*250/.test(idle.userFace)),
    goldIsGold: Boolean(idle.treeFace && /255,\s*178,\s*36/.test(idle.treeFace)),
    colorsAlwaysFull: snapshots.every(
      (s) => s.userOpacity !== null && s.userOpacity >= 0.7 && Math.abs(s.treeOpacity - 1) < 0.02,
    ),
    bothOffAtRest:
      idle.original === "solo original on" && idle.tree === "solo tree on",
    originalSolosAlone:
      soloOriginal.original === "solo original off" && soloOriginal.tree === "solo tree on",
    bothCanBeSoloed:
      soloBoth.original === "solo original off" && soloBoth.tree === "solo tree off",
    treeSolosAlone:
      soloTreeOnly.original === "solo original on" && soloTreeOnly.tree === "solo tree off",
    roundTrip:
      backToIdle.original === idle.original && backToIdle.tree === idle.tree,
  };
});

/* ── 8. portrait: the chordtree window carries the same solo switch ───────── */
await step("portraitWindow", async () => {
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  mobile.on("pageerror", (e) => errors.push(`portrait pageerror: ${e.message}`));
await mobile.addInitScript(() => {
  // the deployed shell offers Add-to-Home-Screen after 1.2s — pre-dismiss it for the gate
  try { localStorage.setItem("chordtree.install.dismissed.v1", "1"); } catch (e) {}
});
  await mobile.goto(URL, { waitUntil: "domcontentloaded" });
  await mobile.locator('[data-testid="staff-canvas"]').waitFor({ timeout: 120000 });
  await mobile.waitForTimeout(1000);

  const grid = await mobile.locator('[data-testid="staff-canvas"]').boundingBox();
  for (const [fx, fy] of [
    [0.3, 0.6],
    [0.55, 0.4],
  ]) {
    await mobile.mouse.click(grid.x + grid.width * fx, grid.y + grid.height * fy);
    await mobile.waitForTimeout(300);
  }
  await mobile.locator('[data-testid="create-chordtree-button"]').click();
  await mobile.waitForTimeout(900);

  const windowCount = await mobile.locator('[data-testid="chordtree-window"]').count();
  const switchInWindow = await mobile
    .locator('[data-testid="chordtree-window"] [data-testid="tree-solo-switch"]')
    .count();
  const windowSolo = mobile.locator(
    '[data-testid="chordtree-window"] [data-testid="solo-original-button"]',
  );
  const userBtn = await windowSolo.count();
  // the window grid must sit exactly where the main grid sits
  const sameGridPlacement = await mobile.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll('[data-testid="staff-canvas"]'));
    if (canvases.length < 2) return { canvases: canvases.length, same: false };
    const a = canvases[0].getBoundingClientRect();
    const b = canvases[1].getBoundingClientRect();
    const near = (p, q) => Math.abs(p - q) <= 2;
    return {
      canvases: canvases.length,
      main: { x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.width), h: Math.round(a.height) },
      window: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
      same:
        near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height),
    };
  });
  if (switchInWindow > 0) {
    await windowSolo.click();
    await mobile.waitForTimeout(300);
  }
  await mobile.screenshot({ path: path.join(OUT, "08-portrait-chordtree.png") });
  report.portraitWindow = { windowCount, switchInWindow, userBtn, sameGridPlacement };
  await mobile.close();
});

report.errors = errors;
console.log(JSON.stringify(report, null, 2));
await browser.close();
