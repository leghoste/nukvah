// gcsim status/counter -> condition mapping per character, so any team's gcsim run can be computed by this engine.
// Gathered from the 18 preset timelines (core/presets/gcsim.ts), where each rule was checked against gcsim samples;
// here they are keyed by character and take the character's slot instead of a fixed index.
import type { Conds, Element, MemberInput, TeamCtx } from '../engine/types'
import { type GcsimTimeline, type Query, mavuikaA4, yelanA4, yoimiyaA1 } from '../presets/gcsim'

type Status = GcsimTimeline['status'][number]
type Snapshot = NonNullable<GcsimTimeline['snapshot']>[number]
interface CharSpec {
  status?: Status[]
  /** conditions computed at each hit; i = this character's slot, hp(c) = member c's HP % */
  timed?: (q: Query, i: number, hp: (c: number) => number, n: number, m?: MemberInput) => Conds
  snapshot?: (i: number) => Snapshot[]
  retry?: Record<string, (number | boolean)[]>
  /** [gcsim ability name, kit row] for rows gcsim logs as flat damage (see GcsimTimeline.abilRows) */
  abilRows?: [RegExp, string][]
}
const ELES = ['pyro', 'hydro', 'cryo', 'electro', 'anemo', 'geo', 'dendro', 'physical'] as const
const on = (key: string, cond: string, who: 'hitter' | 'any' = 'hitter', live?: boolean): Status => ({ key, cond, on: true, off: false, who, ...(live ? { live } : {}) })
const ABSORB_IDX: Partial<Record<Element, number>> = { pyro: 1, hydro: 2, electro: 3, cryo: 4 }

/** Durin's form: his Burst's while its dragon is out (the latest Burst cast or status, as gcsim's log keeps no ends of
 *  the statuses a new cast deletes), else the one his Skill chose last; A1 Dark is on from a Dark Burst's first hit */
function durinForm(q: Query, i: number): Conds {
  const sk = (k: string) => q.since(k, i, true)
  const newer = (a?: number, b?: number) => a !== undefined && (b === undefined || a < b)
  const chose = newer(sk('denial-of-darkness'), sk('confirmation-of-purity'))
  const black = sk('durin-burst-black'), white = sk('durin-burst-white')
  const last = black === undefined ? white : white === undefined ? black : Math.min(black, white)
  const cast = q.sinceAction?.(i, /^burst/)
  // (a Burst cast after the latest dragon came out has not added its own yet: it takes the chosen form)
  const burst = cast !== undefined && (last === undefined || cast < last) ? (chose ? 'dark' : 'white') : last === undefined ? undefined : newer(black, white) ? 'dark' : 'white'
  // (the A1 White toggle itself stays on: its elements, read off the enemy's statuses, say what the hit had)
  return { 'Durin.darkForm': burst ? burst === 'dark' : chose, 'Durin.a1DarkDragon': burst === 'dark', 'Durin.a1White': true }
}

