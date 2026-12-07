// Teams used to cross-check kits against gcsim (gcsim.app WASM). Weapons without passives and no
// artifact sets, so only kit logic and base stats are compared.
import type { MemberInput, TeamCtx } from '../engine/types'

const m = (key: string, weapon: string, sands: string, goblet: string, circlet: string, liquid: Record<string, number>, constellation = 0): MemberInput => ({
  key, level: 90, constellation, talents: { auto: 10, skill: 10, burst: 10 },
  weapon: { key: weapon, level: 90, refinement: 1 },
  artifacts: { sets: {}, sands, goblet, circlet, liquid },
})

export const GC_WEAPON: Record<string, string> = {
  BeginnersProtector: 'beginnersprotector', ApprenticesNotes: 'apprenticesnotes', WasterGreatsword: 'wastergreatsword', HuntersBow: 'huntersbow', DullBlade: 'dullblade',
}

/** Lunar-Charged: Flins, Ineffa, Columbina, Aino */
export function teamLC(): TeamCtx {
  return {
    members: [
      m('Flins', 'BeginnersProtector', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Ineffa', 'BeginnersProtector', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Columbina', 'ApprenticesNotes', 'hp_', 'hp_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Aino', 'WasterGreatsword', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Lunar-Bloom: Lauma, Columbina, Jahoda, idle Noelle (gcsim b107b5d has no Nefer) */
export function teamLB(): TeamCtx {
  return {
    members: [
      m('Lauma', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Columbina', 'ApprenticesNotes', 'hp_', 'hp_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Jahoda', 'HuntersBow', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      { ...m('Noelle', 'Akuoumaru', 'def_', 'def_', 'critRate_', {}), talents: { auto: 1, skill: 1, burst: 1 } },
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Natlan Pyro: Mavuika, Citlali, Xilonen, Bennett */
export function teamMavuika(): TeamCtx {
  return {
    members: [
      m('Mavuika', 'WasterGreatsword', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Citlali', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Xilonen', 'DullBlade', 'def_', 'def_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Hydro: Neuvillette, Furina, Kazuha, Yelan */
export function teamHydro(): TeamCtx {
  return {
    members: [
      m('Neuvillette', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Furina', 'DullBlade', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('KaedeharaKazuha', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Yelan', 'HuntersBow', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** National: Raiden, Xingqiu, Xiangling, Bennett */
export function teamNational(): TeamCtx {
  return {
    members: [
      m('RaidenShogun', 'BeginnersProtector', 'enerRech_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'eleMas', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Arlecchino, Nahida, Xingqiu, Bennett */
export function teamArle(): TeamCtx {
  return {
    members: [
      m('Arlecchino', 'BeginnersProtector', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: { 'Arlecchino.bondPercent': 100 }, enemy: { level: 100, res: 0.1 },
  }
}

/** Skirk, Escoffier, Furina, Citlali (Hydro/Cryo only, for Skirk A0 and Escoffier A4) */
export function teamSkirk(): TeamCtx {
  return {
    members: [
      m('Skirk', 'DullBlade', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Escoffier', 'BeginnersProtector', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Furina', 'DullBlade', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Citlali', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Chasca, Bennett, Furina, Citlali (Pyro/Hydro/Cryo shells) */
export function teamChasca(): TeamCtx {
  return {
    members: [
      m('Chasca', 'HuntersBow', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Furina', 'DullBlade', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Citlali', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Natlan 2: Mualani, Kinich, Varesa, Navia */
export function teamNatlan2(): TeamCtx {
  return {
    members: [
      m('Mualani', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Kinich', 'WasterGreatsword', 'atk_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Varesa', 'ApprenticesNotes', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Navia', 'WasterGreatsword', 'atk_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Fontaine: Lyney, Clorinde, Chiori, Wriothesley */
export function teamFontaine(): TeamCtx {
  return {
    members: [
      m('Lyney', 'HuntersBow', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Clorinde', 'DullBlade', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Chiori', 'DullBlade', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('Wriothesley', 'ApprenticesNotes', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 10: Alhaitham, Hu Tao, Ayaka, Ganyu */
export function teamB10(): TeamCtx {
  return {
    members: [
      m('Alhaitham', 'DullBlade', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('HuTao', 'BeginnersProtector', 'hp_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('KamisatoAyaka', 'DullBlade', 'atk_', 'cryo_dmg_', 'critDMG_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Ganyu', 'HuntersBow', 'atk_', 'cryo_dmg_', 'critDMG_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 11: Wanderer, Yoimiya, Eula, Tighnari */
export function teamB11(): TeamCtx {
  return {
    members: [
      m('Wanderer', 'ApprenticesNotes', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Yoimiya', 'HuntersBow', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Eula', 'WasterGreatsword', 'atk_', 'physical_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Tighnari', 'HuntersBow', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 12: Cyno, Ayato, Keqing, Tartaglia */
export function teamB12(): TeamCtx {
  return {
    members: [
      m('Cyno', 'BeginnersProtector', 'eleMas', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('KamisatoAyato', 'DullBlade', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Keqing', 'DullBlade', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Tartaglia', 'HuntersBow', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 13: Xiao, Zhongli, Yae Miko, Fischl */
export function teamB13(): TeamCtx {
  return {
    members: [
      m('Xiao', 'BeginnersProtector', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Zhongli', 'BeginnersProtector', 'hp_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('YaeMiko', 'ApprenticesNotes', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 14: Shenhe, Kokomi, Itto, Albedo */
export function teamB14(): TeamCtx {
  return {
    members: [
      m('Shenhe', 'BeginnersProtector', 'atk_', 'atk_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('SangonomiyaKokomi', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'heal_', { hp_: 8, enerRech_: 8, atk_: 4 }),
      m('AratakiItto', 'WasterGreatsword', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('Albedo', 'DullBlade', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 15: Sucrose, Faruzan, Venti with Xiangling (absorbed Pyro, swirl EM) */
export function teamB15(): TeamCtx {
  return {
    members: [
      m('Xiangling', 'BeginnersProtector', 'eleMas', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Sucrose', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Faruzan', 'HuntersBow', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Venti', 'HuntersBow', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}
/** Nilou bloom: Nilou, Nahida, Kokomi, Collei */
export function teamNilou(): TeamCtx {
  return {
    members: [
      m('Nilou', 'DullBlade', 'hp_', 'hp_', 'hp_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('SangonomiyaKokomi', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'heal_', { hp_: 8, enerRech_: 8, atk_: 4 }),
      m('Collei', 'HuntersBow', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 16a: Chevreuse overload: Chevreuse, Xiangling, Fischl, Bennett */
export function teamChev(): TeamCtx {
  return {
    members: [
      m('Chevreuse', 'BeginnersProtector', 'hp_', 'hp_', 'hp_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'eleMas', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}
/** Batch 16b: Xianyun, Gorou, Yun Jin, Albedo */
export function teamGeoPlunge(): TeamCtx {
  return {
    members: [
      m('Albedo', 'DullBlade', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('Xianyun', 'ApprenticesNotes', 'atk_', 'atk_', 'atk_', { atk_: 8, enerRech_: 8, critRate_: 4 }),
      m('Gorou', 'HuntersBow', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('YunJin', 'BeginnersProtector', 'def_', 'def_', 'def_', { def_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 17: Diluc, Rosaria, Mona, Kujou Sara */
export function teamB17(): TeamCtx {
  return {
    members: [
      m('Diluc', 'WasterGreatsword', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Rosaria', 'BeginnersProtector', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Mona', 'ApprenticesNotes', 'enerRech_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('KujouSara', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 18: Klee, Emilie, Sethos, Dehya */
export function teamB18(): TeamCtx {
  return {
    members: [
      m('Klee', 'ApprenticesNotes', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Emilie', 'BeginnersProtector', 'atk_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sethos', 'HuntersBow', 'eleMas', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Dehya', 'WasterGreatsword', 'hp_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Batch 19: Iansan, Ororon, Mizuki, Candace */
export function teamB19(): TeamCtx {
  return {
    members: [
      m('Iansan', 'BeginnersProtector', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Ororon', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('YumemizukiMizuki', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Candace', 'BeginnersProtector', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Varka with 2 Pyro + 2 Anemo (Sturm x2.2): Varka, Bennett, Xiangling, Sucrose */
export function teamVarka(): TeamCtx {
  return {
    members: [
      m('Varka', 'WasterGreatsword', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'eleMas', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Sucrose', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Durin: Durin, Bennett, Xingqiu, Kazuha */
export function teamDurin(): TeamCtx {
  return {
    members: [
      m('Durin', 'DullBlade', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('KaedeharaKazuha', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Sandrone Stellar-Conduct: Sandrone, Fischl, Sucrose, Bennett */
export function teamSandrone(): TeamCtx {
  return {
    members: [
      m('Sandrone', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sucrose', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Hexerei: Durin, Nicole, Fischl, Sucrose */
export function teamHexerei(): TeamCtx {
  return {
    members: [
      m('Durin', 'DullBlade', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Nicole', 'ApprenticesNotes', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sucrose', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Odette Stellar-Conduct: Odette, Fischl, Sandrone, Bennett */
export function teamOdette(): TeamCtx {
  return {
    members: [
      m('Odette', 'DullBlade', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sandrone', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Vesna Stellar Swirl: Vesna, Odette, Sandrone, Bennett */
export function teamVesna(): TeamCtx {
  return {
    members: [
      m('Vesna', 'DullBlade', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Odette', 'DullBlade', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sandrone', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Prune: Prune, Venti, Fischl, Bennett (Hexerei x3) */
export function teamPrune(): TeamCtx {
  return {
    members: [
      m('Prune', 'ApprenticesNotes', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Venti', 'HuntersBow', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Cyno Revelation (Polestar Field): Cyno, Sandrone, Fischl, Bennett */
export function teamCynoSc(): TeamCtx {
  return {
    members: [
      m('Cyno', 'BeginnersProtector', 'eleMas', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sandrone', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

export function teamWrioSc(): TeamCtx {
  return {
    members: [
      m('Wriothesley', 'ApprenticesNotes', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Beidou', 'WasterGreatsword', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }, 6),
      m('Qiqi', 'DullBlade', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }, 2),
      m('Diona', 'HuntersBow', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

// Same team without the Polestar Field / Radiance (gcsim's build does not model them for these units)
export function teamWrioNoSc(): TeamCtx {
  const t = teamWrioSc()
  t.conds = { 'team.polestarStacks': 0, ...Object.fromEntries(t.members.map((x) => [`${x.key}.lockStellarRadianceSc`, false])) }
  return t
}

/** Razor (Hexerei) with Fischl and Sucrose (3 Hexerei) and Bennett */
export function teamRazor(): TeamCtx {
  return {
    members: [
      m('Razor', 'WasterGreatsword', 'atk_', 'physical_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Sucrose', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Ifa with Fischl (Electro to absorb), Xingqiu, Bennett */
export function teamIfa(): TeamCtx {
  return {
    members: [
      m('Ifa', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Nod-Krai batch: Lohen, Alyosha, Valeriy, Mitya */
export function teamNodKrai2(): TeamCtx {
  return {
    members: [
      m('Lohen', 'BeginnersProtector', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Alyosha', 'BeginnersProtector', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Valeriy', 'DullBlade', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Mitya', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}
/** Vodyanitsa with Furina, Kazuha, Xingqiu */
export function teamVody(): TeamCtx {
  return {
    members: [
      m('Vodyanitsa', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Furina', 'DullBlade', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('KaedeharaKazuha', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Noelle solo (Burst DEF -> ATK, Geo infusion) */
export function teamNoelle(): TeamCtx {
  return {
    members: [m('Noelle', 'WasterGreatsword', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 })],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Yanfei, Gaming, Lynette, Xingqiu */
export function teamG1(): TeamCtx {
  return {
    members: [
      m('Yanfei', 'ApprenticesNotes', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Gaming', 'WasterGreatsword', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Lynette', 'DullBlade', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Heizou, Dehya, Freminet, Xingqiu */
export function teamG2(): TeamCtx {
  return {
    members: [
      m('ShikanoinHeizou', 'ApprenticesNotes', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Dehya', 'WasterGreatsword', 'hp_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Freminet', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Kaveh, Chongyun, Lisa, Ningguang */
export function teamG3(): TeamCtx {
  return {
    members: [
      m('Kaveh', 'WasterGreatsword', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Chongyun', 'WasterGreatsword', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Lisa', 'ApprenticesNotes', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Ningguang', 'ApprenticesNotes', 'atk_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Xinyan, Mika, Kuki Shinobu, Baizhu */
export function teamG4(): TeamCtx {
  return {
    members: [
      m('Xinyan', 'WasterGreatsword', 'atk_', 'physical_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Mika', 'BeginnersProtector', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('KukiShinobu', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Baizhu', 'ApprenticesNotes', 'hp_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Sayu, Amber, Jean, Kaeya */
export function teamG5(): TeamCtx {
  return {
    members: [
      m('Sayu', 'WasterGreatsword', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Amber', 'HuntersBow', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Jean', 'DullBlade', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Kaeya', 'DullBlade', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Aloy, Collei, Kachina, Thoma */
export function teamG6(): TeamCtx {
  return {
    members: [
      m('Aloy', 'HuntersBow', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Collei', 'HuntersBow', 'atk_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Kachina', 'BeginnersProtector', 'def_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, def_: 4 }),
      m('Thoma', 'BeginnersProtector', 'hp_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Generic-kit batch: Charlotte, Kirara, Lan Yan, Layla */
export function teamG7(): TeamCtx {
  return {
    members: [
      m('Charlotte', 'ApprenticesNotes', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Kirara', 'DullBlade', 'hp_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('LanYan', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 6, critDMG_: 6 }),
      m('Layla', 'DullBlade', 'hp_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}
/** Generic-kit batch: Sigewinne, Yaoyao, Barbara, Dori */
export function teamG8(): TeamCtx {
  return {
    members: [
      m('Sigewinne', 'HuntersBow', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Yaoyao', 'BeginnersProtector', 'hp_', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Barbara', 'ApprenticesNotes', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Dori', 'WasterGreatsword', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Traveler (Dendro) with Xingqiu */
export function teamTravDendro(): TeamCtx {
  return {
    members: [
      m('TravelerDendro', 'DullBlade', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Hu Tao vape double Hydro: Hu Tao, Xingqiu, Yelan, Zhongli */
export function teamHuTao(): TeamCtx {
  return {
    members: [
      m('HuTao', 'BeginnersProtector', 'hp_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Yelan', 'HuntersBow', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Zhongli', 'BeginnersProtector', 'hp_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Arlecchino overload: Arlecchino, Chevreuse, Bennett, Fischl */
export function teamArleOverload(): TeamCtx {
  return {
    members: [
      m('Arlecchino', 'BeginnersProtector', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Chevreuse', 'BeginnersProtector', 'hp_', 'hp_', 'critRate_', { hp_: 8, critRate_: 8, critDMG_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Alhaitham hyperbloom: Alhaitham, Nahida, Xingqiu C6, Kuki Shinobu C6 (the KQM gcsim DB team; Max's own) */
export function teamAlhaithamHyperbloom(): TeamCtx {
  return {
    members: [
      m('Alhaitham', 'DullBlade', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 8, critDMG_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }, 6),
      m('KukiShinobu', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, hp_: 8, enerRech_: 4 }, 6),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Alhaitham quicken: Alhaitham, Nahida, Fischl, Kuki Shinobu */
export function teamAlhaithamQuicken(): TeamCtx {
  return {
    members: [
      m('Alhaitham', 'DullBlade', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 8, critDMG_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('KukiShinobu', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, hp_: 8, enerRech_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Ayaka freeze: Kamisato Ayaka, Shenhe, Kaedehara Kazuha, Sangonomiya Kokomi */
export function teamAyakaFreeze(): TeamCtx {
  return {
    members: [
      m('KamisatoAyaka', 'DullBlade', 'atk_', 'cryo_dmg_', 'critDMG_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Shenhe', 'BeginnersProtector', 'atk_', 'atk_', 'atk_', { atk_: 8, enerRech_: 8, critRate_: 4 }),
      m('KaedeharaKazuha', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, enerRech_: 8, critRate_: 4 }),
      m('SangonomiyaKokomi', 'ApprenticesNotes', 'hp_', 'hydro_dmg_', 'heal_', { hp_: 8, enerRech_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Hyperbloom: Nahida, Xingqiu, Yelan, Kuki Shinobu */
export function teamHyperbloom(): TeamCtx {
  return {
    members: [
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'dendro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Yelan', 'HuntersBow', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('KukiShinobu', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, hp_: 8, enerRech_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Clorinde aggravate: Clorinde, Fischl, Nahida, Kuki Shinobu */
export function teamClorinde(): TeamCtx {
  return {
    members: [
      m('Clorinde', 'DullBlade', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Fischl', 'HuntersBow', 'atk_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Nahida', 'ApprenticesNotes', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, critRate_: 8, critDMG_: 4 }),
      m('KukiShinobu', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, hp_: 8, enerRech_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Navia: Navia, Xiangling, Bennett, Xingqiu */
export function teamNavia(): TeamCtx {
  return {
    members: [
      m('Navia', 'WasterGreatsword', 'atk_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'enerRech_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Xingqiu', 'DullBlade', 'atk_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Lyney mono-Pyro-ish: Lyney, Bennett, Kazuha, Xiangling */
export function teamLyney(): TeamCtx {
  return {
    members: [
      m('Lyney', 'HuntersBow', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('KaedeharaKazuha', 'DullBlade', 'eleMas', 'eleMas', 'eleMas', { eleMas: 8, enerRech_: 8, critRate_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'enerRech_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Wanderer: Wanderer, Faruzan, Bennett, Furina */
export function teamWanderer(): TeamCtx {
  return {
    members: [
      m('Wanderer', 'ApprenticesNotes', 'atk_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Faruzan', 'HuntersBow', 'enerRech_', 'anemo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, enerRech_: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Furina', 'DullBlade', 'hp_', 'hp_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Ganyu melt: Ganyu, Bennett, Xiangling, Zhongli */
export function teamGanyuMelt(): TeamCtx {
  return {
    members: [
      m('Ganyu', 'HuntersBow', 'atk_', 'cryo_dmg_', 'critDMG_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Bennett', 'DullBlade', 'enerRech_', 'hp_', 'heal_', { hp_: 8, enerRech_: 8, critRate_: 4 }),
      m('Xiangling', 'BeginnersProtector', 'enerRech_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, eleMas: 4 }),
      m('Zhongli', 'BeginnersProtector', 'hp_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Eula physical: Eula, Raiden Shogun, Rosaria, Zhongli */
export function teamEula(): TeamCtx {
  return {
    members: [
      m('Eula', 'WasterGreatsword', 'atk_', 'physical_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('RaidenShogun', 'BeginnersProtector', 'enerRech_', 'electro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Rosaria', 'BeginnersProtector', 'atk_', 'physical_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('Zhongli', 'BeginnersProtector', 'hp_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Yoimiya: Yoimiya, Yun Jin, Zhongli, Yelan */
export function teamYoimiya(): TeamCtx {
  return {
    members: [
      m('Yoimiya', 'HuntersBow', 'atk_', 'pyro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      m('YunJin', 'BeginnersProtector', 'def_', 'def_', 'def_', { def_: 8, enerRech_: 8, critRate_: 4 }),
      m('Zhongli', 'BeginnersProtector', 'hp_', 'geo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
      m('Yelan', 'HuntersBow', 'hp_', 'hydro_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, hp_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** Vesna's best team per Prydwen's Vesna guide (Teams: "Vesna Premium", 7.1, team DPS 100% of its group; KQM's Vesna
 * infographic lists the same members with Vodyanitsa as the other option) with that guide's gear: Vesna Emberwell and
 * Scarlet Proof, C6 Faruzan Favonius Warbow and Viridescent Venerer (165% ER), Odette Silver Light and Heart of the
 * Furnace, Cryo Traveler Exaiphanes Blade and Tenacity of the Millelith. Main stats where the guide gives none: KQM's
 * infographic for Vesna (ATK% Sands and Goblet, CRIT Circlet), the usual ones for the others. */
export function teamVesnaPremium(): TeamCtx {
  const g = (key: string, weapon: string, r: number, set: string, sands: string, goblet: string, circlet: string, liquid: Record<string, number>, constellation = 0): MemberInput => ({
    key, level: 90, constellation, talents: { auto: 9, skill: 9, burst: 9 },
    weapon: { key: weapon, level: 90, refinement: r },
    artifacts: { sets: { [set]: 4 }, sands, goblet, circlet, liquid },
  })
  return {
    members: [
      g('Vesna', 'Emberwell', 5, 'ScarletProof', 'atk_', 'atk_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      g('Faruzan', 'FavoniusWarbow', 5, 'ViridescentVenerer', 'enerRech_', 'atk_', 'critRate_', { enerRech_: 6, critRate_: 6, critDMG_: 8 }, 6),
      g('Odette', 'SilverLight', 5, 'HeartOfTheFurnace', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
      g('TravelerCryo', 'ExaiphanesBlade', 1, 'TenacityOfTheMillelith', 'atk_', 'cryo_dmg_', 'critRate_', { critRate_: 8, critDMG_: 8, atk_: 4 }),
    ],
    active: 0, conds: {}, enemy: { level: 100, res: 0.1 },
  }
}

/** The Vesna preset's rotation (Prydwen's "Premium Rotation", 19s): Faruzan EQ > Traveler E (CAQ from the 2nd
 * rotation; N1 before the Charged Attack, as gcsim needs for swords) > Odette EE > Vesna E N1C E N1C E Q E N1C E N1C E */
export const VESNA_SCRIPT = 'faruzan skill, burst; luminecryo skill, attack, charge, burst; odette skill, skill; vesna skill, attack, charge, skill, attack, charge, skill, burst, skill, attack, charge, skill, attack, charge, skill'
