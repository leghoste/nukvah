// Port of GO libs/gi/sheets/src/Characters/Nahida/index.tsx (C0–C2 damage parts).
import data from '../../data/characters/Nahida.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.skill: 0 press, 1 hold, 2/3 Tri-Karma Purification ATK/EM; dm.burst: 0/1 Karma DMG bonus with 1/2+ Pyro
const p2 = (i: number) => scalar(sp, 'passive2', i)

const karmaExtra = (c: BuffCtx): Record<string, number> => {
  const m = c.member(c.owner)
  const out: Record<string, number> = {}
  // Burst: Karma DMG bonus by Pyro count (C1 counts one extra)
  if (num(c.cond('partyInBurst'))) {
    const pyro = (c.tally.element.pyro ?? 0) + (m.constellation >= 1 ? 1 : 0)
    if (pyro >= 1) out.skill_dmg_ = at(B[pyro === 1 ? 0 : 1], talentLevelOf(m, boosts, 'burst'))
  }
  // A4: +0.1% DMG and +0.03% CRIT Rate per EM above 200 (up to 800 counted)
  if (ascOf(m) >= 4) {
    const over = Math.min(Math.max(ownerTotal(c, 'eleMas') - p2(0), 0), p2(1))
    out.skill_dmg_ = (out.skill_dmg_ ?? 0) + over * p2(2)
    out.skill_critRate_ = over * p2(3)
  }
  return out
}

export const Nahida: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    { id: 'press', label: t('Skill press', 'Навык (нажатие)'), talent: 'skill', element: 'dendro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'hold', label: t('Skill hold', 'Навык (удержание)'), talent: 'skill', element: 'dendro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } } },
    { id: 'karma', label: t('Tri-Karma Purification', 'Очищение трёх карм'), talent: 'skill', element: 'dendro', move: 'skill',
      kind: { type: 'talent', scaling: { atk: S[2], eleMas: S[3] } }, extra: karmaExtra },
    // C6: Karmic Oblivion, 200% ATK + 400% EM, Skill DMG (gcsim nahida/cons.go makeC6CB; up to 6 after her Burst)
    { id: 'karmicOblivion', label: t('C6: Karmic Oblivion', 'C6: Кармическое забвение'), talent: 'skill', element: 'dendro', move: 'skill',
      kind: { type: 'talent', scaling: { atk: [2], eleMas: [4] } }, extra: karmaExtra, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'burst', label: t('Shrine of Maya: party in the field', 'Святилище Майи: отряд в поле'), target: 'self',
      cond: { id: 'partyInBurst', label: t('Party in the Burst field', 'Отряд в поле взрыва'), kind: 'toggle', default: true }, value: () => ({}) },
    {
      // A1: active character gains 25% of the party's highest EM (max 250)
      id: 'a1', label: t('A1: EM to the active character', 'A1: МС активному'), target: 'active', minAsc: 1,
      cond: { id: 'condA1ActiveInBurst', label: t('Active character in the Burst field', 'Активный в поле взрыва'), kind: 'toggle', default: true },
      // GO: teamBuff.total.eleMas from tally.maxEleMas (premod EM), so the bonus never feeds its own maximum
      // KQM TCL evidence vault ("Snapshots EM value on-cast") and gcsim (calcA1Buff at Burst cast) agree: the bonus is
      // fixed when the Burst is cast. A rotation gives that amount as Nahida.a1EmAmount; without one it is the live value.
      value: (c) => {
        const snap = c.cond('a1EmAmount')
        if (typeof snap === 'number' && snap > 0) return { eleMas_total: snap }
        const maxEm = Math.max(...c.premod.map((s) => s.eleMas ?? 0))
        return { eleMas_total: Math.min(scalar(sp, 'passive1', 0) * maxEm, scalar(sp, 'passive1', 1)) }
      },
    },
    // C2: on enemies marked by her Seed of Skandha, Burning, Bloom, Hyperbloom and Burgeon crit at 20% / 100%
    // (gcsim nahida/cons.go c2; Bountiful Cores too)
    { id: 'c2crit', label: t('C2: Bloom reactions and Burning can crit (20% / 100%)', 'C2: реакции бутонизации и горение критуют (20% / 100%)'), target: 'team', minConst: 2,
      cond: { id: 'c2Marked', label: t('Enemy marked by Seed of Skandha', 'Враг отмечен семенем Скандхи'), kind: 'toggle', default: true },
      value: () => Object.fromEntries(['burning', 'bloom', 'hyperbloom', 'burgeon'].flatMap((r) => [[`${r}_critRate_`, 0.2], [`${r}_critDMG_`, 1]])) },
    // C2: "The CRIT Rate and CRIT DMG of Lunar-Bloom DMG received are increased by 10% and 20%" (game text; gcsim
    // nahida-c2-lunarbloom)
    { id: 'c2lunar', label: t('C2: Lunar-Bloom CRIT Rate +10%, CRIT DMG +20% on marked enemies', 'C2: крит. шанс +10% и крит. урон +20% лунной бутонизации по отмеченным'), target: 'team', minConst: 2,
      cond: { id: 'c2LunarMarked', label: t('Enemy marked by Seed of Skandha', 'Враг отмечен семенем Скандхи'), kind: 'toggle', default: true },
      value: () => ({ lunarbloom_critRate_: 0.1, lunarbloom_critDMG_: 0.2 }) },
    // C4: EM +100/120/140/160 with 1/2/3/4+ nearby enemies marked by the Seed of Skandha
    { id: 'c4', label: t('C4: EM by marked enemies', 'C4: МС за отмеченных врагов'), target: 'self', minConst: 4,
      cond: { id: 'c4Marked', label: t('Marked enemies nearby', 'Отмеченных врагов рядом'), kind: 'stacks', max: 4, default: 1 },
      value: (c) => { const n = Math.min(num(c.cond('c4Marked') ?? 1), 4); return n > 0 ? { eleMas: 80 + 20 * n } : {} } },
    { id: 'c2', label: t('C2: DEF −30% after Quicken/Aggravate/Spread', 'C2: защита −30% после стимуляции'), target: 'team', minConst: 2,
      cond: { id: 'c2Quicken', label: t('Enemy affected by Quicken', 'Враг под стимуляцией'), kind: 'toggle', default: true },
      value: () => ({ enemyDefRed_: scalar(sp, 'constellation2', 1) }) },
  ],
})
