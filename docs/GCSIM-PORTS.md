# Vodyanitsa, Linnea, Kachina and Nefer in our gcsim build

Upstream gcsim (pinned at cc50429) has none of them. Each has an open pull request upstream; since 0.14.7 the site's
gcsim is built with those pull requests applied (`tools/gcsim-patches`, AGPLv3 like gcsim, applied in order by
`tools/build-gcsim.sh`) and with our fixes on top. Teams with them run in gcsim like any other team.

| Character | Upstream pull request (author) | Our patch |
|---|---|---|
| Vodyanitsa | [#3274](https://github.com/genshinsim/gcsim/pull/3274) (Charlie-Zheng) | 0002-vodyanitsa-linnea.patch |
| Linnea | [#2596](https://github.com/genshinsim/gcsim/pull/2596) (comfsim) | 0002-vodyanitsa-linnea.patch |
| Kachina | [#2697](https://github.com/genshinsim/gcsim/pull/2697) (danieldlc01) | 0003-kachina.patch (AdditionalTags API fixed for cc50429) |
| Nefer | [#3285](https://github.com/genshinsim/gcsim/pull/3285) (Matoba004) | 0004-nefer.patch (with its core changes: stamina spec, Verdant Dew rates) |

`0005-port-fixes.patch` holds our changes to them.

Upstream status (14 Dec): Vodyanitsa was merged into gcsim main as #3274 (ba56a09). Its frames are the ones we use,
number for number; the logic matches ours apart from the event rename (OnSpecialReactionContrib) and the Burst bonus
below, which upstream kept additive. Linnea's pull request got fixes on 12 Dec after our port: two are confirmed by the
game and are in `0011-linnea-upstream-fixes.patch` (C6 gives the maximum Field Catalog stacks on the Skill too, as on
Moondrift Harmony; the Burst's healing tables were swapped, 770 x DEF + 1.6 instead of 160% DEF + 770). Not taken: a
hitlag factor on the charged aimed shot (timing only, no second source). Nefer and Kachina pull requests: nothing new.

## Frames

The pull requests' own frame counts (their authors measured them; we did not re-measure). The rotation editor's cancel
table for them comes from the same code. Error bars are the authors'; none are stated in the pull requests.

## Our fixes (0005) and why

- Vodyanitsa's Burst in Song of Ages Past: the pull request added the "Song of Ages Past DMG Bonus" (81.6% at level 9)
  to the Max HP multiplier. The talent table shows it as a bare percentage, not "% Max HP", and Genshin Optimizer's
  sheet applies it as a multiplier on the hit: we do the same (77.7% Max HP x 1.816 instead of 159.3% Max HP, about
  -11% on that hit). Not settled by any public test we found; the Burst is a small part of her damage. Upstream merged
  it additive (#3274, 14 Dec): two sources now disagree, kept as is until a test settles it.
- Kachina's A1 ("After nearby party members trigger a Nightsoul Burst, Kachina's Geo DMG Bonus increases by 20% for
  12s"): the pull request gave it to whoever was on the field. It is hers.
- Linnea's C2: the loop that gives Hydro and Geo members CRIT DMG stopped at the first member of another element.
- Logging the site needs to compute the same run hit by hit: what Lead Vocal / Chorus (Vodyanitsa A4) and Field Catalog
  (Linnea C1) added to each hit ("... proc dmg add" with its amount), Vodyanitsa's C4 Max HP stacks and Nefer's Veils of
  Falsehood as statuses (one per stack), how many Veils Nefer's Burst absorbed.
- Nefer's Phantasm Performance: its EM parts read her EM as each hit lands (the ATK and Shade parts did already); the
  pull request read it as the Charged Attack began, before the Veils absorbed during it raised her EM by 100/200. The C6
  end hit's C1 part is boosted by the Veils like the other Phantasm hits.
- Vodyanitsa's A1 read the gadget list without skipping its empty slots (a crash when a gadget had been removed).

## This site's side

- `core/gcsim/charSpecs.ts`: each state the kit asks for is read off the run: Song of Ages Past (her Skill status), the
  RES shreds and C1/C2 on the hit, Lead Vocal/Chorus on exactly the hits that took a stack and by the amount added,
  Field Catalog the same way (also on a Lunar-Crystallize reaction's parts), Kachina's A1 status and C4 DEF, Nefer's
  Veils at the hit, the Veils her Burst absorbed, her EM buff and C4 shred.
- Kit fixes from the game text found on the way: Linnea C2's +150% CRIT DMG on Million Ton Crush needs no Moondrift
  Harmony; her C4 DEF for herself needs it, as for the active character; Kachina's C4 is for the active character in the
  field, not the party; Nefer's C1 adds 60% of her EM as additive Lunar DMG (as gcsim adds it and as this engine adds
  other Lunar flat DMG), boosted by the Veils; C2's two Veils on her Skill count without Ascendant Gleam (gcsim's
  reading); Nahida's C2 gives Lunar-Bloom DMG +10% CRIT Rate and +20% CRIT DMG on marked enemies (game text).
- Engine-on-gcsim fixes found with these runs: an addition logged after another on the same hit (Shenhe's Quill after
  Lead Vocal) is matched by where the chain of additions ends; a Lunar reaction's own hit takes no proc of another
  reaction's parts logged on its frame; Ayaka's Burst reads buffs at its first hit (gcsim snapshots there, the log's
  source frame is the cast); Columbina's Burst bonus is a modifier that outlasts her domain by a little.

## Checks

`core/gcsim/specials.test.ts` runs each against gcsim, hit by hit (per member within 1%): Vodyanitsa C6 with an HP build
(A4 active) and C0 with Neuvillette, Linnea C2 with Columbina, Kachina C6 with Navia/Xilonen/Zhongli, Nefer C6 with
Columbina/Nahida C2/Xingqiu. Also checked by hand: Linnea C0 and C6 (C6 with Columbina C2 within 1.3% in total: two
reactions on one frame swap parts), Nefer C0 and C2 without a second Moonsign member.

Lauma's own Skill hits are 8-9% under gcsim at low EM: gcsim's A4 is ten times the game's (see GCSIM-QUIRKS.md), the
engine follows the game; from 800 EM on both give 32%.

## Venti's Hexerei passive (0012)

Upstream gcsim (cc50429 and main as of 15 Dec 2026) does not count Venti as Hexerei and has no Witch's Eve Rite:
Temporal Wind's Eulogy. `0012-venti-hexerei.patch` adds both, from the game text: with 2+ Hexerei in the party, while
the Stormeye is up (first tick to the end of the last, 480 f), for 4 s after the active character's own Swirl that
character gets DMG +50% (`venti-hexerei`), and the Stormeye's ticks, plain and absorbed, deal 135%
(`venti-hexerei-stormeye`). `hexerei=0` on Venti turns it off, as on Durin and Varka. It made Venti + Varka teams
+15-18% in gcsim (the site already gave the bonus at all times; in presets it now follows the window). Swirl events only (no
Stellar Swirl): the text says Swirl.

Upstream status (21 Dec): Linnea was merged as #2596 (16 Dec) with later frames than our port: Burst 151 frames
(E after 95, swap 97), Million Ton Crush 124 (jump/dash 70), recast window 0.8 s (marked FIXME upstream), a Normal
Attack in the window also recasts, the aimed shot disabled ("not implemented"). Not taken yet: moving to upstream main
would drop patches 0002 (Vodyanitsa/Linnea), 0009, 0011 and needs frames.json redone for Linnea. Taken:
`0014-breezeborne-party-buff.patch` (#3299): Breezeborne Refrain gave its party Stellar buff only to members in the
slots before its wielder (added in NewWeapon, before the later slots existed); the game and Genshin Optimizer give it
to the party. The buff's modifier key is now `breezeborne-stellar` (gearMods maps `breezeborne`).
