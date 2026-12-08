// Port of GO libs/gi/sheets/src/Characters/Kaveh/index.tsx (talent hits from the generic table).
import data from '../../data/characters/Kaveh.json'
import type { BuffCtx, Kit } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, hitTalentLevel, num, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.burst[2]: party Bloom DMG bonus and Kaveh's Dendro infusion during the Burst; passive2 (A4): EM +25 per Normal/
// Charged/Plunging hit during the Burst (4 stacks); C4 Bloom DMG +60%; C6 extra 61.8% ATK Dendro hit
const inBurst = (c: BuffCtx) => !!num(c.cond('afterBurst'))

export const Kaveh: Kit = extendGeneric(data, {
  infusion: { element: 'dendro', when: inBurst },
  hits: [
    { id: 'c6', label: t('C6: Pairidaeza’s Dreams (61.8% ATK)', 'C6: мечты Пайридэзы (61,8% атаки)'), talent: 'burst', element: 'dendro', move: 'other',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'burst', label: t('Painted Dome: party Bloom DMG bonus, Dendro infusion', 'Расписной купол: бонус цветения отряда, дендро наделение'), target: 'team',
      cond: { id: 'afterBurst', label: t('During the Burst', 'Во время взрыва'), kind: 'toggle', default: true },
      value: (c) => (inBurst(c) ? { bloom_dmg_: at(B[2], hitTalentLevel(c.member(c.owner), boosts, 'burst', c.total[c.owner])) } : {}) },
    { id: 'a4', label: t('A4: EM +25 per hit during the Burst (4 stacks)', 'A4: МС +25 за удар во время взрыва (4 стака)'), target: 'self', minAsc: 4,
      cond: { id: 'a4Stacks', label: t('Stacks', 'Стаки'), kind: 'stacks', max: 4, default: 4 },
      value: (c) => (ascOf(c.member(c.owner)) >= 4 && inBurst(c) ? { eleMas: Math.min(4, num(c.cond('a4Stacks'))) * scalar(sp, 'passive2', 1) } : {}) },
    { id: 'c2', label: t('C2: Normal Attack SPD +15% during the Burst', 'C2: скорость обычной атаки +15% во время взрыва'), target: 'self', minConst: 2,
      cond: { id: 'afterBurst', label: t('During the Burst', 'Во время взрыва'), kind: 'toggle', default: true }, value: () => ({ atkSPD_: scalar(sp, 'constellation2', 0) }) },
    { id: 'c4', label: t('C4: Bloom DMG +60%', 'C4: урон цветения +60%'), target: 'self', minConst: 4, value: () => ({ bloom_dmg_: scalar(sp, 'constellation4', 0) }) },
  ],
})
