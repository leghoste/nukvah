// Port of GO libs/gi/sheets/src/Characters/Mavuika/index.tsx.
import data from '../../data/characters/Mavuika.json'
import type { BuffCtx, HitDef, Kit, Move } from '../engine/types'
import { ascOf } from '../stats'
import { at, extendGeneric, num, ownerCap, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'burst', c5: 'skill' } as const
// GO dm.skill: 0 skill, 1 Ring of Searing Radiance, 3..7 Flamestrider N1..N5, 8 sprint, 9 CA cyclic, 10 CA final, 11 plunge
// GO dm.burst: 0 Sunfell Slice, 2 Sunfell dmgInc ×ATK×Spirit, 3 Flamestrider NA dmgInc, 4 Flamestrider CA dmgInc
const spirit = (c: BuffCtx) => Math.min(Math.max(num(c.cond('burstSpirit')), 0), scalar(sp, 'burst', 8))
const burstLv = (c: BuffCtx) => talentLevelOf(c.member(c.owner), boosts, 'burst')
const hasC2 = (c: BuffCtx) => c.member(c.owner).constellation >= 2
/** C2 Ring form lowers enemy DEF by 20%; Flamestrider attacks do not benefit before C6 (GO antiC2RingForm). */
const ringDefFix = (c: BuffCtx): Record<string, number> =>
  hasC2(c) && c.member(c.owner).constellation < 6 && num(c.cond('c2RingForm')) ? { enemyDefRed_: -scalar(sp, 'constellation2', 1) } : {}

function strider(i: number, id: string, en: string, ru: string, move: Move, burstIdx: 3 | 4 | null, c2Idx: 2 | 3 | null): HitDef {
  return {
    id, label: t(en, ru), talent: 'skill', element: 'pyro', move,
    kind: { type: 'talent', scaling: { atk: S[i] } }, ...(move === 'normal' ? { simTalent: 'auto' as const } : {}),
    extra: (c) => {
      const out: Record<string, number> = { ...ringDefFix(c) }
      const atk = ownerTotal(c, 'atk')
      let inc = burstIdx !== null && num(c.cond('burstActive')) ? atk * at(B[burstIdx], burstLv(c)) * spirit(c) : 0
      if (c2Idx !== null && hasC2(c) && num(c.cond('c2FlameForm'))) inc += atk * scalar(sp, 'constellation2', c2Idx)
      if (inc) out[`${move}_dmgInc`] = inc
      return out
    },
  }
}

/** seconds since the Burst the A4 bonus decays over; none from C4, where it stays whole (the picker hides then) */
const a4Seconds = ownerCap((m) => (m.constellation >= 4 ? 0 : 19))

