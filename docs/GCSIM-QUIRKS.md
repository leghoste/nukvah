# gcsim quirks and how the engine treats them

The engine follows the game text where gcsim (commit cc504297, `tools/build-gcsim.sh`) disagrees with it. Each entry
says what gcsim does, what the game does and the difference on the hits it touches. Entries marked RESOLVED were
pairing problems on this engine's side and are kept as a record.

## Checking locally (web/, gcsim built first)

- one preset, per hit: `DBG_PRESET=<id> DBG_CONS="Navia:6" [DBG_MEMBER=i] [DBG_AT=f] [DBG_LOG=re@a-b] [DBG_LOGW=n] [DBG_CONDS=1] npx vitest run src/core/gcsim/debugRun.test.ts`
- every preset member at C0..C6: `CONS_CHECK=1 CONS_SPEC=2 CONS_SHARD=i/4 CONS_OUT=<file> npx vitest run src/core/gcsim/gcsimRun.test.ts -t "constellations of every preset"`
- any team: `SPECIAL=ad SPECIAL_AD="Durin:1,Furina,Bennett,Xingqiu|<gcsim script>" npx vitest run src/core/gcsim/specials.test.ts -t "ad hoc"`
- every action of some characters alone: `AUDIT=1 AUDIT_CONS=<c> AUDIT_CHARS=Nicole,Navia AUDIT_OUT=<file> npx vitest run src/core/gcsim/actionAudit.test.ts`
- the editor's timing estimate (cooldowns, charges, resets, free uses) against gcsim for every character at C0..C6: `CHARGES_AUDIT=1 [CHARGES_CHARS=Xiao,Xianyun] [CHARGES_CONS=0,6] [CHARGES_DBG=1] CHARGES_OUT=<file> npx vitest run src/core/gcsim/chargesAudit.test.ts`
- gcsim's own cooldowns (length and start, every move, C0..C6) into data/cooldowns.json: `GEN_CDS=1 [GEN_CDS_CHARS=a,b] npx vitest run src/core/gcsim/cooldowns.gen.test.ts`

## Entries

