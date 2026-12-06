# Vesna in our gcsim build

Upstream gcsim (pinned at cc50429) has no Vesna and no pull request for her. Since 0.14.9 the site's gcsim is built with
our implementation, `tools/gcsim-patches/0006-vesna.patch` (`internal/characters/vesna`, AGPLv3 like gcsim, not sent
upstream). Teams with her run in gcsim like any other team.

## What comes from where

| Part | Source | Error |
|---|---|---|
| Multipliers, base stats, ascension | game tables (our `data/characters/Vesna.json`, GO + Yatta; checked against nanoka.cc before) | exact |
| Armed for Action, Windborne Sword levels, the Lv. 3 limit, Spirit Blades in Radiance as Stellar Swirl DMG, A0/A1/A4, C1/C2/C4/C6 | game text | as written |
| Sword Essence: 2 from The Art of Victory, 1 per 6 Wind Pinions (N3, N6, Charged and Plunging Attacks summon 2, other Normal Attacks 1), 1 from the Burst, 1 per Windborne Sword | Prydwen's Vesna guide (review) | as stated |
| The Art of Victory, N1, Charged Attack, Windborne Sword Lv. 1-3 (sword hit, Spirit Blades), Burst frames | Prydwen's combo clip (E N1C E N1C E Q E N1C E N1C E), 30 fps: one video frame is two game frames | about ±3 |
| N2-N6 frames | not in any clean footage: estimates | unknown |
| Gauge and ICD | none published: Normal/Charged Attacks 1U Normal Attack ICD; Skill hits and Wind Pinions 1U Skill ICD; Spirit Blades 1U Skill ICD, in Radiance no gauge (as gcsim's other direct Stellar Swirl hits) | assumption |
| Energy | 4 Anemo particles from The Art of Victory | assumption (no source found) |
| Sword Essence limit | none modelled (the rotations use at most 3) | — |

Not modelled: C6's Windborne Sword: Transpose (its rows are not in the kit either); her shield-less interruption.

## Checks

- This engine against gcsim, hit by hit: the Vesna preset (below) 0.0% for every member; Vesna with C6 Faruzan / Odette /
  Cryo Traveler under the test gear 0.0%. Both use the same game multipliers, so this checks the mapping, not the kit.
- Against the game: the preset's rotation is 19.2s in gcsim, Prydwen's is 19s.

## The preset

"Vesna / Faruzan C6 / Odette / Cryo Traveler": Prydwen's "Vesna Premium" team and rotation (Faruzan EQ > Traveler E N1 C
Q > Odette EE > Vesna E N1C E N1C E Q E N1C E N1C E) with that guide's gear (Vesna Emberwell + Scarlet Proof, Faruzan
Favonius Warbow + Viridescent Venerer at 165% ER, Odette Silver Light + Heart of the Furnace, Traveler Exaiphanes Blade
+ Tenacity of the Millelith). KQM has no Vesna guide yet, only an infographic listing the same members (Vodyanitsa as the
other option). The sample is `core/presets/fixtures/gcsim-vesna.json` (GEN_VESNA=1 in `core/presets/vesnaGen.test.ts`).

## Found on the way

- Stellar Swirl reaction parts now match gcsim: Cryo Resonance's CRIT Rate is read off gcsim's rolled crit of each part
  (a part lists its contributor's stat modifiers only); a vortex Detonation's multiplier (2 or 3) is logged by our build
  instead of counted from the window's own reactions; the reaction hit's RES modifiers (Viridescent Venerer's Cryo
  shred) apply to every part. This was the "Sucrose's Stellar Swirl -5..-9%" gap of the Odette teams.
- The Cryo Traveler's Stellar Jubilee (party Stellar Base DMG +0.35% per 100 ATK, max 7%) and Lucent Ice (EM +8% of
  ATK, max 160) are in her kit now; her Radiance-dependent Charged Attack and Burst rows are not yet (gcsim's damage is
  used for them).
