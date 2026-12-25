# chordtree — agent handoff

> written 2026-12-25 by the chordtree session. read this first; it is the app's memory.
> repo: **https://github.com/shortformstudio/chordtree** (public, branch `main`)

## 0. one-line identity

chordtree is an Expo SDK58 music app: a loop staff / piano roll where you place notes, then grow a
deterministic chord-key-cadence **tree** from them and audition/apply harmony variations. it runs
under Expo Go on a phone and as a static web build on cloudflare.

## 1. surfaces — what is canonical, what is stale

| surface | path / url | state |
|---|---|---|
| **canonical source** | `~/Documents/DEVELOPMENT/02-mobile/expo/chordtry` | the only place to edit; metro serves it at `localhost:8094` |
| deploy source (built) | `~/Documents/DEVELOPMENT/06-webhost/chordtree/site/` | regenerated from canonical by `build-site.sh` — never hand-edit |
| wrangler project | `~/Documents/DEVELOPMENT/06-webhost/chordtree/{wrangler.jsonc,build-site.sh,README.md}` | worker `chordtree-mobile`, assets `./site`, custom domain `chordtree.moonpond.org` |
| **live cloudflare page** | https://chordtree.moonpond.org | ✅ **caught up 2026-12-24** — worker `chordtree-mobile` version `de8b06a1`, serving the same build as `site/` (verified: new markers present, retired markers absent, full e2e green against prod) |
| ~~fallback~~ | ~~chordtree.pages.dev~~ | **Pages project deleted 2026-12-23** (user-confirmed, irreversible). do not try to restore it; the worker domain is the only surface |
| github | https://github.com/shortformstudio/chordtree | public, created 2026-12-25, single squashed history start |
| screenshots | `06-webhost/chordtree/shots-2026-12-23/` | build comparisons (`01-dev-…LATEST`, `02-moonpond`, `04-pages-dev-OLDEST`) + every e2e shot |
| qr hub | `~/.config/opencode/code-hub` → http://127.0.0.1:11962 (Expo Summit) | app id `chordtree`, port **8094** |
| other app in this track | `~/Documents/DEVELOPMENT/02-mobile/expo/grass` (id `grass`, port **8097**) | separate, unfinished — see §7 |

**rule:** edit the source → verify → `bash build-site.sh` → (say "deploy") `npx wrangler deploy`
from `06-webhost/chordtree`. `site/` and `dist/` are build artifacts; never edit them by hand.

## 2. run / verify (expected green)

```bash
export PATH=/opt/homebrew/bin:$PATH
# metro (usually already up via the hub)
~/.config/opencode/code-hub/start-hub.sh          # idempotent; --kill to restart
curl -s -X POST http://127.0.0.1:11962/api/apps/start -d '{"id":"chordtree"}' -H 'content-type: application/json'
# gates
cd ~/Documents/DEVELOPMENT/02-mobile/expo/chordtry
npx tsc --noEmit                 # exit 0
npx jest                         # 11 suites, 161 tests
CTRL_SHOTS=~/Documents/DEVELOPMENT/06-webhost/chordtree/shots-$(date +%Y-%m-%d) \
  node e2e/verify-controls.mjs   # 13 checks, 0 console/page errors, writes screenshots
# deploy (publish — confirm with the human first)
cd ~/Documents/DEVELOPMENT/06-webhost/chordtree && bash build-site.sh && npx wrangler deploy
```

`e2e/verify-controls.mjs` is the real gate: chrome/layout, metronome click (counts rendered click
buffers), grid rows, double-tap place/delete, bpm wheel, armed ear, group resize, chordtree solo,
and a portrait pass that proves the **window grid sits at the exact main-grid rect**.
`e2e/verify-tree.mjs` and `e2e/verify-staff.mjs` are **stale** (they reference `range-label`, which
no longer exists) — do not treat their failure as a regression.

## 3. architecture map

