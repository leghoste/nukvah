# Updating Nukvah for a new game patch

The order matters: each step reads what the one before wrote. Run everything from the repository root unless a step
says otherwise. Every data source is read from its own repository or site; nothing is typed in by hand.

## 1. Game data from Genshin Optimizer

1. Update the GO clone: `git -C .cache/go pull` (sparse clone of github.com/frzyc/genshin-optimizer, MIT).
2. Update the live roster, `tools/live-roster.json`: only characters, weapons and sets that are in the live game (HoYoWiki
   lists). GO adds characters early and keeps placeholders; beta content stays out.
3. `node tools/import-go.mjs` → `web/src/data` (characters, weapons, sets, curves, en/ru names).
4. `node tools/audit-roster.mjs` lists what is new or gone.

### Items GO does not have yet

Until GO adds a new version's characters, weapons and sets, `python -X utf8 tools/import-snap.py` writes them from
Snap.Metadata (game tables and texts, MIT; see the script for the clone command) after `import-go.mjs`, and
`python -X utf8 tools/build-assets-snap.py` their icons. Their weapon and set effects are written by hand in
`tools/go-gear/manual.py` (`build.py` keeps them while GO lacks the item). Take the keys out of `ITEMS` once GO has them.

## 2. Weapon passives and set effects

```
cd web && npx vitest run --config ../tools/go-gear/vitest.config.mts   # -> tools/go-gear/go-gear.json
python -X utf8 ../tools/go-gear/build.py                                  # -> web/src/data/gear.json
```

`build.py` prints conditions without a label (add them to `tools/go-gear/ru.json`). Its `VALUE_FIX` and `PROC_ADD` hold
corrections of GO's data, each confirmed by two other sources; check them against the new GO data.

## 3. Kits for new characters

1. Port the kit from GO's sheet (`.cache/go/libs/gi/sheets/src/Characters/<Name>`) into `web/src/core/kits/<Name>.ts`
   (see a recent kit for the pattern; `extendGeneric` gives the talent rows).
2. Check it against gcsim when gcsim has the character: add a team to `web/src/core/verify/gcsimTeams.ts`, run it in
   the browser or under Node (`core/gcsim/gcsimRun.test.ts` loads gcsim's wasm), compare the hits.
3. Add the character's gcsim status mapping to `web/src/core/gcsim/charSpecs.ts` if its buffs show in gcsim's statuses.

## 4. gcsim

1. Pick the gcsim commit with the new characters; bump `SHA` in `tools/build-gcsim.sh` and the commit in the AGPL
   notice in `web/src/app/GcsimPanel.tsx` (both must name the same commit).
2. `bash tools/build-gcsim.sh` (Go ≥ 1.27) → `web/public/gcsim`; the Pages workflow runs the same script.
3. Frame data: re-measure the new characters with gcsim's wasm (each action alone, its length, hit offsets and hitlag)
   into `tools/gcsim-frames/data/gcsim-frames-survey.json`, then `python tools/gcsim-frames/build_frames.py` →
   `web/src/data/frames.json`. Characters gcsim lacks keep a same-weapon stand-in's frames, marked approximate. Characters
   our own patches add to gcsim (`tools/gcsim-patches`) are measured with `tools/gcsim-frames/survey_patched.py`
   and merged into `web/src/data/frames.json` one by one (see docs/GCSIM-ANASTASYA-DANICA.md).
4. Weapons/sets gcsim lacks: `GCSIM_LACKS` in `web/src/core/gcsim/config.ts`.
5. The presets' gcsim samples with the KQM gear: `cd web && GEN_KQM=1 npx vitest run src/core/gcsim/gcsimRun.test.ts -t "write the KQM"`.
6. Constellations a preset's rotation covers only in part (the calculator marks them and offers another preset):
   `GEN_CONS_GAPS=1 [CONS_SHARD=i/3] [CONS_ONLY=<preset id>] npx vitest run src/core/gcsim/consGaps.gen.test.ts`, then
   `GEN_CONS_GAPS=merge npx vitest run src/core/gcsim/consGaps.gen.test.ts` → `web/src/data/presetConsGaps.json`. Every
   new preset needs it (`consGaps.test.ts` lists the ones not checked); after a change to the samples or the kits, all.

## 5. Recommendations and enemies

- KQM guides: read keqingmains.com's quick-guide sitemap in the browser into `tools/kqm-recs/kqm.json` (see
  `tools/README.md`), then `python -X utf8 tools/kqm-recs/build.py` → `web/src/data/recs.json`; it prints names it could
  not match.
- Enemies: `python -X utf8 tools/enemies/extract_gcsim.py`, refresh `tools/enemies/ambr-monsters.json` from Project
  Amber in the browser, then `python -X utf8 tools/enemies/build.py` → `web/src/data/enemies.json` (only enemies both
  sources agree on).

## 6. Check and ship

```
cd web
npx tsc -b
npx vitest run                       # everything, gcsim tests included when web/public/gcsim exists
npx vite build
```

The gcsim tests compare this engine with fresh gcsim runs (presets, custom teams, the KQM-gear presets, several
enemies); `web/src/core/verify/aspirine.test.ts` with genshin.aspirine.su. Push to `main`; GitHub Actions deploys to
Pages. Check https://leghoste.github.io/nukvah/ and the Actions page after a push.
