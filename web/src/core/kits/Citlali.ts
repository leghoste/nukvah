// Port of GO libs/gi/sheets/src/Characters/Citlali/index.tsx.
import data from '../../data/characters/Citlali.json'
import type { Kit } from '../engine/types'
import { extendGeneric, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
// GO dm.skill: 0 Obsidian Tzitzimitl DMG, 4 Frostfall Storm DMG; dm.burst: 0 Ice Storm DMG, 1 Spiritvessel Skull DMG
const p2 = (i: number) => scalar(sp, 'passive2', i)
const asc4 = (lv: number) => lv >= 70

export const Citlali: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    { id: 'obsidian', label: t('Skill: Obsidian Tzitzimitl', 'Навык: обсидиановый Цицимитль'), talent: 'skill', element: 'cryo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    {
      id: 'frostfall', label: t('Skill: Frostfall Storm', 'Навык: ледяная буря'), talent: 'skill', element: 'cryo', move: 'skill', kind: { type: 'talent', scaling: { atk: S[4] } },
      // A4: +90% of EM to Frostfall Storm
      extra: (c) => (asc4(c.member(c.owner).level) ? { skill_dmgInc: p2(0) * ownerTotal(c, 'eleMas') } : {}),
    },
    {
      id: 'iceStorm', label: t('Burst: Ice Storm', 'Взрыв: ледяной шторм'), talent: 'burst', element: 'cryo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } },
      // A4: +1200% of EM to Ice Storm
      extra: (c) => (asc4(c.member(c.owner).level) ? { burst_dmgInc: p2(1) * ownerTotal(c, 'eleMas') } : {}),
    },
    { id: 'skull', label: t('Burst: Spiritvessel Skull', 'Взрыв: череп-сосуд'), talent: 'burst', element: 'cryo', move: 'burst', kind: { type: 'talent', scaling: { atk: B[1] } } },
    { id: 'c4', label: t('C4: extra hit (1800% EM)', 'C4: доп. удар (1800% МС)'), talent: 'skill', element: 'cryo', move: 'skill',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation4', 0) * (stats.eleMas ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 4 },
  ],
  buffs: [
    {
      id: 'a1', label: t('A1: Pyro and Hydro RES down', 'A1: снижение пиро- и гидро-сопротивления'), target: 'team', minAsc: 1,
      cond: { id: 'a1NsFreezeMelt', label: t('After Frozen/Melt with Opal Shield', 'После заморозки/таяния'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'passive1', 2) + (c.member(c.owner).constellation >= 2 ? scalar(sp, 'constellation2', 3) : 0)
        return { pyro_enemyRes_: -v, hydro_enemyRes_: -v }
      },
    },
    {
      id: 'c1', label: t('C1: Opal Blades, DMG +200% EM to others', 'C1: опаловые клинки, урон +200% МС другим'), target: 'others', minConst: 1,
      cond: { id: 'c1BladeConsume', label: t('Blade stack consumed', 'Потрачен клинок'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'constellation1', 0) * ownerTotal(c, 'eleMas')
        return { normal_dmgInc: v, charged_dmgInc: v, plunging_dmgInc: v, skill_dmgInc: v, burst_dmgInc: v }
      },
    },
    { id: 'c2self', label: t('C2: EM +125', 'C2: МС +125'), target: 'self', minConst: 2, value: () => ({ eleMas: scalar(sp, 'constellation2', 0) }) },
    {
      id: 'c2team', label: t('C2: EM +250 to the shielded active character', 'C2: МС +250 активному под щитом'), target: 'active', minConst: 2,
      cond: { id: 'c2ShieldEleMas', label: t('Protected by the Opal Shield', 'Под опаловым щитом'), kind: 'toggle', default: true },
      value: (c) => (c.target === c.owner ? {} : { eleMas: scalar(sp, 'constellation2', 1) }),
    },
    {
      id: 'c6', label: t('C6: DMG per Nightsoul consumed', 'C6: урон за потраченную Ночную душу'), target: 'team', minConst: 6,
      cond: { id: 'c6NsConsumed', label: t('Nightsoul points consumed', 'Потрачено очков Ночного духа'), kind: 'stacks', max: 40, default: 40 },
      value: (c) => {
        const n = Math.min(num(c.cond('c6NsConsumed')), scalar(sp, 'constellation6', 3))
        const out: Record<string, number> = { pyro_dmg_: n * scalar(sp, 'constellation6', 0), hydro_dmg_: n * scalar(sp, 'constellation6', 1) }
        if (c.target === c.owner) out.dmg_ = n * scalar(sp, 'constellation6', 2)
        return out
      },
    },
  ],
})