```
app/index.tsx            layout + the gridRect measurement (measureInWindow → chordtree window)
hooks/useChordtry.ts     the engine (~2.3k lines): pattern + undo history, bpm, resolution,
                         loopBeats (4/8/16/32), solos, metronome, armed audio→midi, listen-take
                         legacy, chordtree open/variation/commit, marquee status derivation
hooks/useAudioAnalysis   mic → pitch level / detected bpm / note callbacks (web audio)
lib/music/sequencer.ts   steps, LOOP_BEATS, totalStepsFor, resize/move/nudge, clamp helpers
lib/music/chordTree.ts   analyzeHarmonicTree(pattern, resolution, windowStart, loopSteps)
lib/music/{pitch,staff,analysis,chords}.ts
lib/audio/synth.ts       10 procedural voices (rhodes, ethereal, cello, grand piano, choir,
                         xylophone + felt piano, vibraphone, glass pad, harp), wav data-uris
lib/audio/engine.ts      two backends: web AudioContext buffers / expo-audio players + click()
components/              StaffGrid (grid + row math + double-tap), PitchLabels (gutter),
                         NoteBlock/ResizeHandle, ChordTreeWindow (portrait overlay),
                         LoopsBar (bottom bar: bpm · metronome · play/pause · books · tree · save),
                         TempoControl (tap + long-press wheel), MetronomeKey, LoopLengthSelector,
                         ArmEarButton, TreeSoloSwitch, StatusMarquee (2-line + mic ladder),
                         VoiceKnobs (3 dials) + PlayPaddle, InstrumentSelect (‹ › carousel),
                         ScratchBar, Playhead, AnalogHardware (ANALOG tokens, MetalFaceplate, NeonTube)
constants/{colors,typography}.ts   palette + font stack (Avenir Next Ultra Light is the lightest cut)
```

layout order: header (undo/redo … **chordtree** 34px right) → top row (marquee · ear · 4/8/16/32 ·
full-timeline) → **full-bleed grid** → instrument row (‹ rhodes › · attack/delay/volume) →
bottom bar (96 bpm tap · metronome · ▶‖ … books · tree · floppy).

## 4. invariants — do not break these

1. **fixed row height**: `REFERENCE_ROW_PX = 49.5` + `Math.round` in `StaffGrid`. the canvas keeps
   that row size and reveals *more* rows when it grows (desktop 664 px → 13 rows @ 51 px; phones
   clamp to 13). never go back to `height / 13` stretching — notes would jump.
2. **the window borrows the main grid's rect**: `index.tsx` measures `pianoRollFrame`
   (`measureInWindow`, re-measured on resize + `gridRows`, seeded by `guessGridRect`) and the
   chordtree window parks `gridFloat` there with the same gutter (`PitchLabels rows={gridRows}`).
   e2e asserts both canvases are within 2 px. any change to the header/top-row/instrument heights
   is fine — the measurement follows — but never hard-code the window's position.
3. **double-tap = place (empty) / delete (occupied)**: `DOUBLE_TAP_MS = 320`; the second tap is
   swallowed in `downCapture` (capture phase, before NoteBlock sees it) and its click is swallowed
   by `clickCapture` (`CLICK_GUARD_MS = 450`) — without the click guard the second tap's click
   deletes the note that was just placed. the squish-zoom only engages when the second tap *drags*,
   and the zoom's undo fires only on that first real movement; a deliberate delete never arms
   `tapUndoArmedRef`.
4. **solo is two independent switches** (`soloOriginal` / `soloTree`): neither = **both play**;
   colours are always full (blue `rgba(38,124,250)` originals, gold `rgba(255,178,36)` tree) —
   do not reintroduce dimming; the gold layer is parked in the lower half of each lane
   (`boxFor(..., bottom)`) so both stay visible.
5. **group resize** runs through `focusNoteForEdit` — it must never collapse a selection the note
   already belongs to, or the group branch in `resizeNoteAt` silently stops firing.
6. **grid bleeds to both edges**: `bleedEdge ±14` (±10 landscape) exactly cancels the content
   gutter, `frameFlush` radius 0.
