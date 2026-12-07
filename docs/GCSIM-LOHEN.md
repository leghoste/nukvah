# Lohen in our gcsim build

Upstream gcsim (pinned at cc50429) has no Lohen and no pull request for him. Since 0.14.10 the site's gcsim is built
with our implementation, `tools/gcsim-patches/0007-lohen.patch` (`internal/characters/lohen`, AGPLv3 like gcsim, not
sent upstream). With him, every character of the site runs in gcsim.

## What comes from where

| Part | Source | Error |
|---|---|---|
| Multipliers, base stats, ascension, Masterstroke 13s, Joy +17 a hit, Will to Win +20 from 10x Base ATK, A1 +60 from 30x, the Burst's +1.65s | game tables (our `data/characters/Lohen.json`: the Skill's hidden rows 12-15, passive1) | exact |
| Masterstroke, Etched Into Bone and Soul (3 a Masterstroke, Will consumed), High Spirits, A4, Hexerei Secret Rite, C1/C2/C4/C6 | game text | as written |
| Joy full after 6 Normal/Charged hits (2 N1C), Will from teammates' damage instances, Cryo from his Masterstroke attacks at most 6 times every 5s | KQM's Lohen guide, Prydwen's review | as stated |
| N1C string (~50 frames: N1 hit ~8, Charged Attack 18 after N1, its hits ~8 and ~14, next N1 ~34 after it), Etched (hits ~28/36/44/52, next action ~80) | Prydwen's combo clip, 30 fps (one video frame = two game frames) | about ±3 |
| Unforeseen Strike, N2-N5, the Burst's frames | not in the footage: estimates | unknown |
| Energy | 5 Cryo particles from Unforeseen Strike (KQM's ER assumption: "5 Cryo particles on average per field time") | as stated |
| Gauge | Masterstroke attacks 1U within the 6-in-5s limit; Etched and the Burst 1U on the Skill/Burst ICD | assumption |

Not modelled: C6's extra Etched uses beyond the fourth and its Joy refill.

Stamina (7 Dec, `0008-lohen-stamina.patch`): in Masterstroke his Charged Attack costs 10 (the Skill's table, row
"Charged Attack Stamina Cost"), outside it the polearm's 25. Before, every Charged Attack cost 25, so a long N1C string
ran out of Stamina and stalled: found against Conquer30's DPS Test Dummy++ run (video fEKfzZVUI50), where the
KQM-style string fits in one Masterstroke.

## Checks

This engine against gcsim, hit by hit (`core/gcsim/specials.test.ts`): Lohen C2 with Bennett / Xiangling / Sucrose
0.0%; by hand Lohen C0 and C6 with Durin / Nicole / Citlali within 0.2% (Durin's "Dragon of Dark Decay" hits are not
matched to his kit's rows: gcsim's damage is used for them, a gap of Durin's mapping, not Lohen's).

KQM's optimized combo (E 2[N1C] E/Q 6[N1C] E 6[N1C] N1 E) fits in 13s only with N1C strings near 45 frames; ours are
50 as measured on Prydwen's clip, so the third Etched may fall outside Masterstroke in a long script.
