// Port of GO libs/gi/sheets/src/Characters/Durin/index.tsx (incl. the Hexerei "Secret Rite" locked passive).
import data from '../../data/characters/Durin.json'
import type { BuffCtx, HitDef, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { extendGeneric, hexereiOn, HEXEREI_TOGGLE, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
// GO dm.skill: 0 Confirmation of Purity, 1..3 Denial of Darkness hits; dm.burst: 0..2 Purity hits, 3..5 Darkness hits,
// 6 Dragon of White Flame, 7 Dragon of Dark Decay. passive1: White form: Pyro RES −20% (and the reacting element's);
// Dark form: Vaporize/Melt DMG +40%. passive2: dragon hits ×(1 + 3% per 100 ATK, max +75%). C4 Burst DMG +40%;
// C6 Burst ignores 30% DEF (Dark +40% more)
const dark = (c: BuffCtx) => !!num(c.cond('darkForm'))
// Hexerei: Secret Rite raises the A1 effects by 75%
const a1x = (c: BuffCtx) => (hexereiOn(c) ? 1 + scalar(sp, 'lockedPassive', 0) : 1)
const dragonMult = (c: BuffCtx) => (ascOf(c.member(c.owner)) >= 4 && num(c.cond('a4Stack'))
  ? 1 + Math.min(scalar(sp, 'passive2', 1), scalar(sp, 'passive2', 0) * ownerTotal(c, 'atk') / 100) : 1)
const c6 = (darkHit: boolean) => (c: BuffCtx) => (c.member(c.owner).constellation >= 6
  ? { enemyDefIgn_: scalar(sp, 'constellation6', 0) + (darkHit ? scalar(sp, 'constellation6', 3) : 0) } : {})
const hit = (id: string, en: string, ru: string, talent: 'skill' | 'burst', mv: number[], extra?: HitDef['extra'], special?: HitDef['special'], enabled?: HitDef['enabled']): HitDef => ({
  id, label: t(en, ru), talent, element: 'pyro', move: talent, kind: { type: 'talent', scaling: { atk: mv } }, extra, special, enabled,
})

export const Durin: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  // (the Burst's hits are of the form it is cast in: Principle of Purity in White, of Darkness in Dark; its third hit has
  // the same multiplier in both)
  hits: [
    hit('purity', 'Skill: Confirmation of Purity', 'Навык: подтверждение чистоты', 'skill', S[0]),
    hit('denial1', 'Skill: Denial of Darkness 1', 'Навык: отрицание тьмы 1', 'skill', S[1]),
    hit('denial2', 'Skill: Denial of Darkness 2', 'Навык: отрицание тьмы 2', 'skill', S[2]),
    hit('denial3', 'Skill: Denial of Darkness 3', 'Навык: отрицание тьмы 3', 'skill', S[3]),
    hit('burstPurity1', 'Burst: Principle of Purity 1', 'Взрыв: принцип чистоты 1', 'burst', B[0], c6(false), undefined, (c) => !dark(c)),
    hit('burstPurity2', 'Burst: Principle of Purity 2', 'Взрыв: принцип чистоты 2', 'burst', B[1], c6(false), undefined, (c) => !dark(c)),
    hit('burstPurity3', 'Burst: Principle of Purity 3', 'Взрыв: принцип чистоты 3', 'burst', B[2], c6(false), undefined, (c) => !dark(c)),
    hit('burstDark1', 'Burst: Principle of Darkness 1', 'Взрыв: принцип тьмы 1', 'burst', B[3], c6(true), undefined, dark),
    hit('burstDark2', 'Burst: Principle of Darkness 2', 'Взрыв: принцип тьмы 2', 'burst', B[4], c6(true), undefined, dark),
    hit('burstDark3', 'Burst: Principle of Darkness 3', 'Взрыв: принцип тьмы 3', 'burst', B[5], c6(true), undefined, dark),
    hit('whiteDragon', 'Dragon of White Flame', 'Дракон белого пламени', 'burst', B[6], c6(false), dragonMult, (c) => !dark(c)),
    hit('decayDragon', 'Dragon of Dark Decay', 'Дракон чёрного разложения', 'burst', B[7], c6(true), dragonMult, dark),
  ],
  buffs: [
    { id: 'form', label: t('Burst form: Dark (off = White)', 'Форма взрыва: тьма (выкл. = свет)'), target: 'self',
      cond: { id: 'darkForm', label: t('Dark form', 'Тёмная форма'), kind: 'toggle', default: false }, value: () => ({}) },
    { id: 'a1white', label: t('A1 (White): Pyro and reacting-element RES −20%', 'A1 (свет): сопротивление пиро и реагирующего элемента −20%'), target: 'team', minAsc: 1,
      cond: { id: 'a1White', label: t('After a reaction with the White dragon', 'После реакции с белым драконом'), kind: 'toggle', default: true },
      value: (c) => {
        if (dark(c)) return {}
        // Pyro RES and the RES of the element reacting with the White dragon (Dendro/Electro/Anemo/Geo members present;
        // gcsim durin-a1-<element>)
        // (a rotation says which of them the enemy has at the hit: a1White_<element>)
        const v = -scalar(sp, 'passive1', 0) * a1x(c), out: Record<string, number> = {}
        for (const e of ['pyro', 'dendro', 'electro', 'anemo', 'geo']) {
          const told = c.cond(`a1White_${e}`)
          if (told === undefined ? e === 'pyro' || (c.tally.element[e] ?? 0) >= 1 : told) out[`${e}_enemyRes_`] = v
        }
        return out
      } },
    // (from the Dark Burst on, while its dragon is out: a Skill that chose Dark gives nothing before it; gcsim durin-a1-black)
    { id: 'a1dark', label: t('A1 (Dark): Vaporize/Melt DMG +40%', 'A1 (тьма): урон пара/таяния +40%'), target: 'self', minAsc: 1,
      cond: { id: 'a1DarkDragon', label: t('Dragon of Dark Decay is out', 'Дракон чёрного разложения призван'), kind: 'toggle', default: true },
      value: (c) => (dark(c) && num(c.cond('a1DarkDragon')) ? { vaporize_dmg_: scalar(sp, 'passive1', 2) * a1x(c), melt_dmg_: scalar(sp, 'passive1', 3) * a1x(c) } : {}) },
    { id: 'a4', label: t('A4: dragon DMG ×(1 + 3% per 100 ATK)', 'A4: урон дракона ×(1 + 3% за 100 атаки)'), target: 'self',
      cond: { id: 'a4Stack', label: t('Stacks gained', 'Стаки получены'), kind: 'toggle', default: true }, value: () => ({}) },
    HEXEREI_TOGGLE,
    { id: 'c4', label: t('C4: Burst DMG +40%', 'C4: урон взрыва +40%'), target: 'self', minConst: 4,
      value: () => ({ burst_dmg_: scalar(sp, 'constellation4', 2) }) },
    // C1: Cycle of Enlightenment, 20 stacks from the Burst for 20s. White: the other members, one stack a hit of the
    // active one (Normal, Charged, Plunging, Skill, Burst), +60% of Durin's ATK; Dark: his own Burst hits, two stacks a
    // hit, +150% of his ATK (a rotation says which hits had it: c1Cycle)
    { id: 'c1white', label: t("C1 (White): the active member's hits + 60% of Durin's ATK (20 stacks)", 'C1 (свет): удары активного + 60% атаки Дурина (20 стаков)'), target: 'others', minConst: 1,
      cond: { id: 'c1Cycle', label: t('Cycle of Enlightenment stacks left', 'Есть стаки цикла просветления'), kind: 'toggle', default: true },
      // (a rotation gives the amount gcsim added, Durin.c1Amount)
      value: (c) => { if (dark(c) || c.target !== c.team.active) return {}; const amt = c.cond('c1Amount'); const v = typeof amt === 'number' ? amt : scalar(sp, 'constellation1', 3) * ownerTotal(c, 'atk'); return { normal_dmgInc: v, charged_dmgInc: v, plunging_dmgInc: v, skill_dmgInc: v, burst_dmgInc: v } } },
    { id: 'c1dark', label: t('C1 (Dark): Burst hits + 150% of ATK (10 hits)', 'C1 (тьма): удары взрыва + 150% атаки (10 ударов)'), target: 'self', minConst: 1,
      value: (c) => { const amt = c.cond('c1Amount'); return dark(c) && num(c.cond('c1Cycle')) ? { burst_dmgInc: typeof amt === 'number' ? amt : scalar(sp, 'constellation1', 5) * ownerTotal(c, 'atk') } : {} } },
    // C2: for 20s after the Burst, a Pyro reaction of the party (or Pyro/Dendro DMG to a Burning enemy) gives everyone
    // +50% Pyro DMG and +50% DMG of the other element involved, for 6s (a rotation says which elements: c2_<element>)
    { id: 'c2', label: t('C2: party Pyro and reacting-element DMG +50% after a Pyro reaction', 'C2: пиро урон и урон реагирующего элемента отряда +50% после пиро реакции'), target: 'team', minConst: 2,
      cond: { id: 'c2Active', label: t('After a Pyro reaction (6s)', 'После пиро реакции (6 с)'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'constellation2', 2), out: Record<string, number> = {}, on = !!num(c.cond('c2Active'))
        for (const e of ['pyro', 'hydro', 'cryo', 'electro', 'anemo', 'geo', 'dendro']) {
          const told = c.cond(`c2_${e}`)
          if (told === undefined ? on && (e === 'pyro' || (c.tally.element[e] ?? 0) >= 1) : told) out[`${e}_dmg_`] = v
        }
        return out
      } },
    // C6, White form: an enemy hit by Principle of Purity or the Dragon of White Flame loses 30% DEF for 6s (for everyone)
    { id: 'c6def', label: t('C6 (White): enemy DEF −30% after a Burst hit', 'C6 (свет): защита врага −30% после попадания взрыва'), target: 'team', minConst: 6,
      cond: { id: 'c6DefDown', label: t('After a White Burst hit (6s)', 'После попадания светлого взрыва (6 с)'), kind: 'toggle', default: true },
      // (an enemy White hits debuffed keeps it for its 6s after a switch to Dark: a rotation that reads it says so, c6Read)
      value: (c) => (dark(c) && c.cond('c6Read') === undefined ? {} : { enemyDefRed_: scalar(sp, 'constellation6', 1) }) },
  ],
})
