// Attacks the game itself labels Nightsoul-aligned, by kit row id: read from the talent and constellation texts
// (gi.yatta.moe game text, 2 Dec 2026) of the Night Realm's Gift characters. A row is here only where its own sentence
// says "Nightsoul-aligned" (Chasca's C2/C4 blasts, Kinich's C6 bounce, Ifa's Tonicshots and C6 shot, Kachina's C6 and
// the plain Normal Attacks are not). The Alchemy page shows a Nightsoul badge on these rows.
export const NIGHTSOUL_ROWS: Record<string, string[]> = {
  Chasca: [
    'activation', 'tap', 'shell', 'shining_pyro', 'shining_hydro', 'shining_electro', 'shining_cryo',
    'burning', 'burning_pyro', 'burning_hydro', 'burning_electro', 'burning_cryo',
    'galesplitting', 'soulseeker', 'radiant_pyro', 'radiant_hydro', 'radiant_electro', 'radiant_cryo',
  ],
  Citlali: ['obsidian', 'frostfall', 'iceStorm', 'skull', 'c4'],
  // Swift Stormflight (her Charged Attack in Nightsoul's Blessing), the Skill and the Burst
  Iansan: ['auto4', 'skill0', 'burst0'],
  // the Burst's sedative explosion (the Held Skill's plunge has no row)
  Ifa: ['burst0'],
  Kachina: ['skill0', 'skill1'],
  Kinich: ['loop', 'cannon', 'burstSkill', 'laser'],
  Mavuika: ['skill', 'ring', 'striderN1', 'striderN2', 'striderN3', 'striderN4', 'striderN5', 'sprint', 'striderCAcyclic', 'striderCAfinal', 'striderPlunge', 'sunfell', 'c6strider'],
  Mualani: ['bite0', 'bite1', 'bite2', 'surging', 'burst'],
  Ororon: ['skill0', 'burst0', 'burst1', 'hypersense', 'c6Hypersense'],
  // her Charged Attacks and plunges (Fiery Passion too), not the plain Normal Attack combo
  Varesa: ['CA', 'plunge', 'low', 'high', 'fpCA', 'fpplunge', 'fplow', 'fphigh', 'rush', 'fpRush', 'kick', 'fpKick', 'volcano'],
  Xilonen: ['roller1', 'roller2', 'roller3', 'roller4', 'rush', 'burst', 'beat'],
}

export const isNightsoul = (key: string, rowId: string) => NIGHTSOUL_ROWS[key]?.includes(rowId) ?? false
