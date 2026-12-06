// Port of GO libs/gi/sheets/src/Characters/Flins/index.tsx. Normal attacks from the generic kit;
// Skill (Manifest Flame NA/CA, Spearstorm) and Burst (Lunar-Charged hits) written out from GO's dm indices.
import data from '../../data/characters/Flins.json'
import type { HitDef, Kit } from '../engine/types'
import { extendGeneric, num, ownerTotal, scalar, t, type SkillParam } from './util'

const sp = data.skillParam as unknown as SkillParam
const S = sp.skill
const B = sp.burst
const LC = 'lunarcharged'
// GO dm.skill: 0..4 Manifest Flame N1..N5 (N4 ×2), 5 CA, 6 Spearstorm; dm.burst: 0 skill, 1 middle LC, 2 final LC, 5 thunder LC, 6 thunder additional LC
const na = (i: number, n: number): HitDef => ({
  id: `flameN${n}`, label: t(`Manifest Flame N${n}${n === 4 ? ' (each)' : ''}`, `Явление пламени: обычная ${n}${n === 4 ? ' (каждый)' : ''}`),
  talent: 'skill', element: 'electro', move: 'normal', kind: { type: 'talent', scaling: { atk: S[i] } },
})

export const Flins: Kit = extendGeneric(data, {
  dropTalents: ['skill', 'burst'],
  hits: [
    na(0, 1), na(1, 2), na(2, 3), na(3, 4), na(4, 5),
    { id: 'flameCA', label: t('Manifest Flame Charged', 'Явление пламени: заряженная'), talent: 'skill', element: 'electro', move: 'charged', kind: { type: 'talent', scaling: { atk: S[5] } },
      // (a row of the Skill's table, so of the Skill's level; gcsim takes the Normal Attack level for it)
      simTalent: 'auto' },
    { id: 'spearstorm', label: t('Northland Spearstorm', 'Шторм северных копий'), talent: 'skill', element: 'electro', move: 'skill', kind: { type: 'talent', scaling: { atk: S[6] } } },
    { id: 'burst', label: t('Burst DMG', 'Урон взрыва'), talent: 'burst', element: 'electro', move: 'burst', kind: { type: 'talent', scaling: { atk: B[0] } } },
    { id: 'burstMiddle', label: t('Burst middle phase (Lunar-Charged, each)', 'Взрыв: средняя фаза (лунный заряд, каждый)'), talent: 'burst', element: 'electro', move: 'burst', kind: { type: 'lunarDirect', lunar: LC, scaling: { atk: B[1] } } },
    { id: 'burstFinal', label: t('Burst final phase (Lunar-Charged)', 'Взрыв: финальная фаза (лунный заряд)'), talent: 'burst', element: 'electro', move: 'burst', kind: { type: 'lunarDirect', lunar: LC, scaling: { atk: B[2] } } },
    { id: 'thunder', label: t('Thunderous Symphony (Lunar-Charged)', 'Громогласная симфония (лунный заряд)'), talent: 'burst', element: 'electro', move: 'burst', kind: { type: 'lunarDirect', lunar: LC, scaling: { atk: B[5] } } },
    { id: 'thunderAddl', label: t('Thunderous Symphony additional (Lunar-Charged)', 'Громогласная симфония: доп. урон (лунный заряд)'), talent: 'burst', element: 'electro', move: 'burst', kind: { type: 'lunarDirect', lunar: LC, scaling: { atk: B[6] } } },
    { id: 'c2', label: t('C2: extra Lunar-Charged hit', 'C2: доп. удар лунного заряда'), talent: 'skill', element: 'electro', move: 'skill',
      kind: { type: 'lunarDirect', lunar: LC, scaling: { atk: [scalar(sp, 'constellation2', 0)] } }, enabled: (c) => c.member(c.owner).constellation >= 2 },
  ],
  buffs: [
    {
      id: 'a0Base', label: t('Moonsign: Lunar-Charged Base DMG from ATK', 'Лунное знамение: базовый бонус лунного заряда от атаки'), target: 'team',
      value: (c) => ({ [`${LC}_baseDmg_`]: Math.min(scalar(sp, 'passive3', 0) * ownerTotal(c, 'atk') / 100, scalar(sp, 'passive3', 1)) }),
    },
    { id: 'a1', label: t('A1: Lunar-Charged DMG (Ascendant Gleam)', 'A1: урон лунного заряда (Высшее сияние)'), target: 'self', minAsc: 1,
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LC}_dmg_`]: scalar(sp, 'passive1', 0) } : {}) },
    {
      id: 'a4', label: t('A4: EM from ATK', 'A4: МС от атаки'), target: 'self', minAsc: 4,
      value: (c) => {
        const C4 = c.member(c.owner).constellation >= 4
        const pct = C4 ? scalar(sp, 'constellation4', 1) : scalar(sp, 'passive2', 0)
        const cap = C4 ? scalar(sp, 'constellation4', 2) : scalar(sp, 'passive2', 1)
        return { eleMas: Math.min(pct * ownerTotal(c, 'atk'), cap) }
      },
    },
    { id: 'c2', label: t('C2: Electro RES −25%', 'C2: −25% электро-сопротивления'), target: 'team', minConst: 2,
      cond: { id: 'c2AfterElectro', label: t('After an Electro hit (7s)', 'После электро-удара (7 с)'), kind: 'toggle', default: true },
      value: (c) => (c.tally.moonsign >= 2 ? { electro_enemyRes_: -scalar(sp, 'constellation2', 2) } : {}) },
    { id: 'c4', label: t('C4: ATK +20%', 'C4: атака +20%'), target: 'self', minConst: 4, value: () => ({ atk_: scalar(sp, 'constellation4', 0) }) },
    { id: 'c6self', label: t('C6: Lunar-Charged Elevation', 'C6: Возвышение лунного заряда'), target: 'self', minConst: 6, value: () => ({ [`${LC}_specialDmg_`]: scalar(sp, 'constellation6', 0) }) },
    { id: 'c6team', label: t('C6: party Lunar-Charged Elevation', 'C6: Возвышение лунного заряда отряду'), target: 'team', minConst: 6,
      value: (c) => (c.tally.moonsign >= 2 ? { [`${LC}_specialDmg_`]: scalar(sp, 'constellation6', 1) } : {}) },
  ],
})
void num
