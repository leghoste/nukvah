# Anastasya and Danica in our gcsim build

Upstream gcsim (pinned at cc50429) has neither of them, and no upstream pull request exists for either (19 Dec). Our
implementation is `tools/gcsim-patches/0013-anastasya-danica.patch` (AGPLv3 like gcsim). Talent tables come from
Snap.Metadata (the same data the site's kits use, see `tools/import-snap.py`); the mechanics follow the in-game talent
texts. Numbers the game text does not state are assumptions, listed below. The site marks both characters with the
wrench badge until a second source confirms the kits.

## Assumptions (no source states them yet)

| What | Value we use | Where |
|---|---|---|
| Danica: Will to Cleanse maximum | 100 | `danica.go` willMax |
| Danica: Will gained per qualifying hit | 25 | willPerHit |
| Danica: other characters' hits add Will | at most once per 1 s | willOtherICD |
| Danica: Storm Anchor coordinated attack ICD | 90 frames | coordICD |
| Anastasya: Seal ends after | 5 Stellar Glimmer hits, or its duration | `anastasya.go` sealHits |
| Anastasya: Crown attack cadence | one attack every 2 s | crown timer |
| Particles | Anastasya 4, Danica as Snap's energy data | Skill callbacks |

## Frames

Measured on 19 Dec from ten gameplay videos (60 fps; BowTae's clips show his gamepad presses, so press-to-hit is exact
to a frame). Values not listed are estimates.

| Action | Measured | In our build |
|---|---|---|
| Anastasya hold Skill | hit 45 after press, can act on the same frame | hitmark 45, all actions 45 |
| Anastasya Blessed Spear 1 > 2 > 3 | 21, 27 frames; 3-Hit is a delayed pillar ~29 after the press, still lands if dashed out of at 20-23 or walked out of at ~10 | attack cancels 21/27, 3-Hit hitmark 29, dash/jump 21, walk 10 |
| Anastasya Burst | cutscene 2-3 after press, control back at 109-111, hit ~117 | actionable 110, hit 117 (both Bursts) |
| Anastasya unsealing presses | act again 41 (first) and 48 (second) after the press, second hits ~33 | Triumph 41, Doom 48, both hit at 33. The two presses look different on video; which is Triumph and which is Doom is our reading |
| Danica Skill | hit ~14 after press, cooldown 18.0 s (HUD) | hitmark 14, cooldown 18 s |
| Danica Burst | cutscene 98-99, big impacts ~104 and ~160 | actionable 100, hits 104/118/130/142/160 (middle three estimated) |
| Danica Charged Attack | a spin every 26-27 | spins at 27, 54 |

Not visible in any clip: Palestar Crown cadence, Love vs Honor on screen, Will to Cleanse gauge, Will to Protect/Purge,
Attendant Form length, particles, Burst cooldowns, Danica's Normal Attack presses. Anastasya's tap Skill, bow Normal
Attacks, Spear 4-5, aimed shots and Danica's Normal Attacks are estimates (a generic bow / claymore). The other three
party members stay sealed ~170 frames after Anastasya's Burst in the clips, consistent with the seal ending on her
Normal Attack hits. A DPS-dummy video with a per-character damage overlay (TpjoIcOtxio) could still pin the Crown
cadence by OCR.

## Checks

- `web/src/core/gcsim/stellar73.gcsim.test.ts` runs four teams (Anastasya Honor, Anastasya Love, Danica DPS, C6) in
  gcsim and in the site's engine and compares damage per member: within 3% required, every hit within 0.5% on 19 Dec.
- `tools/gcsim-frames/survey_patched.py anastasya <weapon> danica <weapon>` measures the patched characters' action
  lengths with the gcsim CLI and writes survey entries; their tables were merged into `web/src/data/frames.json` by hand
  (`build_frames.py` would mark the older patched characters approximate again).

## Gotchas found on the way

- gcsim statuses and stat modifiers share one key namespace: a modifier with the same key as a status makes
  `StatusIsActive` true for good. Modifier keys here end in `-mod`, `-bonus`, `-cd`.
- Stellar hits (Stellar Conduct / Stellar Swirl direct damage) take reaction bonus, not DMG%: bonuses meant for them
  must be `ReactBonusMod`, or gcsim drops them silently.
- Flat damage added inside an attack (Danica C2 chorus) is logged as "Danica C2 proc dmg add" so the site's engine can
  pair it; without that the engine never sees it.

## Rebuilding

`.cache/gcsim` at a local commit of cc50429 + patches 0001-0012, with 0013 applied uncommitted; edit there, then
`GOTOOLCHAIN=go1.27.0 bash tools/gcsim-gen/redo-patch.sh` regenerates the patch and the wasm.
`tools/gcsim-gen/new_char.py` scaffolds a new character (keys, shortcut, catalog stats, talent rows).