7. **RNW a11y quirk**: this react-native-web build does **not** map `accessibilityState` to
   `aria-checked`/`aria-selected`. use a *dynamic* `accessibilityLabel` for state (house style) and
   assert on that in e2e — never on `aria-checked`.
8. **loop beats**: `totalStepsFor(beats, resolution)` sizes the grid; shrinking drops notes past the
   new end (one undo step). `analyzeHarmonicTree` takes `loopSteps`.
9. **armed audio→midi**: `transcribeStep(step)` writes the detected pitch per playback step;
   occupied cells are never overwritten; one undo entry per arm session (`take:arm:<n>`).

## 5. what changed 2026-12-22 → 12-24 (context for any "why is it like this")

- registry repair: the stale `chordtree`:8095 entry was removed; id `chordtree` → port 8094 → `chordtry`.
- group resize fix, blue/gold always-on colours + per-side solo, bpm box = tap + long-press wheel,
  mic ladder in the marquee, ear moved up as armed audio→midi, undo/redo bare in the header,
  4/8/16/32 loop length, metronome click (`AudioEngine.click`), stack-of-books / tree / floppy icons,
  instrument carousel, four new voices, knobs +20% borderless, bottom-bar transport (bpm · metronome
  · play/pause), chevron/expansion removed, grid full-bleed, 34 px wordmark, two-line marquee,
  blue→green ear, chordtree window rebuilt on the main grid rect with scratch row + editing.
- local stale builds trashed; Cloudflare Pages project deleted (see §1).

## 6. gotchas

- **metro died?** hub tracks processes but a machine restart kills them: `start-hub.sh` then
  `POST /api/apps/start` for `chordtree` and `grass`; poll `/api/status` until `online=true`.
  (`curl` from the shell tool is sometimes intercepted by context-mode — use `ctx_execute`.)
- **`/index.bundle` 404s** on this app — it is expo-router: use the `src` from `/` or the
  manifest's `launchAsset.url`.
- **e2e strict locators**: there are now *two* `solo-original-button`s when the portrait window is
  open — scope with `[data-testid="chordtree-window"] …` or `.first()`.
- **the deployed page renders inside a phone-stage shell on desktop** (392×846 centred), so gates
  must measure against `#root`, not `window` — and a phone-sized stage yields ~43 px rows where a
  full-height desktop yields ~51 px. `verify-controls` already does both.
- **group resize deltas can differ by 1 px** (edge rounding on a wider canvas) — the assertion
  allows ≤1 px, do not tighten it back to equality.
- **wordmark cannot get thinner**: Avenir Next Ultra Light / weight 100 is the lightest cut in
  `constants/typography.ts`; thinner needs a new font file.
- git history starts 2026-12-25 (`96720b4`); `dist/`, `.expo/`, `node_modules/` are gitignored.

## 7. open items

1. ~~deploy~~ **done 2026-12-24**: `cd 06-webhost/chordtree && bash build-site.sh && npx wrangler deploy`
   → worker `chordtree-mobile` v `de8b06a1` on chordtree.moonpond.org. re-run that pair for every
   future change; confirm with the e2e against prod:
   `CHORDTRY_URL=https://chordtree.moonpond.org CTRL_SHOTS=/tmp/chordtree-live-shots node e2e/verify-controls.mjs`.
2. **grass** (`02-mobile/expo/grass`) — separate track, mid-edit, *not* shipped: source
   `meadow/source.html` has dark-mode fade, `#hud-title`, top-centre logo slot, drop-tray CSS,
   corridor anchoring and the proximity-pill removal; still owed: dock restructure + hand tray,
   paper airplane replacing the kite, connect panel (QR/copy/share), corridor ambience + typography,
   title/logo markup, then `node scripts/build-meadow.mjs` → `src/meadow.ts`. the logo is **on
   hold** (human rejected the first cut; candidates in `/private/var/folders/…/T/opencode/grass-logo/`).
3. not asserted by e2e: lengthen/delete *inside* the chordtree window (wired via `editing`, eyeball
   it), and the four new voices' actual sound (only waveform properties are tested).