- Wanderer C2: gcsim gives the Burst bonus as all-DMG during the Burst animation, so a Normal hit landing inside it gets +184%; game text: Burst DMG only. Engine follows the game (-39% on that one hit vs gcsim).
- Mavuika C6: gcsim has the Flamestrider-form Ring at 400% ATK; game data and text say 500%. Engine uses 500% (that hit +25% vs gcsim).
- Mavuika C5: gcsim scales Flamestrider Normal Attack rows with the Normal Attack talent level; in the game they are rows of the Skill. Engine uses the Skill level (those hits higher than gcsim at C5).
- Klee Hexerei passive (Boom Badges, Charged with spark x1.15/1.3/1.5): gcsim cc504297 has no Hexerei code for Klee; engine applies 3 badges by default in a Hexerei team (Klee.spark +50% over gcsim).
- Nicole: RESOLVED 2 Dec. Projections dealt by other characters are kit rows now (HitDef.lend, engine/rows.ts: the dealer's ATK and element, Nicole's Burst level, Hexerei +300% of Nicole's ATK only for a Hexerei dealer), no DMG type (gcsim AttackTagNone), no reactions (0U). Her own Guidance is A4's on or off the field (her hits were -11..-14%). The C4 first-hit note below no longer shows in the solo audit (C1..C6 ok).
- Escoffier C1 solo: gcsim counts 'all party Hydro/Cryo' with 1 member; engine needs 4 (game text). Audit artifact.
- Wriothesley C2 (Revelation): gcsim applies Normal x1.25 / Charged x1.3 whenever the Skill is on, without the "5 Prosecution Edict stacks" check the text (and its own Stellar-Conduct branch) has. OPEN: the first fists of a Skill (stacks < 5) pair through the fallback with default conds (5 stacks), so the engine is +2..12% on those hits vs gcsim and vs the game. Needs a way to pair a row at gcsim's multiplier while keeping the read stacks.
- Wriothesley C2 Revelation: gcsim x1.25/x1.3 before 5 Edict stacks (kit simSpecial pairs it; engine -20% on those fists, by the game text)
- Kirara C6: gcsim gives Physical +12% too (kirara.go c6Buff PhyP); game text says All Elemental DMG. Engine keeps elemental only: physical normals -10.7% vs gcsim at C6 by design.
- Mona C1 (after Witch's Homework): single EC/Swirl ticks +7.6% vs gcsim in ad hoc Mona:1 teams though conds say 0.15 (c1Active true, c1OffField false); gcsim seems to drop the react bonus on some delayed ticks. Party effect <1%. Not resolved.
- Sigewinne: gcsim reads Burst DMG at the Normal Attack talent level (burst.go burstDMG[c.TalentLvlAttack()]); engine uses the Burst level: +17.6% at C5+ by design (simTalent pairs the rows).
- Sayu C2: gcsim's sayu-c2 attack mod covers every Elemental Skill hit (Windwheel roll too), game text names the Whirlwind Kick only. Engine: kicks only, roll -2.2% vs gcsim by design.
- Ororon C2: gcsim caps the total at 32% (min(0.08*tag, 0.32)); text: 8% + up to 32% more.
- Aloy: gcsim raises a talent level at C3/C4 (auto -17% vs gcsim), in the game her constellations are empty. Engine right.
- Mizuki C6 (Revelation): gcsim uses max() instead of min() for the EM-based crit (cons.go c6RevelationUpdate), so it always gives at least CR 20% / CD 80%. Engine caps as the text says: -34% vs gcsim at C6 by design with low EM.
- Lauma A4: gcsim gives her Skill 0.4% DMG per point of EM (asc.go a4Init `min(0.004*em, 0.32)`, EM read once as the run starts), the game 0.04% (game data 0.0004, cap 32% at 800 EM; text quoted by KQM and Icy Veins). Upstream gcsim d893c42 (5 Dec) still has 0.004. Engine follows the game: her press, held and Frostgrove Sanctuary hits are 8-9% under gcsim below 800 EM (1-star test gear), equal from 800 EM on. The ad hoc Lauma cases in specials.test.ts give her 800+ EM for that reason.
- Lauma A1 (Ascendant Gleam): gcsim gives Lunar-Bloom CRIT +10% / +20% at all times (asc.go a1Ascendant, no status check); the game for 20s after her Skill, as at Nascent Gleam. Engine: cond Lauma.a1AfterSkill, read off gcsim's `light-for-the-frosty-night`. No difference in a rotation that uses her Skill every 12-15s.
- Lauma A1 (Nascent Gleam): RESOLVED 6 Dec, an engine gap. The party's Bloom, Hyperbloom and Burgeon crit at 15% / 100% for 20s after her Skill were missing (those reactions -13% vs gcsim in teams with one Moonsign member). CRIT DMG of these reactions is now capped at 100%, as every effect that lets them crit fixes it there (Nahida C2 with Lauma A1: 35% / 100%). Held Skill's Lunar-Bloom hit pairs by its Verdant Dew (retry 3/2/1).
- Durin: RESOLVED 6 Dec, pairing. His form was never read from the run, so Dragon of Dark Decay hits stayed unmatched (counted as gcsim's raw damage) and Dark Vaporize/Melt lacked A1's +40%. Now (charSpecs durinForm): the form is the latest Burst's while its dragon is out, else the one his Skill chose (gcsim's log keeps no end for statuses a recast deletes, so the latest add wins); A1 Dark from the Dark Burst's first hit on, not from the Skill; A1 White RES per element as the enemy has it (durin-a1-<element>); C6 DEF -30% stays on an enemy for its 6s after a switch to Dark. Burst rows are of their form (Purity in White, Darkness in Dark). Ad hoc cases Durin:2 Dark and Durin:6 White then Dark: 0.0%.
- Durin C1 next to Furina: RESOLVED 2 Dec. Two causes: the C1 addition went to the first of Furina's hits on a frame (now the hit whose flat DMG is the log's before+addition), and Durin's ATK in gcsim keeps Bennett's field for 2s after he leaves it (the amount now comes from the run, Durin.c1Amount). Ad hoc Durin:1,Furina,Bennett,Xingqiu all 0.0%.
- Mizuki: Dreamdrifter Swirl bonus is for the party (kit had self); C1 takes any member's Swirl, EM as the mark was placed (told c1Em); Revelation addition uses EM at the hit (told revEm); C2 shred lingers 1s (told c2ResUp).
- Sucrose A1 holder told by the run (a1Held). Bennett,Sucrose,Fischl,Xingqiu reactions -2..-9%: RESOLVED 2 Dec, the A4 EM came from the next hit listing the status (stale value); now from the log 'sucrose a4 triggered' (em snapshot). All 0.0%.
- Prune: A1 hammer is of the Swirl's element and Burst DMG (kit had Anemo/other); C2/C4/C6 added.
- gcsim talent-level slips (engine by game table): Flins Manifest Flame Charged at Normal Attack level (it is a Skill row); Iansan Swift Stormflight at Skill level (it is a Normal Attack row). simTalent for matching.
- Chasca Multitarget Fire tap: gcsim uses Normal Attack N1 multiplier (88.2% at lv9) instead of the Skill's Tap DMG (61.2%): -30.6% by design, at C0 too.
- Mualani C1: gcsim spends the +66% HP on the first Bite of any momentum (game: first Surging Bite); paired via simInc, engine without the bonus there (by design, shows as a deficit on that hit).
- Alhaitham Burst: gcsim takes the EM part at the Skill level (burst.go burstEm[c.TalentLvlSkill()]); game: both parts at the Burst level. At C3/C4 (Skill 12, Burst 9) Burst hits are -3..-6% vs gcsim by design; equal again from C5.
- Alhaitham Projection Attacks: gcsim fixes the EM part (FlatDmg) when the attack is queued, at the Normal hit that triggers it, and the other stats at the hit. An EM buff that ends in between (Gilded Dreams 4pc) leaves gcsim's EM part higher: one projection -4.6% in the former Alhaitham/Nahida/Fischl/Kuki preset (alhaitham-quicken) at C2+. Engine uses EM at the hit.
- Zhongli C1+: gcsim keeps ONE stele snapshot (stele.go steleSnapshot, the last cast) for every standing stele; KQM TCL Evidence Vault "Zhongli Pillar Snapshot" (tested 2.5): at C1 each stele snapshots on its own cast. Engine per stele; a stele raised before the pass takes the pass's own stele's snapshot (steady state). In a loop's first pass the previous stele is the sim-start one, so the first tick of the pass differs from gcsim (+5.8% on one 2k tick in yoimiya-yunjin C1).
- Navia (fixed 2 Dec, not a quirk): the Surging Blade a firing summons takes that firing's Shrapnel bonuses (DMG +15%/stack over 3: Fandom gameplay note + gcsim + GO; C2 CRIT Rate and C6 CRIT DMG: gcsim, and the text names the whole Ceremonial Crystalshot). Kit had none on the Blade (-49.6% at C6).
- Matching fixes 2 Dec: Citlali C1 blade and any "<X> proc dmg add" that logs before+addition (Durin C1) go to the hit whose flat DMG equals before+addition when one character has several hits on a frame (Furina's Burst and a Salon Member); Shenhe's quill amount is taken from the run for every hitter (Kazuha's snapshotting Burst DoT kept a cast-time quill); Kuki C6 status mapped (kuki-c6); Durin C1 amount from the run (Durin.c1Amount: his ATK keeps Bennett's field 2s after leaving it).
- Fischl Hexerei (fixed 2 Dec): gcsim keeps a standing fischl-hexerei-atkp/-em modifier on every other member that gives nothing unless Fischl's own 10s one is up; reactions list no modifiers, so the engine reads Fischl's own status for them (Bennett's Overloaded was +50% with the +90 EM).
- kitMods (fixed 2 Dec): a valued modifier goes to the condition it fits best, not the first within 2% (Nicole's Guidance 300 ATK was taken for her Grace's 306).
- Furina's Fanfare DMG bonus on a snapshotting summon (Oz): gcsim applies it as a live attack modifier at the hit; the engine takes Furina's Fanfare at the summon's snapshot. -1.0% on one Oz hit in an ad hoc Nicole/Fischl/Furina/Bennett run. No TCL evidence either way found; left as is.
- Not reproduced on 2 Dec with fresh ad hoc runs: Xiangling -1.8% with Mona C6, Mona C1 EC/Swirl +7.6% (both 0.0% in Xiangling/Mona:6/Bennett/Xingqiu and Mona:1/Fischl/Sucrose/Xingqiu).
- Witch's Revelation (RU «Пророчество ведьмы», 2 Dec): the seven characters' changed talents and constellations are read from the game text (Yatta `descriptionBuff`), checked against Fandom and gcsim. Added: Cyno C1/C2 Together We Rise («Восхождение с солнцем»: EM +200 from entering Pathclearer in Radiance: Stellar-Conduct, handed to the member who comes on; C2 Stellar-Conduct DMG +16% a stack), Qiqi and Diona in Radiance: Stellar Swirl (Cryo Swirl / Stellar Swirl +50% / +40%, new key `swirl_<element>_dmg_`), Qiqi C2 ATK +50% in either Radiance (gcsim cons.go), Yae C1 needs Cryo in the party. gcsim runs: Qiqi's Herald ticks keep the stats of the cast (gcsim snapTick), Polestar Field modifiers are no longer read as someone's constellation (they matched Cyno's C2 Electro +20%). Wriothesley C6 Stellar-Conduct icicles: the game data says 20% of the original DMG, Fandom still shows 60%; the engine uses the game's 20%.
- Characters gcsim lacks (4 Dec, version 0.13.4): Mitya, Valeriy, Lohen, Vesna, Nefer, Linnea, Kachina, Vodyanitsa (open gcsim PRs exist for Nefer, Vodyanitsa, Kachina, Linnea; none for the other four). A team with any of them is no longer run in gcsim at all: the old same-weapon stand-in (Mitya as Yae Miko, Valeriy as Keqing) dealt its own kit's damage and gave its own buffs, and the page showed that as the team's DPS (a user's Mitya C2 team read 67k DPS). The rotation panel now says who gcsim lacks; the per-hit table and the presets' own rotations (Zibai/Linnea) stay. `charFromGcsim` skips the approximate frame entries (it named Yae's key "Mitya").
- Gear logged per stack (4 Dec): gcsim keeps some stack effects as one modifier per stack (Whitelake Frostfeather: whitelake-frostfeather-atk-1, -2, -3, one stack's 8% ATK each); gearMods adds those up instead of taking the largest (Odette had 1 stack instead of 3, -9%).
- Reaction bonuses are logged apart from the stat modifiers (4 Dec): Heart of the Furnace 4-piece Stellar DMG for the party (furnace-4pc-react), Disenchantment in Deep Shadow (disenchantment-4pc-dmg), Kagura's Verity's Stellar part sit in the hit's modStats next to 'react-bonus' with an `amt`, never in its mods; gearMods reads them too (Yae's Stellar-Conduct Sesshou Sakura was -22%: Furnace's team bonus never switched on). Odette/Keqing/Sucrose/Yae with KQM gear, looped: -20.0% before, -0.1% after (gcsimCustom.test.ts).
- Mitya is in our gcsim build (4 Dec, 0.13.5): tools/gcsim-patches/0001-mitya.patch, sources and error bars in docs/GCSIM-MITYA.md. Teams with him run in gcsim again; Valeriy, Lohen, Vesna, Nefer, Linnea, Kachina, Vodyanitsa still block a run.
- Radiance for gear (4 Dec): GO's `flags.radiance` was read only for Witch's Revelation characters, so the Stellar characters' own Radiance (Mitya, Valeriy, Alyosha: Stellar-Conduct in a Polestar Field; Odette, Sandrone: their state; Vesna: Stellar Swirl) never switched on gear that asks for it (Starsealed Edict's Stellar-Conduct CRIT DMG: Mitya's Stellar hits were -8.1% against gcsim). kits/util.ts radianceOf.
- Known gap: Sucrose's Stellar Swirl hits in Odette teams are -5..-9% and its vortex Detonation -5..-21% against gcsim (seen with Odette/Keqing/Yae and Mitya/Odette/Diona); small totals, not chased yet.
- Valeriy is in our gcsim build too (4 Dec, 0.13.6), same patch (renamed 0001-mitya-valeriy.patch); Offensive Directive is logged per hit as "Valeriy Offensive Directive proc dmg add" (the fixture lists it as proc:valeriy-offensive-directive), the Momentum the Mortar consumed as "offensive directive" (counter VM). Lohen, Vesna, Nefer, Linnea, Kachina, Vodyanitsa still block a run.
- Vodyanitsa, Linnea, Kachina and Nefer are in our gcsim build (6 Dec, 0.14.7): the open gcsim pull requests #3274,
  #2596, #2697, #3285 as patches 0002-0004, our fixes in 0005 (Vodyanitsa's Burst bonus as a multiplier, Kachina's A1 on
  herself, Linnea's C2 loop, Nefer's Phantasm EM at the hit, logging for the site). Details, mapping and checks in
  docs/GCSIM-PORTS.md. Lohen and Vesna still block a run.
- Proc chains (6 Dec): several "... proc dmg add" on one hit log each its own `before`; the hit's flat DMG is where the
  chain ends (fixture endOf), so a proc is matched to the right one of several hits on its frame. Each proc's amount is
  kept on the hit as modStats['proc:<name>'].amt, and on a Lunar reaction's parts (contribInfo) when logged as they are
  worked out.
- Ayaka's Soumetsu snapshots at its first hit (QueueAttack's snapshot delay = burstHitmark), not at the cast its log's
  source frame names; Columbina's Burst bonus (columbina-q-buff) outlasts the domain status by up to its renewal period.
- Vesna is in our gcsim build (6 Dec, 0.14.9): tools/gcsim-patches/0006-vesna.patch, sources and error bars in
  docs/GCSIM-VESNA.md; her preset is Prydwen's premium team. Lohen still blocks a run.
- Stellar Swirl parts (6 Dec): Cryo Resonance per part from gcsim's rolled crit (fixture modStats['ssw-crit']), the
  Detonation's multiplier from our build's "stellar vortex detonation" log (modStats['ssw-det']), the reaction hit's RES
  modifiers on every part. Gcsim-only hits (raw) deal nothing against an enemy immune to their element.
- Lohen is in our gcsim build (6 Dec, 0.14.10): tools/gcsim-patches/0007-lohen.patch, sources in docs/GCSIM-LOHEN.md.
  His Masterstroke Charged Attack costs 10 Stamina since 7 Dec (0008-lohen-stamina.patch).
- Hymn of the Maelstrom (Vodyanitsa's signature) is in our gcsim build since 7 Dec (0009-hymn-of-the-maelstrom.patch):
  upstream has no such weapon, and the 1-star stand-in left her without the weapon's Max HP (its substat and its stacks)
  and the on-field member without its ATK. A DPS-checker video (ClearinGacha, Vesna C1 / Faruzan / Vodyanitsa /
  Odette) shows Vesna at 3720 ATK in combat: 2866 on her screen + 18% (her A4) + 20% (Tenacity) + 42% (three stacks,
  8% each at Vodyanitsa's HP, x1.75 after a Stellar Swirl). The team went from 260k to 310k against the game's 322k.
- Flat additions to Stellar Swirl (Vodyanitsa's Lead Vocal/Chorus, Qiqi's C6, Mizuki's C1): gcsim adds them inside the
  reaction's coefficient (0.75 for the hit, 2/3 for a Detonation multiply them too); this engine adds them after it, as
  for the Lunar reactions (gcsim keeps a Lunar reaction's own multiplier off its flat additions). Not settled against the
  game; Stellar Swirls come out 8-16% above gcsim with Vodyanitsa's A4 and Detonations 15-30% below. The additions were
  missing from the parts altogether before 7 Dec: a proc logged on the reaction's frame was taken by the reaction's own
  hit (fixture: Stellar Swirl hits now leave them to their parts, as Lunar ones do).
- Zibai's Lunar Phase Shift Normal Attacks and the 4th hit's Lunar-Crystallize took their multipliers from the Skill
  talent's rows but at her Normal Attack level (attack.go skillAttack/skillLastAttack: TalentLvlAttack). With the usual
  Normal Attack 1 / Skill 10 they dealt about 55% of the game's, and fit no row here (left "unmatched" at gcsim's
  number). Patch 0010 reads the Skill level. Checked on a DPS-checker video (officercharles, Zibai C0 / Columbina /
  Illuga C6 / Linnea C1): N1-N4 11 379 / 10 719 / 8 137 / 15 886 in the game, 11 380 / 10 720 / 8 138 / 15 887 here.
- Levels above 90 (95, 100): gcsim wants "95/100"; "95/90" stopped the run ("max level 90 cannot be less than base
  level 95"), so any team with a Lv. 95 or 100 member had no gcsim result.
  Every character of the site runs in gcsim now. A status the run never had leaves a status rule's condition at its
  default (on): Lohen's statuses are read per hit with q.up instead, and his permanent modifiers have keys of their own
  (a permanent modifier with a status's key reads as that status always up).
- Linnea (our patch 0002, from gcsim PR #2596): the first press never opened the 0.6 s recast window and its Skill-to-Skill frames (44) were longer than the window, so gcsim never let her press again: no Million Ton Crush in any run, the second press waited the whole 18 s. FIXED 7 Dec in the patch: the first press opens the window, Skill to Skill 16 frames (as the recasts already had), and the fourth press no longer sets the cooldown a second time (that panicked: "charges less than 0"); the cooldown runs from the first press. KQM: [4E] gives Million Ton Crush.
- Cyno with Witch's Revelation (gcsim default on, as the site): a Skill out of his Burst grants Pactsworn Pathclearer for 379 frames (stellar.go), so a second Skill within it is Mortuary Rite on its own 3 s cooldown. Not a bug: the estimate follows it (estimate.ts CD_RULES).
- Qiqi with Witch's Revelation: gcsim takes 15 s off the Skill's 30 s CD right after it is set (stellar.go, "implemented as a 15 s reduction in game"); the estimate follows it.
- Viridescent Venerer 4pc: gcsim applies the RES shred only from a Swirl with the holder on the field (viridescent.go,
  "ignore if character not on field"); Swirls of an off-field Burst (Sucrose's, Kazuha's field) set none. Not confirmed
  in the TCL; the engine follows gcsim's enemy statuses. Lunar-Charged ticks: RESOLVED 7 Dec. Their parts list no
  modifiers, so they took the set's default (shred on for every element): +27.8% a tick where gcsim had none (Flins /
  Columbina / Ineffa / Sucrose with Sucrose first: engine +4.3% over gcsim). They now read gcsim's vv<element> statuses
  as the transformative reactions do (gearMods `reactionPart`).
- Sucrose's Burst absorbed nothing with gcsim's default enemy (at the player's own point): it looks for an aura in a
  2.5 m box 4 m in front of her (burst.go absorbCheckLocation), so her C6 never came and the absorbed hits never landed.
  RESOLVED 7 Dec: with Sucrose in the party the enemy stands in front (`radius=2 pos=2.1,0`, Mavuika's line; several
  enemies 2.4 m ahead), and the engine takes the absorbed element from her absorbed hit and from the stat `sucrose-c6`
  raises (`Sucrose.absorbed`). The priority, Pyro > Hydro > Electro > Cryo, is the game's (KQM TCL, Elemental
  Absorption, 1.6): next to Columbina's Hydro she absorbs Hydro, Electro only before any Hydro is on (Ineffa E >
  Sucrose Q > Ineffa Q > Columbina in the opening). That order cost 15-22% of the opening in gcsim (Thrilling Tales and
  the on-field Venerer Swirl no longer reach Flins), so the default keeps her right before Flins.
- "Normal ATK SPD" bonuses (Song of Broken Pines, Tulaytullah's Remembrance, Cashflow Supervision, Desert Pavilion Chronicle 4pc, Itto's Burst, Cyno C1, Rosaria C1, Xinyan C1, Diluc's C6, Dahlia's A4): gcsim gives them only while the player is already in the Normal Attack state (`CurrentState() != NormalAttackState` → nil), so the first attack of a string after a Skill, a Burst, a dash or a swap runs at the speed without them (Wanderer's N1 after his Skill: 30 frames instead of 27 with Tulaytullah's). The game text speeds up every Normal Attack; the engine (engine/atkSpd.ts, presets/edit.ts) gives the bonus to that first step too: 3 frames per string vs gcsim, by design. Test: core/verify/atkSpd.test.ts.
