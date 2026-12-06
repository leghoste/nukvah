// Port of GO libs/gi/sheets/src/Characters/Xilonen/index.tsx.
import data from '../../data/characters/Xilonen.json'
import type { BuffCtx, CondDef, HitDef, Kit } from '../engine/types'
import { getCharacter } from '../engine/registry'
import { at, extendGeneric, ownerTotal, scalar, t, talentLevelOf, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const A = sp.auto
const S = sp.skill
const B = sp.burst
const boosts = { c3: 'skill', c5: 'burst' } as const
// GO dm.nightsoul.hitArr = auto[9..12] (Blade Roller, DEF, Geo); dm.skill: 0 rush DMG, 1 RES shred;
// dm.burst: 0 skill DMG, 4 beat DMG
const roller = (i: number, n: number): HitDef => ({
  id: `roller${n}`, label: t(`Blade Roller ${n}-Hit`, `Роликовые коньки: удар ${n}`), talent: 'auto', element: 'geo', move: 'normal',
  kind: { type: 'talent', scaling: { def: A[i] } },
})
const BUFFABLE = ['pyro', 'hydro', 'cryo', 'electro'] as const
// one sample converts per Pyro/Hydro/Cryo/Electro party member, not per distinct element: two Pyro members take two
// (game text; gcsim counts the same way)
const converted = (c: BuffCtx) => Math.min(3, BUFFABLE.reduce((a, e) => a + (c.tally.element[e] ?? 0), 0))

// (with fewer than two converted sources her Normal Attacks give no Nightsoul points: the converted one is not activated)
const SOURCE: CondDef = { id: 'sourceActive', label: t('Converted samplers activated (15s)', 'Изменённые сэмплеры активированы (15 с)'), kind: 'toggle', default: true,
  defaultFor: (team) => team.members.filter((m) => (BUFFABLE as readonly string[]).includes(getCharacter(m.key).element)).length >= 2 }
const GEO_SOURCE: CondDef = { id: 'geoSource', label: t('Geo sampler active (Nightsoul\'s Blessing)', 'Гео-сэмплер активен (Благословение Ночного духа)'), kind: 'toggle', default: true }

export const Xilonen: Kit = extendGeneric(data, {
  drop: ['auto7', 'auto8', 'auto9', 'auto10'],
  dropTalents: ['skill', 'burst'],
  hits: [
    roller(9, 1), roller(10, 2), roller(11, 3), roller(12, 4),
    { id: 'rush', label: t('Skill: Yohual\'s Scratch', 'Навык: царапина Йохуаля'), talent: 'skill', element: 'geo', move: 'skill', kind: { type: 'talent', scaling: { def: S[0] } } },
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'geo', move: 'burst', kind: { type: 'talent', scaling: { def: B[0] } } },
    { id: 'beat', label: t('Burst: follow-up beat', 'Взрыв: дополнительный удар'), talent: 'burst', element: 'geo', move: 'burst', kind: { type: 'talent', scaling: { def: B[4] } } },
  ],
  buffs: [
    {
      // Sources convert to the party's Pyro/Hydro/Cryo/Electro; a Geo source stays when fewer than 3 converted.
      // (game text, gcsim skill.go: the Geo sources work throughout Nightsoul's Blessing, the converted ones only once
      // activated at 90 Nightsoul points, which Normal Attacks give with two or more of them converted)
      id: 'skillShred', label: t('Sampler: RES down for the party\'s elements', 'Сэмплер: снижение сопротивления к элементам отряда'), target: 'team',
      cond: SOURCE,
      value: (c) => {
        const v = at(S[1], talentLevelOf(c.member(c.owner), boosts, 'skill'))
        const out: Record<string, number> = {}
        for (const e of BUFFABLE) if ((c.tally.element[e] ?? 0) >= 1) out[`${e}_enemyRes_`] = -v
        return out
      },
    },
    {
      id: 'skillShredGeo', label: t('Geo Sampler: Geo RES down', 'Гео-сэмплер: снижение гео-сопротивления'), target: 'team',
      cond: GEO_SOURCE,
      value: (c) => (converted(c) < 3 ? { geo_enemyRes_: -at(S[1], talentLevelOf(c.member(c.owner), boosts, 'skill')) } : {}),
    },
    {
      id: 'a1', label: t('A1: Normal and Plunging DMG +30%', 'A1: урон обычных и в падении +30%'), target: 'self', minAsc: 1,
      cond: { id: 'nsBlessing', label: t('In Nightsoul\'s Blessing', 'В Благословении Ночного духа'), kind: 'toggle', default: true },
      value: (c) => (converted(c) < 2 ? { normal_dmg_: scalar(sp, 'passive1', 1), plunging_dmg_: scalar(sp, 'passive1', 1) } : {}),
    },
    {
      id: 'a4', label: t('A4: DEF +20% after Nightsoul Burst', 'A4: защита +20% после Вспышки Ночного духа'), target: 'self', minAsc: 4,
      cond: { id: 'nsBurst', label: t('After a Nightsoul Burst (15s)', 'После Вспышки Ночного духа (15 с)'), kind: 'toggle', default: true },
      value: () => ({ def_: scalar(sp, 'passive2', 1) }),
    },
    {
      id: 'c2', label: t('C2: buffs by element while samplers are active', 'C2: баффы по элементам при активных сэмплерах'), target: 'team', minConst: 2,
      cond: SOURCE,
      value: (c) => {
        const ele = getCharacter(c.member(c.target).key).element
        if (ele === 'pyro') return { atk_: scalar(sp, 'constellation2', 0) }
        if (ele === 'hydro') return { hp_: scalar(sp, 'constellation2', 1) }
        if (ele === 'cryo') return { critDMG_: scalar(sp, 'constellation2', 2) }
        return {}
      },
    },
    {
      id: 'c2Geo', label: t('C2: Geo characters\' DMG +50% (Geo sampler)', 'C2: урон гео-персонажей +50% (гео-сэмплер)'), target: 'team', minConst: 2,
      cond: GEO_SOURCE,
      value: (c) => (getCharacter(c.member(c.target).key).element === 'geo' && converted(c) < 3 ? { dmg_: scalar(sp, 'constellation2', 3) } : {}),
    },
    {
      id: 'c4', label: t('C4: Normal/Charged/Plunging DMG +65% of DEF', 'C4: урон обычных/заряженных/в падении +65% защиты'), target: 'team', minConst: 4,
      cond: { id: 'c4Blooming', label: t('Blooming stacks left', 'Есть стаки Цветения'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'constellation4', 0) * ownerTotal(c, 'def')
        return { normal_dmgInc: v, charged_dmgInc: v, plunging_dmgInc: v }
      },
    },
    {
      id: 'c6', label: t('C6: Normal/Plunging DMG +300% of DEF', 'C6: урон обычных/в падении +300% защиты'), target: 'self', minConst: 6,
      cond: { id: 'c6Imperishable', label: t('Imperishable Night Carnival', 'Нетленный карнавал'), kind: 'toggle', default: true },
      value: (c) => {
        const v = scalar(sp, 'constellation6', 1) * ownerTotal(c, 'def')
        return { normal_dmgInc: v, plunging_dmgInc: v }
      },
    },
  ],
})