export const CHAR_SPECS: Record<string, CharSpec> = {
  Bennett: { status: [on('bennett-field', 'Bennett.activeInArea')] },
  // C4: the Skill is 1.5 times stronger while Raincutter is up (gcsim xingqiu/skill.go)
  Xingqiu: { status: [on('xingqiuburst', 'Xingqiu.skill')] },
  // (C4: the Skill's damage is fixed from her Max HP as she starts it, before the enemies it marks raise that)
  Yelan: { status: [on('yelanburst', 'Yelan.burstActive', 'any')], timed: (q, i) => ({ 'Yelan.a4Stacks': yelanA4(q, i) }), retry: { 'Yelan.c4Stacks': [0, 1, 2, 3, 4] } },
  KaedeharaKazuha: {
    status: ['pyro', 'hydro', 'cryo', 'electro'].map((e) => on(`kazuha-a4-${e}`, `KaedeharaKazuha.swirl_${e}`)),
    // C2: his own EM +200 while he stands in the Burst's field (gcsim keeps it on him even off the field), which his A4
    // bonus to the others is counted from; the active character's +200 is its own modifier on the hit
    timed: (q, i) => ({
      ...(q.hitter === i && q.hit && ABSORB_IDX[q.hit.e] ? { 'KaedeharaKazuha.absorbed': ABSORB_IDX[q.hit.e]! } : {}),
      'KaedeharaKazuha.c2': q.hitter === i && q.hit?.mods ? q.hit.mods.includes('kazuha-c2') : (() => {
        // (the A4 bonus on this hit keeps the EM he had when the Swirl gave it)
        const e = q.hit?.mods?.find((x) => /^kazuha-a4-/.test(x)), s = e ? q.since(e, q.hitter, true) : undefined
        return s !== undefined ? q.upAgo('kazuha-c2', i, s) : q.up('kazuha-c2', i)
      })(),
      ...Object.fromEntries(['pyro', 'hydro', 'cryo', 'electro'].flatMap((e) => { const v = q.hit?.modStats?.[`kazuha-a4-${e}`]?.[`${e}%`]; return v ? [[`KaedeharaKazuha.a4Amount_${e}`, v]] : [] })),
      ...(q.hit?.mods && q.hitter !== i ? { 'KaedeharaKazuha.c2p': q.hit.mods.includes('kazuha-c2') } : {}),
      ...(q.hit?.mods && q.hitter === i ? { 'KaedeharaKazuha.c6': q.hit.mods.includes('kazuha-c6-dmgup') } : {}),
    }),
    // (Chihayaburu takes its stats as the Skill starts: Bennett's field reaches a Kazuha who has just swapped in a moment later)
    snapshot: (i) => [{ abil: /^Kazuha Slash/, at: 'cast', c: i, action: 'burst' }, { abil: /^Chihayaburu/, at: 'source', c: i, action: 'skill' }],
  },
  // (the absorbed element of Gust Surge's extra hit, as Kazuha's; the Burst keeps the stats of its cast: gcsim's Snapshot)
  // Hydro Traveler's held Skill: Suffusion (HP spent for a flat bonus to the Dewdrops) shows in the hit's flat damage
  TravelerHydro: { timed: (q, i) => (q.hitter === i && q.hit?.abil?.startsWith('Dewdrop') ? { 'TravelerHydro.skillSuffusion': !!q.hit.fl } : {}) },
  TravelerAnemo: {
    timed: (q, i) => (q.hitter === i && q.hit && ABSORB_IDX[q.hit.e] ? { 'TravelerAnemo.absorbed': ABSORB_IDX[q.hit.e]! } : {}),
    snapshot: (i) => [{ abil: /^Gust Surge/, at: 'cast', c: i, action: 'burst' }],
  },
  // (Heartstopper Strike's multiplier grows with Declension stacks, which gcsim logs only as that multiplier)
  ShikanoinHeizou: { retry: { 'ShikanoinHeizou.declensionStacks': [4, 3, 2, 1, 0] } },
  // Mualani's A4: the stacks her Burst spent show in its flat damage; C1 is for the first Surging Bite since she entered
  // the Blessing (her Skill), whatever constellation the run was at (game text: gcsim spends it on the first Bite of
  // any kind, kits/Mualani.ts simInc)
  Mualani: {
    retry: { 'Mualani.a4Stacks': [3, 2, 1, 0] },
    timed: (q, i) => (q.hitter === i && q.hit?.abil === "Sharky's Surging Bite" ? { 'Mualani.c1First': (q.hitsSince?.(i, /^Sharky's Surging Bite/, /^skill/) ?? 0) === 0 } : {}),
  },
  // Durin's A4: ten Primordial Fusion stacks a Burst, one a dragon attack; the attacks after them deal plain damage
  Durin: {
    retry: { 'Durin.a4Stack': [true, false] },
    status: [on('durin-c6', 'Durin.c6DefDown', 'any', true), ...['pyro', 'hydro', 'cryo', 'electro', 'anemo', 'geo', 'dendro'].map((e) => on(`durin-c2-${e}`, `Durin.c2_${e}`)),
      // A1 White: the RES of Pyro and of the element that reacted with it, 6s on the enemy
      ...['pyro', 'dendro', 'electro', 'anemo', 'geo'].map((e) => on(`durin-a1-${e}`, `Durin.a1White_${e}`, 'any', true))],
    // (C1: gcsim logs each hit that spent a stack of Cycle of Enlightenment, with the amount: his ATK as it lands, which
    // keeps Bennett's field for its 2s after he leaves it)
    timed: (q, i, _hp, _n, m) => ({
      ...((m?.constellation ?? 0) >= 1 && q.hit?.mods ? { 'Durin.c1Cycle': q.hit.mods.includes('proc:durin-c1') } : {}),
      ...((m?.constellation ?? 0) >= 1 && typeof q.hit?.modStats?.['proc:durin-c1']?.amt === 'number' ? { 'Durin.c1Amount': q.hit.modStats['proc:durin-c1'].amt } : {}),
      // (the C2 toggle itself stays on: its elements above say what the hitter has)
      ...((m?.constellation ?? 0) >= 2 ? { 'Durin.c2Active': true } : {}),
      ...((m?.constellation ?? 0) >= 6 ? { 'Durin.c6Read': true } : {}),
      ...durinForm(q, i),
    }),
  },
  Neuvillette: { timed: (q, i, hp, _n, m) => ({ 'Neuvillette.a1Stacks': Math.min(3, q.count(/^neuvillette-a1-/, i) + ((m?.constellation ?? 0) >= 1 ? 1 : 0)), 'Neuvillette.a4Hp': Math.max(0, Math.min(50, hp(i) - 30)) }) },
  Furina: {
    timed: (q, i, hp, n, m) => {
      // C1: the Burst starts with 150 Fanfare and its cap is 400 (gcsim furina/burst.go logs the count only as it changes)
      const c1 = (m?.constellation ?? 0) >= 1
      const fan = q.up('furina-burst', i) ? Math.max(q.counter('F', i) ?? 0, c1 ? 150 : 0) : 0
      const c6 = (m?.constellation ?? 0) >= 6, own = q.hitter === i && /^(Normal|Charge|Low Plunge|High Plunge|Plunge)/.test(q.hit?.abil ?? ''), fl = q.hit?.fl ?? 0
      return {
        'Furina.burstFanfare': fan,
        'Furina.skillHpConsumeStacks': Array.from({ length: n }, (_, c) => c).filter((c) => hp(c) > 50).length,
        // C2: Fanfare past the cap turns into Max HP (gcsim's count goes on past it)
        // (her own hit lists the Max HP her C2 gave it: 0.35% a point over the cap)
        'Furina.c2Overstack': q.hitter === i && q.hit?.modStats?.['furina-c2-hp']?.['hp%'] !== undefined ? q.hit.modStats['furina-c2-hp']['hp%'] / 0.0035 : Math.max(0, fan - (c1 ? 400 : 300)),
        // C6: her Normal, Charged and Plunging hits are Hydro with 18% of her Max HP added while Center of Attention
        // lasts (six hits; gcsim removes the status without a log line), 43% in the Pneuma alignment
        // (her Arkhe hit keeps its element and takes the 18% alone)
        ...(c6 && q.hitter === i && q.hit ? { 'Furina.c6Active': own && q.hit.e === 'hydro' && fl > 0, 'Furina.c6Pneuma': own && fl / (q.hit.hp || 1) > 0.3, 'Furina.c6Arkhe': !own && fl > 0 && (q.hit.mv ?? 0) > 0 } : {}),
      }
    },
    retry: { 'Furina.skillHpConsumeStacks': [4, 3, 2, 1, 0] },
    abilRows: [[/^Let the People Rejoice/, 'burst'], [/Gentilhomme Usher/, 'usher'], [/Surintendante Chevalmarin/, 'cheval'], [/Mademoiselle Crabaletta/, 'crab'], [/Ousia Bubble/, 'bubble']],
  },
  Xilonen: { status: [...ELES.map((e) => on(`xilonen-e-shred-${e}`, e === 'geo' ? 'Xilonen.geoSource' : 'Xilonen.sourceActive', 'any')), on('xilonen-a4', 'Xilonen.nsBurst'), on('nightsoul-blessing', 'Xilonen.nsBlessing')],
    // C4: 6 Blooming Blessing hits per character; C6: her own flat DMG (both logged by gcsim as additions to the hit)
    timed: (q, i) => ({ 'Xilonen.c4Blooming': !!q.hit?.mods?.includes('proc:xilonen-c4'), 'Xilonen.c6Imperishable': q.hitter === i && !!q.hit?.mods?.includes('proc:c6') }),
  },
  // C6 Fatal Rounds: the Crit DMG gcsim wrote into that Multitarget Fire's shells
  Chasca: { timed: (q, i) => (q.hit?.mods && q.hitter === i ? { 'Chasca.c6FatalRounds': q.hit.mods.includes('proc:c6-crit') } : {}) },
  Collei: { status: [on('collei-c4', 'Collei.afterBurst')] },
  Citlali: {
    status: ['pyro', 'hydro'].map((e) => on(`citlali-a1-${e}`, 'Citlali.a1NsFreezeMelt', 'any')),
    // C1: a Stellar Blade spent on this hit, as gcsim logs it (fixture.ts); stored samples without C1 keep the default
    // C6: Cifra points, from the bonus gcsim lists with the hit (1.5% Pyro and Hydro DMG a point to the party, 2.5% DMG to her)
    timed: (q, i) => {
      const c6 = q.hit?.modStats?.['citlali-c6']
      return {
        ...(q.hit?.mods?.includes('citlali-c1-blade') ? { 'Citlali.c1BladeConsume': true } : q.hit?.mods?.includes('citlali-c1-none') ? { 'Citlali.c1BladeConsume': false } : {}),
        ...(q.hit?.mods ? { 'Citlali.c6NsConsumed': q.hitter === i ? (c6?.['dmg%'] ?? 0) / 0.025 : (c6?.['pyro%'] ?? 0) / 0.015 } : {}),
      }
    },
  },
  Mavuika: {
    // (C2: enemies near the Ring have 20% less DEF, a mark gcsim keeps on the enemy while the Ring follows)
    status: [on('mavuika-a1', 'Mavuika.a1NsBurst'), on('mavuika-burst', 'Mavuika.burstActive'), on('mavuika-c2', 'Mavuika.c2RingForm', 'any', true), on('nightsoul-blessing', 'Mavuika.nsBlessing')],
    timed: (q, i) => ({ 'Mavuika.a4TimeSinceBurst': mavuikaA4(q, i) }),
  },
  HuTao: { status: [on('paramita', 'HuTao.GuideToAfterlifeVoyage'), on('hutao-a1', 'HuTao.FlutterBy')], timed: (_q, i, hp) => ({ 'HuTao.SanguineRouge': hp(i) < 50, 'HuTao.ButterflysEmbrace': hp(i) < 25 }) },
  Zhongli: {
    status: ELES.map((e) => on(`zhongli-${e}`, 'Zhongli.skill', 'any', true)),
    // (a held Skill leaves a stele that still stands alone: its ticks keep the stats of the cast that raised it)
    snapshot: (i) => [{ abil: /^Stone Stele \(Tick\)$/, at: 'source', orCast: true, c: i, action: 'skill' }],
  },
  Escoffier: {
    status: ['cryo', 'hydro'].map((e) => on(`escoffier-a4-shred-${e}`, 'Escoffier.a4SkillBurstHit', 'any')),
    // C1: Cryo CRIT DMG for 15s after her Skill or Burst, on the Cryo hits gcsim had it on
    timed: (q) => ({ ...(q.hit?.mods && q.hit.e === 'cryo' ? { 'Escoffier.c1AfterSkillBurst': q.hit.mods.includes('escoffier-c1') } : {}), 'Escoffier.c2Stacks': !!q.hit?.mods?.includes('proc:escoffier-c2') }),
  },
  Skirk: {
    timed: (q, i) => ({
      'Skirk.a4DeathStacks': q.count(/^deaths-crossing-char/, i), 'Skirk.burstVoidAbsorb': q.counter('V', i) ?? 0,
      // (Havoc: Ruin counts the points over 50 it was cast with: 12 of them, 22 at C2; the kit caps it)
      ...(q.counter('SS', i) !== undefined ? { 'Skirk.burstSerpentOver': Math.max(0, Math.min(22, q.counter('SS', i)! - 50)) } : {}),
      // C2: ATK +70% from 39 frames after Havoc: Extinction (gcsim skirk/cons.go c2OnBurstExtinction) for 12.5s
      // a fresh run logs both on Skirk's own hits; a stored sample without modifiers falls back to the status
      ...(q.hitter === i && q.hit?.mods
        ? { 'Skirk.c2AfterExtinction': q.hit.mods.includes('skirk-c2'), 'Skirk.burstExtinctionDmg': q.hit.mods.includes('skirk-burst-extinction-dmg') }
        : { 'Skirk.c2AfterExtinction': (q.since('skirk-burst-extinction', i) ?? -1) >= 39 / 60 }),
    }),
  },
  Chevreuse: { status: [...['pyro', 'electro'].map((e) => on(`chev-a1-${e}`, 'Chevreuse.a1AfterOverload', 'any', true)), on('chev-a4', 'Chevreuse.a4AfterBall')],
    // C6: a stack per heal on the hitter, each a modifier of its own ("chev-c6-2-stack")
    timed: (q) => (q.hit?.mods ? { 'Chevreuse.c6AfterHealStacks': q.hit.mods.filter((x) => /^chev-c6-\d-stack$/.test(x)).length } : {}),
    snapshot: (i) => [{ abil: /^Explosive Grenade|^Secondary Explosive Shell/, at: 'source', orCast: true, c: i, action: 'burst' }] },
  // Hexerei: ATK% after Overloaded, EM after Electro-Charged / Lunar-Charged
  Fischl: {
    status: [on('fischl-hexerei-atkp', 'Fischl.lockOverload'), on('fischl-hexerei-em', 'Fischl.lockEcLc')],
    // (Hexerei: gcsim keeps a standing modifier on the others that gives nothing unless Fischl's own 10s one is up: a hit
    // lists it as rejected then, a reaction lists nothing, so for those her own status decides)
    timed: (q, i) => (q.hit ? {} : { 'Fischl.lockOverload': q.up('fischl-hexerei-atkp', i), 'Fischl.lockEcLc': q.up('fischl-hexerei-em', i) }),
    // Oz keeps Fischl's stats from the moment he is summoned, and her A4 bolts strike with his (KQM: Oz snapshots; gcsim ozSnapshot)
    snapshot: (i) => [{ abil: /^Oz \((Skill|Burst)\)|^Thundering Retribution/, at: 'cast', c: i, action: ['skill', 'burst'] }],
  },
  Arlecchino: { status: [on('arlecchino-c6', 'Arlecchino.c6AfterSkill')], timed: (q, i) => ({ 'Arlecchino.bondPercent': q.counter('B', i) ?? 0 }) },
  // (the Burst's Tri-Karma bonus by Pyro count is an attack modifier of hers, listed with the hits it is up for)
  Nahida: { status: [on('nahida-a1', 'Nahida.condA1ActiveInBurst', 'any'), on('nahida-q', 'Nahida.partyInBurst')],
    // (C2 on a direct Lunar-Bloom hit: as gcsim had the mark for it)
    timed: (q, _i, _hp, _n, m) => ((m?.constellation ?? 0) >= 2 && q.hit?.mods ? { 'Nahida.c2LunarMarked': q.hit.mods.includes('nahida-c2-lunarbloom') } : {}) },
  Alhaitham: {
    // C4: the EM the others got for the Mirrors the Burst consumed, the Dendro DMG he got for those it gave back
    // (C2: each Mirror made gives its own 8s stack; C6: the CRIT while its status runs)
    status: [on('alhaitham-c6', 'Alhaitham.excessMirror')],
    timed: (q, i) => ({
      'Alhaitham.withMirrors': (q.counter('M', i) ?? 0) > 0,
      // (the Skill's rush keeps the stats of its cast: a stack that came after it is not in them)
      'Alhaitham.debateStacks': (() => {
        // (the live reading for a Spread's EM takes them as they stand)
        if (q.hit?.liveRead) return q.count(/^alhaitham-c2-\d-stack$/, i)
        const cast = q.hitter !== i ? undefined : /^Universality/.test(q.hit?.abil ?? '') ? q.sinceAction?.(i, /^skill/) : undefined
        // (any other hit of his lists the stacks it counted)
        if (cast === undefined && q.hitter === i && q.hit?.mods) return q.hit.mods.filter((x) => /^alhaitham-c2-\d-stack$/.test(x)).length
        return [1, 2, 3, 4].filter((n) => q.up(`alhaitham-c2-${n}-stack`, i) && (cast === undefined || (q.since(`alhaitham-c2-${n}-stack`, i, true) ?? 99) > cast + 0.02)).length
      })(),
      ...(q.hitter === i && q.hit?.mods ? { 'Alhaitham.excessMirror': q.hit.mods.includes('alhaitham-c6') } : {}),
      ...(q.hit?.mods ? (q.hitter === i ? { 'Alhaitham.mirrorsGenerated': Math.round((q.hit.modStats?.['alhaitham-c4-gain']?.['dendro%'] ?? 0) / 0.1) } : { 'Alhaitham.mirrorsConsumed': Math.round((q.hit.modStats?.['alhaitham-c4-loss']?.em ?? 0) / 30) })
        : q.hitter !== i && !q.up('alhaitham-c4-loss', q.hitter) ? { 'Alhaitham.mirrorsConsumed': 0 } : {}),
    }),
  },
  Nilou: { status: [on('nilou-a1', 'Nilou.a1AfterSkill', 'any'), on('nilou-a1-em', 'Nilou.a1DendroHitEm')] },
  // C6: EM +150 for 15s once her HP drops below 25% (her Skill's HP cost takes her there; gcsim kuki/cons.go, game text)
  KukiShinobu: { status: [on('kuki-c6', 'KukiShinobu.c6')] },
  Shenhe: {
    status: [on('shenhe-burst-shred-cryo', 'Shenhe.burst', 'any', true), on('shenhe-a1', 'Shenhe.asc1'), on('shenhe-a4-press', 'Shenhe.asc4', 'hitter', true)],
    // a Cryo hit with gcsim flat damage consumed one of Shenhe's quills
    // (fresh runs log each quill; older samples only show the flat damage it added)
    timed: (q, i) => ({ 'Shenhe.quill': q.hit?.mods ? q.hit.mods.includes('shenhe-quill') : q.hit?.e === 'cryo' && (q.hit.fl ?? 0) > 0, 'Shenhe.c4': q.counter('shenhe-c4', i) ?? 0, ...(q.hit?.mods ? { 'Shenhe.c2InField': q.hit.mods.includes('shenhe-c2') } : {}) }),
    snapshot: (i) => [{ abil: /^Divine Maiden's Deliverance/, at: 'cast', c: i, action: 'burst' }],
  },
  // (gcsim snapshots Soumetsu at its first hit, burstHitmark after the cast: QueueAttack's snapshot delay; its log's
  // source frame is the cast. Seen with Vodyanitsa's C4 Max HP stacks moving her C1 ATK in between.)
  KamisatoAyaka: {
    status: [on('ayaka-a1', 'KamisatoAyaka.afterSkillA1'), on('ayaka-a4', 'KamisatoAyaka.afterApplySprint')],
    timed: (q, i) => (q.hitter === i ? { 'KamisatoAyaka.afterSprint': q.hit?.e !== 'physical' } : {}),
    snapshot: (i) => [{ abil: /^Hyouka$/, at: 'cast', c: i, action: 'skill' }, { abil: /^Soumetsu/, at: 'first', c: i, action: 'burst' }],
  },
  SangonomiyaKokomi: { status: [on('kokomiburst', 'SangonomiyaKokomi.burst', 'any', true), on('kokomi-c6', 'SangonomiyaKokomi.c6')], snapshot: (i) => [{ abil: /^Bake-Kurage$/, at: 'cast', c: i, action: 'skill' }] },
  // (C6's Pyro bonus is on each member while Pyronado spins; C1's shred is on the enemy for 6s from Guoba's hit)
  Xiangling: { status: [on('xiangling-c6', 'Xiangling.c6'), on('xiangling-c1', 'Xiangling.c1', 'any', true)], snapshot: (i) => [{ abil: /^Pyronado$/, at: 'first', c: i, action: 'burst' }, { abil: /^Guoba$/, at: 'cast', c: i, action: 'skill' }] },
  // A1: its stacks on the hit (from the flat DMG gcsim added to it; none on hits it added nothing to)
  Clorinde: { timed: (q, i) => ({ 'Clorinde.a4BondChanges': q.counter('S', i) ?? 0, 'Clorinde.a1Reactions': q.counter('C', i) ?? 0 }) },
  Navia: { status: [on('navia-a1-dmg', 'Navia.a1AfterSkill')], timed: (q, i) => ({ 'Navia.skillCharges': q.counter('K', i) ?? 0, 'Navia.shotsHit': q.counter('P', i) ?? 0 }) },
  Lyney: {
    status: [on('lyney-c4', 'Lyney.c4Hit', 'any', true)],
    // gcsim folds Lyney's A1 and Prop Surplus into the talent %: read them back from it
    timed: (q, i) => {
      const out: Conds = {}
      if (q.hitter !== i) return out
      // (C2: the stacks at the frame the hit took its stats, a Hat's at the moment it appeared)
      const c2 = q.counter('lyney-c2', i)
      if (c2 !== undefined) out['Lyney.c2Stacks'] = c2
      if (q.hit?.abil === 'Pyrotechnic Strike') out['Lyney.a1DrainHp'] = (q.hit.mv ?? 0) > 4
      if (q.hit?.abil === 'Bewildering Lights') out['Lyney.propStacks'] = Math.round(((q.hit.mv ?? 0) - 3.0096) / 0.9576)
      return out
    },
    // (those two readings hold at the presets' talent levels: at others the row is paired by trying the states)
    retry: { 'Lyney.a1DrainHp': [true, false], 'Lyney.propStacks': [5, 4, 3, 2, 1, 0] },
  },
  Faruzan: {
    status: [on('faruzan-q-shred', 'Faruzan.burstHit', 'any'), on('faruzan-q-dmg-bonus', 'Faruzan.burstBenefit')],
    // Hurricane Guard: gcsim's flat bonus on an Anemo hit
    timed: (q) => ({ 'Faruzan.a4Active': q.hit?.e === 'anemo' && (q.hit.fl ?? 0) > 0 }),
  },
  // Hexerei: a Boom Badge for 20s from her Normal Attack, Skill and Burst damage each (game text); gcsim has no badges,
  // so they are counted from her actions: a Normal hit lands with it, the Skill's bounces within 2s, the Burst's sparks for 10s
  Klee: { timed: (q, i) => {
    // (from the first damage of the action, roughly 0.3s / 0.8s / 1.7s after it starts, to 20s past its last)
    const within = (re: RegExp, from: number, to: number) => { const t = q.sinceAction?.(i, re); return t !== undefined && t >= from && t <= to ? 1 : 0 }
    return { 'Klee.lockBadge': within(/^attack/, 0.3, 20.3) + within(/^skill/, 0.8, 22) + within(/^burst/, 1.7, 30) }
  } },
  Wanderer: { status: [on('windfavored-state', 'Wanderer.afterSkill'), on('wanderer-a1-pyro', 'Wanderer.skillPyroContact'), on('wanderer-a1-cryo', 'Wanderer.skillCryoContact')], retry: { 'Wanderer.afterSkill': [true, false] } },
  Ganyu: {
    status: [on('ganyu-field', 'Ganyu.A4')],
    // C1: the shot that lays the Cryo RES shred is not yet under it
    timed: (q, i) => ({ 'Ganyu.A1': (q.counter('A', i) ?? 0) > 0, ...(q.hit?.mods && q.hit.e === 'cryo' ? { 'Ganyu.C1': q.hit.mods.includes('res:ganyu-c1') } : {}) }),
    snapshot: (i) => [{ abil: /^Ice Lotus$/, at: 'cast', c: i, action: 'skill' }, { abil: /^Celestial Shower$/, at: 'cast', c: i, action: 'burst' }],
  },
  Eula: {
    status: [on('eula-icewhirl-shred-phys', 'Eula.grimheartConsumed', 'any', true)],
    timed: (q, i) => ({ 'Eula.Grimheart': q.counter('G', i) ?? 0, 'Eula.LightfallSword': q.counter('L', i) ?? 0 }),
  },
  Rosaria: {
    status: [on('rosaria-a1', 'Rosaria.RosariaA1'), on('rosaria-a4', 'Rosaria.RosariaA4')],
    timed: (q) => (q.hit?.mods ? { 'Rosaria.RosariaC6': q.hit.mods.includes('res:rosaria-c6') } : {}),
    snapshot: (i) => [{ abil: /^Rites of Termination \(DoT\)$/, at: 'cast', c: i, action: 'burst' }],
  },
  RaidenShogun: {
    status: [on('raiden-e', 'RaidenShogun.skillEye'), on('raiden-e', 'RaidenShogun.skillEyeTeam'), on('raidenburst', 'RaidenShogun.InBurst'), on('raidenburst', 'RaidenShogun.c2SkillInBurst', 'hitter', true)],
    timed: (q, i) => { const r = q.counter('R', i); return r === undefined ? {} : { 'RaidenShogun.burstResolve': r } },
  },
  YunJin: { status: [on('yunjin-q', 'YunJin.skill')], timed: (q, i) => ({ 'YunJin.c4AfterCrystallize': q.up('yunjin-c4', i) }) },
  Yoimiya: { status: [on('yoimiyaskill', 'Yoimiya.skill'), on('aurous-blaze', 'Yoimiya.burst', 'any')], timed: (q, i) => ({ 'Yoimiya.a1': yoimiyaA1(q, i), ...(q.hit?.mods && q.hitter === i ? { 'Yoimiya.c1': q.hit.mods.includes('yoimiya-c1'), 'Yoimiya.c2': q.hit.mods.includes('yoimiya-c2') } : {}) }) },
  // --- characters no preset covers (gcsim status keys from its sources, b107b5d) ---
  Sucrose: { status: [on('sucrose-a1', 'Sucrose.swirl'), on('sucrose-a4', 'Sucrose.skillHit'), on('sucrose-hexerei-skill', 'Sucrose.lockAfterSkill'), on('sucrose-hexerei-burst', 'Sucrose.lockAfterBurst'), on('sucrose-c6', 'Sucrose.c6Active')],
    // (gcsim puts A1 on the members of the element her Swirl was of: the status is the hitter's own; the element her
    // Burst absorbed is that of her absorbed hit, and of the stat C6 raises on the hits it reaches)
    timed: (q, i) => {
      const em = q.hit?.modStats?.['sucrose-a4']?.em ?? q.counter('sucrose-a4-em', 0)
      const c6 = Object.keys(q.hit?.modStats?.['sucrose-c6'] ?? {}).map((k) => ABSORB_IDX[k.replace(/%$/, '') as Element]).find((x) => x)
      const absorbed = q.hitter === i && q.hit && /\(Absorb\)$/.test(q.hit.abil ?? '') ? ABSORB_IDX[q.hit.e] : c6
      return { 'Sucrose.a1Held': true, ...(em ? { 'Sucrose.a4Amount': em } : {}), ...(absorbed ? { 'Sucrose.absorbed': absorbed } : {}) }
    } },
  Mona: { status: [on('omen-debuff', 'Mona.Omen', 'any', true), on('mona-omen', 'Mona.Omen', 'any'), on('mona-hexerei-c2-em', 'Mona.c2Em')],
    // (a hit that lists its modifiers says itself whether the Omen counted; a summon's reaction goes by who is on the field then)
    timed: (q) => ({ 'Mona.c1OffField': q.active !== q.hitter, 'Mona.c1Active': q.upAtHit('mona-c1', q.hitter), ...(q.hit?.mods ? { 'Mona.Omen': q.hit.mods.some((x) => x === 'mona-omen' || x === 'pre:mona-omen') } : {}),
      // (Astral Glow: the first Vaporize takes all the stacks; gcsim logs the bonus with the hit that got it)
      // (C1 on an amplified hit: the bonus gcsim lists with it, 160% of it where an off-field member's hit set the effect)
      ...(q.hit?.modStats?.['react-bonus'] ? { 'Mona.c1Active': (q.hit.modStats['mona-c1']?.amt ?? 0) > 0, 'Mona.c1OffField': (q.hit.modStats['mona-c1']?.amt ?? 0) > 0.2 } : {}),
      ...(q.hit?.modStats?.['react-bonus'] ? { 'Mona.lockStacks': Math.round((q.hit.modStats['mona-hexerei-astral-glow-vaporize']?.amt ?? 0) / 0.05) } : {}) }) },
  // (C6: the hits Abiding Fragrance turned Dendro, with its flat damage)
  Emilie: { status: [on('emilie-a4', 'Emilie.a4Burning')], timed: (q, i) => (q.hitter === i && q.hit && /^(Normal|Charge)/.test(q.hit.abil ?? '') ? { 'Emilie.c6Fragrance': q.hit.e === 'dendro' && (q.hit.fl ?? 0) > 0 } : {}) },
  // Marvelous Splendor on the hitter (her own stacks, or the party's): from the reaction bonus gcsim lists on a Stellar
  // hit (15% a stack), else at C2 from the ATK its hit lists (7% a stack). C2: the RES its Dance Double takes
  Odette: { timed: (q, i, _hp, _n, m) => {
    const st = q.hit?.modStats, k = q.hitter === i ? 'Odette.selfSplendor' : 'Odette.a1TeamSplendor'
    // (what the party holds, worked out from her time off the field: her C2 feeds their ATK also on her own hits)
    // (no Dance Double, no stacks of her own either: a Stellar Swirl she only contributes to lists nothing)
    const party: Conds = { 'Odette.a1TeamSplendor': q.counter('OS', i) ?? 0, ...(q.up('odette-dance-double', i) ? {} : { 'Odette.selfSplendor': 0 }) }
    if (!q.hit?.mods) return party
    // (her own hit named for its Radiance, a Plume or Wing move's Stellar part or Coda's last hit: that Radiance, whatever
    // the field's status says on that frame; gcsim decided it as it queued the hit)
    const named = q.hitter !== i ? undefined : /\(Stellar-Conduct\)$/.test(q.hit.abil ?? '') ? 1 : /\(Stellar Swirl\)$/.test(q.hit.abil ?? '') ? 2 : undefined
    return {
      ...party,
      ...(named !== undefined ? { 'Odette.a0StellarRadiance': named } : {}),
      ...(st?.['react-bonus'] ? { [k]: Math.round((st['odette-a1-buff']?.amt ?? 0) / 0.15) } : (m?.constellation ?? 0) >= 2 ? { [k]: Math.round((st?.['odette-c2']?.['atk%'] ?? 0) / 0.07) } : {}),
      // (the RES stays 2s on the enemy, also past her Radiance: which pair it is, by the element gcsim lists for the hit)
      'Odette.c2Double': true,
      ...(st?.['react-bonus'] ? (q.hitter !== i ? { 'Odette.c4Dream': !!st['odette-snow-swans-dream'] } : { 'Odette.burst': !!st['odette-snow-swans-dream'] }) : {}),
      // (a Stellar Swirl contributor's list has no RES entries: by the enemy's statuses at the hit)
      'Odette.c2Res': /^Stellar Swirl/.test(q.hit.abil ?? '') ? (q.upAtHit('odette-c2-anemo', -1) ? 2 : q.upAtHit('odette-c2-electro', -1) || q.upAtHit('odette-c2-cryo', -1) ? 1 : 0)
        : st?.['odette-c2-anemo'] ? 2 : st?.['odette-c2-electro'] || st?.['odette-c2-cryo'] ? 1 : 0,
    }
  } },
  // (Witch's Revelation: the party's Stellar-Conduct / Stellar Swirl bonus lasts while the Herald of Frost is out, gcsim qiqi-e)
  // (the Herald's own ticks keep Qiqi's stats from the cast, gcsim snapTick; its coordinated attacks do not)
  Qiqi: { status: [on('qiqi-e', 'Qiqi.QiqiLk', 'any')], snapshot: (i) => [{ abil: /^Herald of Frost: Skill Damage$/, at: 'cast', c: i, action: 'skill' }] },
  Chiori: { status: [on('chiori-a4', 'Chiori.a4Construct')] },
  // C6: its EM stays 2s on whoever stood in the Burst's field, the Radiance part is a reaction bonus of its own
  Diona: { timed: (q, _i, _hp, _n, m) => ((m?.constellation ?? 0) >= 6 && q.hit?.mods ? {
    'Diona.c6On': q.hit.mods.includes('diona-c6') ? q.hitter + 1 : 0,
    ...(q.hit.modStats?.['react-bonus'] ? { 'Diona.c6Sc': !!q.hit.modStats['diona-revelation-c6-ssc'], 'Diona.c6Ss': !!q.hit.modStats['diona-revelation-c6-ssw'] } : {}),
  } : {}) },
  // Mitya (nukvah's gcsim patch): his party buffs from the modifiers gcsim lists on each hit: A1 EM (30 a Beacon, Steady
  // State core), C2 EM (123 for the party with a Steady State core, 234 for the on-field character with an Overloaded
  // one), C1 CRIT DMG while a core stands, A4 CRIT Rate (5% a stack), C2 RES on the enemy; the Steady State core's
  // detonation is one hit for every Beacon it consumed (its multiplier tells how many)
  Mitya: { retry: { 'Mitya.skillDetonation': [5, 4, 3, 2, 1] }, timed: (q, i) => {
    const st = q.hit?.modStats
    if (!q.hit?.mods) return {}
    const a1 = st?.['mitya-a1-em']?.em, c2 = st?.['mitya-c2-em']?.em, cr = st?.['mitya-a4-cr']?.cr
    return {
      'Mitya.a1Beacons': a1 ? Math.round(a1 / 30) : 0,
      'Mitya.c2CoreType': c2 ? (Math.abs(c2 - 234) < 1 ? 2 : 1) : 0,
      'Mitya.c1Core': q.hit.mods.includes('mitya-c1-cd'),
      'Mitya.c2CoreField': q.hit.mods.some((x) => /^res:mitya-c2-res-/.test(x)),
      ...(q.hitter === i ? { 'Mitya.a4Stacks': cr ? Math.round(cr / 0.05) : 0 } : {}),
    }
  } },
  // Valeriy (nukvah's gcsim patch): Offensive Directive on exactly the hits that used a stack (gcsim logs each as a
  // proc), its A4 part by the Momentum the last Mortar consumed; C2 EM after his Skill; C6 against hit enemies
  Valeriy: { timed: (q, i) => {
    if (!q.hit?.mods) return {}
    return {
      'Valeriy.chargedOffensive': q.hit.mods.includes('proc:valeriy-offensive-directive'),
      'Valeriy.a4Momentum': q.counter('VM', i) ?? 0,
      'Valeriy.c2Skill': q.hit.mods.includes('valeriy-c2-em'),
      'Valeriy.c6Hit': q.hit.mods.includes('pre:valeriy-c6'),
    }
  } },
  // Vodyanitsa (gcsim PR #3274 in our build): Song of Ages Past is her Skill's status; the RES shreds and C1/C2/C4
  // ride on the hits; Lead Vocal / Chorus on exactly the hits that took a stack (our build logs them as procs)
  Vodyanitsa: { status: [on('vodyanitsa-skill', 'Vodyanitsa.skillSong', 'any')], timed: (q, i) => {
    // (C4: our build keeps each Max HP stack as a status "vodyanitsa-c4-stack-<n>"; her C1 ATK for others reads it too)
    const c4 = { 'Vodyanitsa.c4State': Math.min(3, q.count(/^vodyanitsa-c4-stack-/, i)) }
    if (!q.hit?.mods) return c4
    const m = q.hit.mods, st = q.hit.modStats
    return { ...c4,
      'Vodyanitsa.skillHit': m.includes('res:vodyanitsa-skill-hydro') || m.includes('res:vodyanitsa-skill-cryo'),
      'Vodyanitsa.a1Vortex': m.includes('res:vodyanitsa-a1'),
      'Vodyanitsa.a4LeadVocal': m.includes('proc:vodyanitsa-lead-vocal'),
      'Vodyanitsa.a4Chorus': m.includes('proc:vodyanitsa-chorus'),
      // (one of the two, whoever was on the field: a4LeadVocal and a4Chorus apply as one then)
      'Vodyanitsa.a4Hit': m.includes('proc:vodyanitsa-lead-vocal') || m.includes('proc:vodyanitsa-chorus'),
      ...((st?.['proc:vodyanitsa-lead-vocal'] ?? st?.['proc:vodyanitsa-chorus'])?.amt !== undefined
        ? { 'Vodyanitsa.a4Amount': (st?.['proc:vodyanitsa-lead-vocal'] ?? st?.['proc:vodyanitsa-chorus'])!.amt, 'Vodyanitsa.a4Kind': /Stellar[- ]Swirl/.test(q.hit.abil ?? '') ? 2 : 1 } : {}),
      'Vodyanitsa.c1Heal': m.includes('vodyanitsa-c1'),
      'Vodyanitsa.c2State': !!st?.['vodyanitsa-c2']?.cd,
    }
  } },
  // Linnea (gcsim PR #2596 in our build): Field Catalog by the amount each hit took (our build logs it), C2/C4 after
  // Moondrift Harmony by their modifiers on the hit
  // (a Lunar-Crystallize reaction's parts carry no modifiers, only what Field Catalog added to each)
  Linnea: { timed: (q, i) => {
    const amt = q.hit?.modStats?.['proc:linnea-c1']?.amt
    const base = { 'Linnea.c4Moondrift': q.up('linnea-c4-self', i), ...(amt !== undefined ? { 'Linnea.c1TeamStacks': true, 'Linnea.c1Amount': amt } : {}) }
    if (!q.hit?.mods) return base
    const m = q.hit.mods, st = q.hit.modStats
    return {
      ...base,
      ...(q.hitter !== i && st?.['linnea-c4'] ? { 'Linnea.c4Moondrift': !!st['linnea-c4']['def%'] } : {}),
      'Linnea.c1TeamStacks': amt !== undefined,
      'Linnea.c2Moondrift': m.includes('linnea-c2'),
    }
  } },
  // Kachina (gcsim PR #2697 in our build, A1 on herself as the game text has it): A1 by its status, live (an attack
  // modifier); C4 by the DEF% the active character has from the field
  Kachina: { status: [on('kachina-a1-geo-buff', 'Kachina.a1NightsoulBurst', 'hitter', true)], timed: (q) => {
    const d = q.hit?.modStats?.['kachina-c4-def']?.['def%']
    return q.hit?.mods ? { 'Kachina.c4Opponents': d ? [0.08, 0.12, 0.16, 0.2].findIndex((x) => Math.abs(x - d) < 1e-6) + 1 : 0 } : {}
  } },
  // Nefer (gcsim PR #3285 in our build): the Veils held at a Phantasm hit and those her Burst absorbed (our build keeps
  // them as statuses), the EM buff by its own modifier, C4 by its RES shred
  // (her Shade 1 and Shade 2 at 172.8% of EM and her second Phantasm hit's 57.66% ATK + 115.14% EM add up to one
  // multiplier at talent 10: the hit's name decides)
  Nefer: { abilRows: [[/\(Shade 1\)$/, 'shade1'], [/\(Shade 2\)$/, 'shade2'], [/\(Shade 3\)$/, 'shade3'], [/\(Nefer 1\)$/, 'phantasm1'], [/\(Nefer 2\)$/, 'phantasm2']],
    status: [on('nefer-c4-res-shred', 'Nefer.c4ShadowDance', 'any', true)], timed: (q, i) => ({
    'Nefer.a1VeilStacks': q.count(/^nefer-veil-\d$/, i),
    // (her Burst's hits land well after the cast that set the status, and a Burst before it may have left another count
    // up: the latest one standing at the hit)
    'Nefer.burstVeilsAbsorbed': [0, 1, 2, 3, 4, 5].map((k) => ({ k, s: q.sinceAtHit(`nefer-burst-veils-${k}`, i, true) })).filter((x) => x.s !== undefined).sort((a, b) => a.s! - b.s!)[0]?.k ?? 0,
    'Nefer.veilEm': q.up('nefer-veil-em-buff-c2', i) ? 200 : q.up('nefer-veil-em-buff', i) ? 100 : 0,
  }) },
  // Vesna (our gcsim patch): Radiance and Armed for Action by her statuses, Disciplinary Action stacks one status each
  Vesna: { status: [on('radiance-stellar-swirl', 'Vesna.a0StellarRadiance'), on('vesna-armed', 'Vesna.skillArmed')],
    timed: (q, i) => ({ 'Vesna.a1Stacks': q.count(/^vesna-a1-\d$/, i) }) },
  // Lohen (our gcsim patch): High Spirits, A4's ATK (on whoever got it), Hexerei's +40% and C2's EM by their statuses; the
  // Will to Win his last Etched or Burst consumed (our build logs it)
  // (read per hit, not as status rules: a status the run never had leaves a rule's condition at its default, on)
  Lohen: { timed: (q, i) => ({
    'Lohen.willConsumed': q.counter('LW', i) ?? 0,
    'Lohen.a0HighSpirits': q.up('lohen-high-spirits', i),
    'Lohen.a4MasterCryo': q.up('lohen-a4', q.hitter),
    'Lohen.lockBuff': q.up('lohen-hexerei', i),
    'Lohen.c2Blade': q.up('lohen-c2-em', i),
  }) },
  // Anastasya (our gcsim patch): Blessing, Seals, Accolades and her Burst's window by her statuses (a hold Skill deletes
  // Love's status: Honor is read first); Radiance in RADIANCE_COND
  Anastasya: { timed: (q, i) => ({
    'Anastasya.blessing': q.up('anastasya-honor', i) ? 2 : 1,
    'Anastasya.sealState': q.up('anastasya-others-sealed', i) ? 2 : q.up('anastasya-sealed', i) ? 1 : 0,
    'Anastasya.a1Accolades': q.up('anastasya-accolades', i),
    'Anastasya.burstNewWorld': q.up('anastasya-new-world', i),
    'Anastasya.c2Honor': q.up('anastasya-honor', i) ? q.up('anastasya-c2-honor', i) : q.up('anastasya-c2-love', i),
    'Anastasya.c6Edict': q.up('anastasya-c6', i),
  }) },
  // Danica (our gcsim patch): her form by its status (a new form deletes the other one's status: the latest added wins),
  // the Burst's 20s and the Storm Anchor; Radiance in RADIANCE_COND
  Danica: { timed: (q, i) => {
    const g = q.up('danica-royal-guard', i) ? q.since('danica-royal-guard', i, true) : undefined
    const c = q.up('danica-cleaner', i) ? q.since('danica-cleaner', i, true) : undefined
    const form = g === undefined ? (c === undefined ? 0 : 2) : c === undefined || g < c ? 1 : 2
    // C2: a Raise a Chorus stack on the hit (our build logs the flat damage it adds as a proc)
    return { 'Danica.form': form, 'Danica.burstForm': q.up('danica-burst', i), 'Danica.a1Anchor': q.up('danica-storm-anchor', i),
      ...(q.hit?.mods ? { 'Danica.c2Chorus': q.hit.mods.includes('proc:danica-c2') } : {}) }
  } },
  // C2: the stacks from the CRIT DMG gcsim lists on a beam (40% + 20% each)
  Sandrone: { retry: { 'Sandrone.a1Tactics': [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 'Sandrone.a1Decoding': [true, false] }, timed: (q, i, _hp, _n, m) => ({
    // (C1 in Decoding mode: on a Stellar hit by the reaction bonuses gcsim lists for it)
    ...(q.hit?.modStats?.['react-bonus'] ? { 'Sandrone.c1Decoding': !!q.hit.modStats['sandrone-c1'] } : {}),
    ...(q.hitter === i && (m?.constellation ?? 0) >= 2 && q.hit?.modStats?.['sandrone-c2']?.cd ? { 'Sandrone.c2Stacks': Math.round((q.hit.modStats['sandrone-c2'].cd - 0.4) / 0.2) } : {}),
  }) },
  Wriothesley: { status: [on('wriothesley-e', 'Wriothesley.skillActive')] },
  // (her A1 stacks on a hit of her own come from the Crit Rate gcsim lists with it; a Lunar reaction she contributes to
  // has no such list)
  Columbina: {
    // (her Burst's Lunar bonus is a modifier renewed every 0.8s in the domain that outlasts the domain by a little: a
    // reaction worked out just after it ended still has it)
    status: [on('columbina-q', 'Columbina.burstDomain', 'any'), on('columbina-q-buff', 'Columbina.burstDomain'),
      on('columbina-c6-lc', 'Columbina.c6Charged'), on('columbina-c6-lb', 'Columbina.c6Bloom'), on('columbina-c6-lcr', 'Columbina.c6Crystallize')],
    timed: (q, i) => ({
      ...(q.hit?.mods ? {} : { 'Columbina.a1Stacks': q.up('columbina-a1', i) ? q.counter('columbina-a1', i) ?? 1 : 0 }),
      // C2: Lunar Brilliance is a modifier on her alone; her own hit lists it
      'Columbina.c2Brilliance': q.hitter === i && q.hit?.mods ? q.hit.mods.includes('columbina-c2') : q.up('columbina-c2', i) || q.up('columbina-c2-lc', q.hitter) || q.up('columbina-c2-lb', q.hitter) || q.up('columbina-c2-lcr', q.hitter),
      // C2: which stat the active character got (gcsim keeps one of the three on everyone, for the active one only)
      ...(q.up('columbina-c2-lc', q.hitter) ? { 'Columbina.gravityType': 1 } : q.up('columbina-c2-lb', q.hitter) ? { 'Columbina.gravityType': 2 } : q.up('columbina-c2-lcr', q.hitter) ? { 'Columbina.gravityType': 3 } : {}),
      // C4: the flat damage gcsim gave this Interference hit
      ...(q.hitter === i && q.hit && /^Gravity Interference/.test(q.hit.abil ?? '') ? { 'Columbina.c4Ready': (q.hit.fl ?? 0) > 0 } : {}),
    }),
  },
  // A1 for 20s after her Skill (gcsim's Ascendant Gleam branch has no such window: always on); the held Skill's
  // Lunar-Bloom hit is one hit times the Verdant Dew it spent (up to 3), which gcsim logs as its multiplier
  Lauma: {
    status: [on('lauma-skill-shred-dendro', 'Lauma.skillAfterHit', 'any', true), on('lauma-skill-shred-hydro', 'Lauma.skillAfterHit', 'any', true), on('lauma-hymn', 'Lauma.burstPaleHymn', 'any', true),
      on('light-for-the-frosty-night', 'Lauma.a1AfterSkill', 'any')],
    retry: { 'Lauma.skillVerdantDew': [3, 2, 1] },
  },
  Ineffa: { status: [on('ineffa-a4', 'Ineffa.a4AfterBurst', 'any')] },
  Xiao: { status: [on('xiaoburst', 'Xiao.inBurst', 'any')] },
  // (C2: Fatal Reckoning stacks spent by the Burst, in its flat damage)
  Albedo: { status: [on('albedo-a4', 'Albedo.burstUsed')], retry: { 'Albedo.c2Stacks': [4, 3, 2, 1, 0] } },
  Kaeya: { timed: (q, i) => (q.hitter === i && q.hit?.mods ? { 'Kaeya.CryoC1': q.hit.mods.includes('kaeya-c1') } : {}) },
  // (C6: the CRIT DMG stacks of this Blazing Lioness, 15% each, as gcsim lists them on the hit)
  Dehya: { timed: (q, i) => (q.hitter === i && q.hit?.mods ? { 'Dehya.c2InField': q.hit.mods.includes('dehya-sanctum-dot-c2'), 'Dehya.c6CritStacks': Math.round((q.hit.modStats?.['dehya-c6']?.cd ?? 0) / 0.15) } : {}) },
  AratakiItto: { status: [on('itto-q', 'AratakiItto.burst')] },
  Gorou: { status: [on('gorou-e-defbuff', 'Gorou.inField')] },
  // (Witch's Revelation C1/C2: who holds Together We Rise, by its modifier on the hit; the C2 stacks by the reaction bonus
  // gcsim lists for a Stellar-Conduct hit, 16% a stack)
  // (a reaction lists no modifiers: by the statuses of its trigger)
  Cyno: { status: [on('cyno-q', 'Cyno.afterBurst'), on('cyno-a1-dmg', 'Cyno.a1Judication')], timed: (q, i, _hp, _n, m) => {
    if ((m?.constellation ?? 0) < 1) return {}
    const has = q.hit?.mods ? q.hit.mods.includes('cyno-together-we-rise') : q.up('cyno-together-we-rise', q.hitter)
    return {
      ...(q.hitter === i ? { 'Cyno.c1Twr': has } : { 'Cyno.c1TwrPassed': has }),
      ...((m?.constellation ?? 0) >= 2 && q.hit?.modStats?.['react-bonus'] ? { 'Cyno.c2TwrStacks': Math.round((q.hit.modStats['cyno-c2-revelation']?.amt ?? 0) / 0.16) } : {}),
    }
  } },
  Diluc: { status: [on('diluc-q', 'Diluc.Burst')] },
  // C6: a stack for each of Normal, Charged, Skill and Burst (8s each)
  // C6: the infusion runs 228 frames from the Skill (gcsim keeps no status for a weapon infusion)
  Dori: { timed: (q, i, _hp, _n, m) => ((m?.constellation ?? 0) >= 6 ? { 'Dori.c6AfterSkill': (q.sinceAction?.(i, /^skill/) ?? 99) <= 3.8 } : {}) },
  // C2: Spiritual Supersense by the Electro DMG gcsim lists on his hit (8% a step; none listed: not up)
  Ororon: { timed: (q, i, _hp, _n, m) => { const v = q.hit?.modStats?.['ororon-c2']?.['electro%']; return (m?.constellation ?? 0) >= 2 && q.hitter === i && q.hit?.mods ? (v ? { 'Ororon.c2Active': true, 'Ororon.c2BurstHitStack': Math.max(0, Math.round(v / 0.08) - 1) } : { 'Ororon.c2Active': false }) : {} } },
  // Hexerei (our gcsim patch 0012): the +50% sits on the member whose Swirl set it off (read from the hit's mods); the
  // Stormeye's own ticks at 135% while that window is up
  Venti: { timed: (q, i) => (q.hit?.mods ? { 'Venti.lockBurstSwirl': q.hitter === i ? q.up('venti-hexerei-stormeye', i) : q.hit.mods.includes('venti-hexerei') } : {}) },
  // Prune C2: ATK% grows per hit during the Burst (read from the hit's own mod); C6: flat ATK on Prune and the active member
  Prune: { timed: (q, i, _hp, _n, m) => {
    const mods = q.hit?.mods; if (!mods) return {}
    const out: Record<string, boolean | number> = {}
    if (q.hitter === i && q.hit && ABSORB_IDX[q.hit.e]) out['Prune.absorbed'] = ABSORB_IDX[q.hit.e]!
    // A4 Tolling Rally: the bonus gcsim lists on the hit (fixed at the Rally's start from Prune's ATK then)
    if (q.hitter !== i) { const v = q.hit?.modStats?.['prune-tolling-rally']?.['dmg%']; if (v) out['Prune.a4Amount'] = v }
    if ((m?.constellation ?? 0) >= 6) out['Prune.c6Reaction'] = mods.includes('prune-c6-self-buff') || mods.includes('prune-c6-active-buff')
    if ((m?.constellation ?? 0) >= 2 && q.hitter === i) { const v = q.hit?.modStats?.['prune-c2']?.['atk%']; out['Prune.c2Active'] = !!v; if (v) out['Prune.c2Hits'] = Math.max(0, Math.round((v - 0.1) / 0.05)) }
    return out
  } },
  // (C6's infusion and CRIT DMG hold while the Traveler is in Nightsoul's Blessing; C1 works while that lasts, with 9% more for a hitter in the state)
  TravelerPyro: { status: [on('nightsoul-blessing', 'TravelerPyro.c6InNs'), on('nightsoul-blessing', 'TravelerPyro.c1Ns')], timed: (q, i, _hp, _n, m) => ({ 'TravelerPyro.c1SkillActive': q.up('nightsoul-blessing', i), ...((m?.constellation ?? 0) >= 1 && q.hit?.mods ? { 'TravelerPyro.c1SkillActive': true, 'TravelerPyro.c1Amount': q.hit.modStats?.['travelerpyro-c1']?.['dmg%'] ?? 0 } : {}),
      ...((m?.constellation ?? 0) >= 6 && q.hitter === i && q.hit?.mods ? { 'TravelerPyro.c6InNs': q.hit.e === 'pyro' && (q.hit.mods.includes('travelerpyro-c6') || q.up('nightsoul-blessing', i)) } : {}) }) },
  Keqing: { status: [on('keqinginfuse', 'Keqing.afterRecast'), on('keqing-a4', 'Keqing.afterBurst')], timed: (q, i, _hp, _n, m) => ((m?.constellation ?? 0) >= 6 ? { 'Keqing.c6Stack': q.count(/^keqing-c6-/, i) } : {}) },
  KujouSara: { status: [on('sara-attack-buff', 'KujouSara.TenguJuuraiAmbush')], timed: (q, _i, _hp, _n, m) => ((m?.constellation ?? 0) >= 6 && q.hit?.mods ? { 'KujouSara.c6Hit': q.hit.mods.includes('sara-c6') } : {}) },
  KamisatoAyato: { status: [on('ayato-burst', 'KamisatoAyato.burstInArea')], retry: { 'KamisatoAyato.skillStacks': [5, 4, 3, 2, 1, 0] } },
  Baizhu: { status: [on('baizhu-a4', 'Baizhu.a4AfterHeal')], timed: (_q, i, hp) => ({ 'Baizhu.a1HpStatus': hp(i) > 50 }) },
  Candace: { status: [on('candace-q-dmg', 'Candace.afterBurst')] },
  Gaming: { status: [on('gaming-a4-dmg-bonus', 'Gaming.a4HpState')] },
  // Lynette: the element the Bogglecat Box took in is that of its Vivid Shots; C6 after Enigma Thrust (her infusion)
  Lynette: {
    status: [on('lynette-a1', 'Lynette.a1AfterBurst'), on('lynette-c6-buff', 'Lynette.c6AfterThrust')],
    timed: (q, i) => (q.hitter === i && q.hit && /^Vivid Shot/.test(q.hit.abil ?? '') && ABSORB_IDX[q.hit.e] ? { 'Lynette.absorbed': ABSORB_IDX[q.hit.e]! } : {}),
  },
  Freminet: { status: [on('freminet-stalking', 'Freminet.stalk'), on('freminet-a4-buff', 'Freminet.a4AfterShatter')] },
  Sethos: { status: [on('sethos-burst', 'Sethos.burst')] },
  // Layla C4: Dawn Star adds to one Normal or Charged hit per Shooting Stars volley (gcsim logs the hits it added to)
  // Charlotte C4: +10% on a Burst hit against a marked enemy, 5 times per 20s (gcsim logs each addition)
  Charlotte: { timed: (q, i, _hp, _n, m) => ((m?.constellation ?? 0) >= 4 && q.hitter === i && q.hit?.mods ? { 'Charlotte.c4Marked': q.hit.mods.includes('proc:charlotte-c4') } : {}) },
  Layla: { timed: (q) => (q.hit?.mods ? { 'Layla.c4Active': q.hit.mods.includes('proc:layla-c4') } : {}) },
  // (C4's Electro bonus is gcsim's yaemiko-c4; its yae-c4 is the Revelation part on the Burst)
  YaeMiko: { status: [on('yae-c1-electro', 'YaeMiko.c1AfterConduct'), on('yaemiko-c4', 'YaeMiko.c4')] },
  Razor: { status: [on('razor-hexerei-c6-buff', 'Razor.lockC6Sigil')] },
  Nicole: { status: ELES.map((e) => ({ ...on(`nicole-c2-${e}`, `Nicole.c2Shred_${e}`, 'any', true) })), timed: (q) => {
      // (C4 and C6 work by who has Guidance as the hit lands, whatever stats the hit kept: gcsim's own record of them)
      const ign = Number(q.hit?.mods?.find((x) => x.startsWith('ign:'))?.slice(4) ?? 0)
      return q.hit?.mods ? { 'Nicole.c4Hit': q.hit.mods.includes('proc:nicole-c4'), ...(q.hit.modStats?.['proc:nicole-c4']?.amt ? { 'Nicole.c4Amount': q.hit.modStats['proc:nicole-c4'].amt } : {}), 'Nicole.c6Hit': Math.abs(ign - 0.4) < 1e-3 || Math.abs(ign - 1) < 1e-3 } : {}
    } },
  // (C4's EM comes with the Burst's cast, after the A4 addition of that Burst's own hits was worked out)
  LanYan: { status: [on('lanyan-c4', 'LanYan.c4AfterBurst')], timed: (q, i, _hp, _n, m) => ((m?.constellation ?? 0) >= 4 && q.hitter === i && /^Lustrous Moonrise/.test(q.hit?.abil ?? '') && (q.sinceAction?.(i, /^burst/) ?? 99) < 2 ? { 'LanYan.c4AfterBurst': false } : {}) },
  YumemizukiMizuki: { status: [on('dreamdrifter-state', 'YumemizukiMizuki.skillDream', 'any'), on('mizuki-rev-next', 'YumemizukiMizuki.revSwirl'), on('mizuki-a4', 'YumemizukiMizuki.a4Phec')],
    // (the Revelation's addition is consumed by the hit that takes it: gcsim logs the flat part)
    timed: (q, i, _hp, _n, m) => ({
      ...((m?.constellation ?? 0) >= 2 ? { 'YumemizukiMizuki.c2ResUp': q.upAtHit('mizuki-c2-anemo', -1) } : {}),
      // (gcsim takes her EM for the addition as the hit lands, half a second after the attack's own stats: revEm)
      ...(q.hitter === i && /^Dreamdrifter Continuous/.test(q.hit?.abil ?? '') ? { 'YumemizukiMizuki.revSwirl': (q.hit?.fl ?? 0) > 0, 'YumemizukiMizuki.revEm': (q.hit?.fl ?? 0) / 10 } : {}),
    }) },
  Jahoda: { status: [on('jahoda-a4', 'Jahoda.a4Heal')] },
  Illuga: { status: [on('illuga-a1-crit', 'Illuga.a1AfterSkillBurst'), on('illuga-a1-em', 'Illuga.a1AfterSkillBurst')] },
  Kaveh: { status: [on('kaveh-q', 'Kaveh.afterBurst', 'any')] },
  Varesa: { status: [on('rainbow-crash', 'Varesa.a1Rainbow')] },
  Sigewinne: { status: [on('sigewinne-convalescence', 'Sigewinne.a1Conva'), on('sigewinne-c6', 'Sigewinne.c6Healed')] },
  Tighnari: { status: [on('tighnari-a1', 'Tighnari.p1AfterWreath')] },
  Aloy: { status: [on('aloy-a1', 'Aloy.A1')] },
  Amber: { status: [on('amber-a4', 'Amber.A4')] },
  Chongyun: { status: [on('chongyun-a4', 'Chongyun.asc4', 'any', true)] },
  Ifa: { status: [on('ifa-a4', 'Ifa.a4NsBurst')] },
  Lisa: { status: [on('lisa-a4', 'Lisa.a4DefShred', 'any', true)] },
  Mika: { status: [on('soulwind', 'Mika.inSoulwind')] },
  Ningguang: { status: [on('ning-screen', 'Ningguang.a4Screen')] },
  Noelle: { status: [on('noelle-burst', 'Noelle.SweepingTime')] },
  Xinyan: { status: [on('xinyan-a4', 'Xinyan.p2Shield')] },
  Yanfei: { status: [on('yanfei-q', 'Yanfei.afterBurst')] },
  Xianyun: { status: [on('xianyun-a4-window', 'Xianyun.a4HasStacks')] },
}

/** team-wide rules: resonances and reaction debuffs as gcsim applies them per hit */
const TEAM_STATUS: Status[] = [
  on('dendro-res-30', 'team.dendroRes30'), on('dendro-res-20', 'team.dendroRes20'),
]
/** Radiance conditions of the kits (one state of two, or a toggle), by character */
const RADIANCE_COND: Record<string, (sc: boolean, ss: boolean) => Conds> = {
  Sandrone: (sc, ss) => ({ 'Sandrone.a0StellarRadiance': sc ? 1 : ss ? 2 : 0 }),
  Odette: (sc, ss) => ({ 'Odette.a0StellarRadiance': sc ? 1 : ss ? 2 : 0 }),
  Alyosha: (sc) => ({ 'Alyosha.a0StellarRadianceSc': sc }),
  Mitya: (sc) => ({ 'Mitya.a0StellarRadianceSc': sc }),
  Valeriy: (sc) => ({ 'Valeriy.a0StellarRadianceSc': sc }),
  Vesna: (_sc, ss) => ({ 'Vesna.a0StellarRadiance': ss }),
  Anastasya: (sc, ss) => ({ 'Anastasya.a0StellarRadiance': ss ? 2 : sc ? 1 : 0 }),
  Danica: (sc) => ({ 'Danica.a0StellarRadianceSc': sc }),
}
const teamTimed = (q: Query, keys: string[] = []): Conds => {
  const mods = q.hit?.mods
  // Polestar Field: gcsim keeps its status on every character while the player stands in it, and logs the stacks each
  // time the field counts them (counter PS); a new field has none yet (Cryo/Electro +20%, Stellar-Conduct at 1)
  // (a hit that lists its modifiers has the field's bonus only if it lists it: a summon keeps what its owner had)
  const field = q.hit?.mods ? q.hit.mods.some((x) => /polestar-field-(cryo|electro)$/.test(x)) || !!q.hit.modStats?.['react-bonus'] && q.up('polestar-field', q.hitter) : q.up('polestar-field', q.hitter)
  const listed = q.hit?.modStats?.['polestar-field-cryo']?.['cryo%'] ?? q.hit?.modStats?.['polestar-field-electro']?.['electro%']
  const radiance: Conds = {}
  keys.forEach((k, i) => {
    const sc = q.up('polestar-field', i), ss = q.up('radiance-stellar-swirl', i)
    Object.assign(radiance, { [`${k}.lockStellarRadianceSc`]: sc, [`${k}.lockStellarRadianceSs`]: ss }, RADIANCE_COND[k]?.(sc, ss))
  })
  return {
    ...radiance,
    // (Physical RES −40%: Superconduct's own status, or the field's on the enemies inside)
    'team.superconduct': q.upAtHit('superconduct-phys-shred', -1) || q.upAtHit('polestar-field-phys-shred', -1),
    'team.polestarField': field,
    // (the hit's own list of modifiers has the field's Cryo/Electro bonus, 20% with no stacks, then 28% + 1% per stack)
    'team.polestarStacks': !field ? 0 : listed !== undefined ? (listed < 0.25 ? 0 : Math.round((listed - 0.28) * 100)) : q.counter('PS', 0) ?? 0,
    // Cryo Resonance CRIT only against a Cryo-affected or Frozen enemy; Geo Resonance as gcsim applies it per hit (its
    // DMG bonus is an attack mod, its Geo RES shred a RES mod, both keyed geo-res)
    // (a hit that consumes the Cryo aura itself, as a Superconduct trigger, is computed without it: gcsim lists the modifier only when it applied)
    // (a Stellar Swirl part's list has the contributor's stat modifiers only, not its attack modifiers: gcsim's part has
    // Cryo Resonance's CRIT Rate against the Cryo-swirled enemy)
    'team.cryoAffected': q.hit?.modStats?.['ssw-crit'] ? q.hit.modStats['ssw-crit'].cr > 0.15 - 1e-6 : mods && !/^Stellar Swirl/.test(q.hit?.abil ?? '') ? mods.includes('pre:cryo-res') : !(q.hit?.off ?? []).includes('cryo-res'),
    'team.geoResonance': mods ? mods.includes('pre:geo-res') : !(q.hit?.off ?? []).includes('geo-res'),
    'team.geoResonanceShred': mods ? mods.includes('res:geo-res') : q.upAtHit('geo-res', -1),
  }
}

/** Status mapping, per-hit conditions, snapshots and retries for any team, from its characters' specs. */
export function specFor(team: TeamCtx): Pick<GcsimTimeline, 'status' | 'timed' | 'snapshot' | 'retry' | 'abilRows'> {
  const keys = team.members.map((m) => m.key)
  const specs = keys.map((k) => CHAR_SPECS[k])
  const status = [...TEAM_STATUS, ...specs.flatMap((s) => s?.status ?? [])]
  const snapshot = specs.flatMap((s, i) => s?.snapshot?.(i) ?? [])
  const retry = Object.assign({}, ...specs.map((s) => s?.retry ?? {}))
  return {
    status,
    snapshot,
    retry,
    abilRows: specs.flatMap((x, i) => (x?.abilRows ?? []).map(([re, id]): [number, RegExp, string] => [i, re, id])),
    timed: (q) => {
      const hp = (c: number) => q.counter('h', c) ?? 100
      const out: Conds = teamTimed(q, keys)
      specs.forEach((s, i) => { if (s?.timed) Object.assign(out, s.timed(q, i, hp, keys.length, team.members[i])) })
      return out
    },
  }
}

/** A preset's hand mapping with the characters' own specs under it: what the preset's rules do not decide (states of
 * constellations above the preset's, mostly) is read from the run instead of staying at its best-case default. */
export function withSpec(tl: GcsimTimeline, team: TeamCtx): GcsimTimeline {
  const sp = specFor(team)
  const has = new Set(tl.status.map((x) => x.cond))
  const fixed = new Set(Object.keys(tl.conds))
  const was = tl.team().members
  const moved = team.members.filter((m, i) => was[i]?.key === m.key && was[i].constellation !== m.constellation).map((m) => `${m.key}.`)
  return {
    ...tl,
    infer: true,
    status: [...tl.status, ...sp.status.filter((x) => !has.has(x.cond))],
    retry: { ...sp.retry, ...tl.retry },
    abilRows: [...(tl.abilRows ?? []), ...(sp.abilRows ?? [])],
    timed: (q) => {
      const out: Conds = {}, own = sp.timed!(q)
      for (const [k, v] of Object.entries(own)) if (!has.has(k) && !fixed.has(k)) out[k] = v
      Object.assign(out, tl.timed?.(q))
      // (the preset's own rules were checked at its constellations: for a member moved off them, that character's spec decides)
      for (const [k, v] of Object.entries(own)) if (moved.some((p) => k.startsWith(p)) && !has.has(k)) out[k] = v
      return out
    },
  }
}