export const Mavuika: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    { id: 'skill', label: t('Skill DMG', 'Урон навыка'), talent: 'skill', element: 'pyro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[0] } } },
    { id: 'ring', label: t('Ring of Searing Radiance', 'Кольцо обжигающего сияния'), talent: 'skill', element: 'pyro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[1] } } },
    strider(3, 'striderN1', 'Flamestrider N1', 'Огнеход: обычная 1', 'normal', 3, 2),
    strider(4, 'striderN2', 'Flamestrider N2', 'Огнеход: обычная 2', 'normal', 3, 2),
    strider(5, 'striderN3', 'Flamestrider N3', 'Огнеход: обычная 3', 'normal', 3, 2),
    strider(6, 'striderN4', 'Flamestrider N4', 'Огнеход: обычная 4', 'normal', 3, 2),
    strider(7, 'striderN5', 'Flamestrider N5', 'Огнеход: обычная 5', 'normal', 3, 2),
    strider(8, 'sprint', 'Flamestrider sprint', 'Огнеход: рывок', 'skill', null, null),
    strider(9, 'striderCAcyclic', 'Flamestrider Charged (cyclic)', 'Огнеход: заряженная (цикл)', 'charged', 4, 3),
    strider(10, 'striderCAfinal', 'Flamestrider Charged (final)', 'Огнеход: заряженная (финал)', 'charged', 4, 3),
    strider(11, 'striderPlunge', 'Flamestrider Plunge', 'Огнеход: удар в падении', 'plunging', null, null),
    {
      id: 'sunfell', label: t('Burst: Sunfell Slice', 'Взрыв: Солнечный разрез'), talent: 'burst', element: 'pyro', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } },
      extra: (c) => {
        const atk = ownerTotal(c, 'atk')
        let inc = atk * at(B[2], burstLv(c)) * spirit(c)
        if (hasC2(c) && num(c.cond('c2FlameForm'))) inc += atk * scalar(sp, 'constellation2', 4)
        return { burst_dmgInc: inc }
      },
    },
    // C6: a Flamestrider crashes into what the Ring hits (200% ATK), and a Ring follows her on the Flamestrider (500%
    // ATK every 3s, as the in-game text reads, checked 2 Dec 2026; gcsim has 400%)
    { id: 'c6strider', label: t('C6: Flamestrider crash (Ring form)', 'C6: удар Огнехода (форма Кольца)'), talent: 'skill', element: 'pyro', move: 'skill',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 0) * (stats.atk ?? 0) }, enabled: (c) => c.member(c.owner).constellation >= 6 },
    { id: 'c6ring', label: t('C6: Ring of Searing Radiance (Flamestrider form)', 'C6: Кольцо обжигающего сияния (форма Огнехода)'), talent: 'skill', element: 'pyro', move: 'skill',
      kind: { type: 'talent', scaling: ({ stats }) => scalar(sp, 'constellation6', 1) * (stats.atk ?? 0) }, simMv: 4, enabled: (c) => c.member(c.owner).constellation >= 6 },
  ],
  buffs: [
    { id: 'burstActive', label: t('Crucible of Death and Life: Flamestrider attacks + Fighting Spirit × ATK', 'Горнило жизни и смерти: атаки огнехода + боевой дух × атака'), target: 'self',
      cond: { id: 'burstActive', label: t('Burst active', 'Взрыв активен'), kind: 'toggle', default: true }, value: () => ({}) },
    { id: 'spirit', label: t('Fighting Spirit consumed by Burst', 'Боевой дух, потраченный взрывом'), target: 'self',
      cond: { id: 'burstSpirit', label: t('Fighting Spirit', 'Боевой дух'), kind: 'stacks', max: 200, default: 200 }, value: () => ({}) },
    { id: 'a1', label: t('A1: ATK +30% after Nightsoul Burst', 'A1: атака +30% после Вспышки Ночного духа'), target: 'self', minAsc: 1,
      cond: { id: 'a1NsBurst', label: t('After a Nightsoul Burst (10s)', 'После Вспышки Ночного духа (10 с)'), kind: 'toggle', default: true },
      value: () => ({ atk_: scalar(sp, 'passive1', 0) }) },
    {
      // A4: active character DMG +0.2% per Spirit, decaying over 20s; C4 removes the decay and adds 10%
      id: 'a4', label: t('A4: active character DMG from Fighting Spirit', 'A4: урон активного от боевого духа'), target: 'active',
      cond: { id: 'a4TimeSinceBurst', label: t('Seconds since Burst', 'Секунд после взрыва'), kind: 'stacks', max: 19, maxFor: a4Seconds.maxFor, default: 0 },
      value: (c) => {
        const m = c.member(c.owner)
        if (ascOf(m) < 4) return {}
        const dur = scalar(sp, 'passive2', 1)
        // (20 s and more: no Burst behind it, at C4 too)
        if (num(c.cond('a4TimeSinceBurst')) >= dur) return {}
        const elapsed = m.constellation >= 4 ? 0 : num(c.cond('a4TimeSinceBurst'))
        const v = scalar(sp, 'passive2', 0) * 20 * spirit(c) * (dur - elapsed) / dur
        return { dmg_: v + (m.constellation >= 4 ? scalar(sp, 'constellation4', 0) : 0) }
      },
    },
    { id: 'c1', label: t('C1: ATK +40% on Spirit gain', 'C1: атака +40% при наборе духа'), target: 'self', minConst: 1,
      cond: { id: 'c1GainSpirit', label: t('After gaining Fighting Spirit (8s)', 'После набора духа (8 с)'), kind: 'toggle', default: true },
      value: () => ({ atk_: scalar(sp, 'constellation1', 2) }) },
    {
      id: 'c2base', label: t('C2: base ATK +200', 'C2: базовая атака +200'), target: 'self', minConst: 2,
      cond: { id: 'c2FlameForm', label: t('Flamestrider form', 'Форма Огнехода'), kind: 'toggle', default: true },
      // (in Nightsoul's Blessing, either form; a rotation says when she has it, as Mavuika.nsBlessing)
      value: (c) => (c.cond('nsBlessing') === false ? {} : { base_atk: scalar(sp, 'constellation2', 0) }),
    },
    {
      id: 'c2ring', label: t('C2: Ring form, enemy DEF −20%', 'C2: форма Кольца, защита врага −20%'), target: 'team', minConst: 2,
      // (C6: the Ring is out in the Flamestrider form too, so its DEF reduction is there in both forms)
      cond: { id: 'c2RingForm', label: t('Ring of Searing Radiance form', 'Форма Кольца'), kind: 'toggle', default: false, defaultFor: (team, owner) => team.members[owner].constellation >= 6 },
      value: () => ({ enemyDefRed_: scalar(sp, 'constellation2', 1) }),
    },
  ],
})
