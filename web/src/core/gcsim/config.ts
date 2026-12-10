// A team as a gcsim config (gcsim runs in the browser for custom rotations): characters, weapons, sets and the
// artifact stats this site computes (KQMS standard), plus the action script.
import framesData from '../../data/frames.json'
import { artifactStatsOf } from '../engine/kqms'
import type { MemberInput, TeamCtx } from '../engine/types'
import { getCharacter, getWeapon } from '../engine/registry'
import { dreamStay } from './estimate'

const FRAMES = (framesData as unknown as { chars: Record<string, { gcsim: string; weapon: string; approximate?: { reference: string } }> }).chars

/** gcsim's key for a character, or undefined when gcsim has no implementation (frames.json marks those approximate) */
/** gcsim's "level/max level": 80/90 once ascended at 80, 80/80 before (MemberInput.ascended); 90 stays /90, and the
 * levels past it (95, 100) are /100 as the game shows them (gcsim refuses a level above its max: "95/90" failed the run) */
export function gcsimLevel(x: { level: number; ascended?: boolean }): string {
  if (x.level > 90) return `${x.level}/100`
  if (x.level === 90) return '90/90'
  const cap = [20, 40, 50, 60, 70, 80, 90].find((c) => x.level <= c)!
  const max = x.level === cap && (x.ascended ?? true) ? [20, 40, 50, 60, 70, 80, 90][[20, 40, 50, 60, 70, 80, 90].indexOf(cap) + 1] : cap
  return `${x.level}/${max}`
}

export function gcsimChar(key: string): string | undefined {
  const f = FRAMES[key]
  return f && !f.approximate ? f.gcsim : undefined
}
/** our character key for a gcsim one (characters gcsim lacks borrow another's frames, so they never answer for its key) */
export const charFromGcsim = (g: string) => Object.keys(FRAMES).find((k) => FRAMES[k].gcsim === g && !FRAMES[k].approximate)
/** gcsim keys of weapons and sets are GO's in lower case. Checked one by one against gcsim b107b5d (Starsealed Edict came with cc50429): these it lacks
 * (the weapon is then replaced by the 1-star one of its type and the set left out; the page says so) */
export const GCSIM_LACKS = new Set(['TinyMiracle', 'Adventurer', 'LuckyDog', 'TravelingDoctor',
  'PrayersForIllumination', 'PrayersForDestiny', 'PrayersForWisdom', 'PrayersToSpringtime'])
const STAND_IN: Record<string, string> = { catalyst: 'apprenticesnotes', sword: 'dullblade', claymore: 'wastergreatsword', polearm: 'beginnersprotector', bow: 'huntersbow' }
export const gcsimWeapon = (key: string) => (GCSIM_LACKS.has(key) ? STAND_IN[getWeapon(key).weaponType] : key.toLowerCase())
export const gcsimSet = (key: string) => (GCSIM_LACKS.has(key) ? undefined : key.toLowerCase())

const STAT: Record<string, string> = {
  hp: 'hp', hp_: 'hp%', atk: 'atk', atk_: 'atk%', def: 'def', def_: 'def%', eleMas: 'em', enerRech_: 'er', critRate_: 'cr', critDMG_: 'cd', heal_: 'heal',
  pyro_dmg_: 'pyro%', hydro_dmg_: 'hydro%', electro_dmg_: 'electro%', cryo_dmg_: 'cryo%', anemo_dmg_: 'anemo%', geo_dmg_: 'geo%', dendro_dmg_: 'dendro%', physical_dmg_: 'phys%',
}

function memberLines(m: MemberInput): string[] {
  const k = gcsimChar(m.key)!
  const lines = [
    `${k} char lvl=${gcsimLevel(m)} cons=${m.constellation} talent=${m.talents.auto},${m.talents.skill},${m.talents.burst};`,
    `${k} add weapon="${gcsimWeapon(m.weapon.key)}" refine=${m.weapon.refinement} lvl=${gcsimLevel(m.weapon)};`,
  ]
  for (const [s, n] of Object.entries(m.artifacts.sets)) if (n >= 2 && gcsimSet(s)) lines.push(`${k} add set="${gcsimSet(s)}" count=${n};`)
  const st = artifactStatsOf(m.artifacts)
  lines.push(`${k} add stats ${Object.entries(st).filter(([a, v]) => STAT[a] && v).map(([a, v]) => `${STAT[a]}=${+(+v).toFixed(4)}`).join(' ')};`)
  return lines
}

/** members gcsim cannot run (no implementation). A team with any of them is not run in gcsim: another character in
 * their place would deal its own kit's damage and give its own buffs, so the result would not be this team's */
export const unsupported = (team: TeamCtx) => team.members.filter((m) => !gcsimChar(m.key)).map((m) => m.key)

/** A default script: supports' Skill and Burst, then the first member's Skill, Burst and three Normal combos. */
export function defaultScript(team: TeamCtx): string {
  const names = team.members.map((m) => gcsimChar(m.key) ?? m.key.toLowerCase())
  const lines = names.slice(1).map((n) => `${n} skill, burst;`)
  lines.push(`${names[0]} skill, burst, attack:3, attack:3, attack:3;`)
  return lines.join('\n')
}

/** marker gcsim logs (a user event) at the start of every pass of a looped script */
export const PASS_MARK = 'nk-pass'

export function gcsimConfig(team: TeamCtx, script: string, opts: { duration?: number; enemyLevel?: number; res?: number; loop?: boolean } = {}): string {
  const first = script.trim().split(/\s+/)[0]
  return [
    // looped runs read one pass in steady state with every Burst on time (Energy Recharge assumed met, as KQM
    // standards and gcsim's own optimizer assume); a single pass keeps gcsim's energy waits
    `options iteration=1 duration=${opts.duration ?? 30} swap_delay=12${opts.loop ? ' ignore_burst_energy=true' : ''};`,
    // (with HP gcsim fights until the target dies: effects on the enemy's HP follow it)
    // (per-element RES: gcsim adds an element's value to the base one; several enemies stand side by side, 1.2 m apart)
    // (gcsim's default puts the enemy where the player stands. Sucrose's Burst looks for an element to absorb in a box
    // 2.75-5.25 m in front of her (gcsim burst.go), so there it never absorbs and her C6 never comes: with her in the
    // party the enemy stands in front, as it does in the game, and as Mavuika's team already had it)
    ...((n, ahead) => Array.from({ length: n }, (_, i) => `target lvl=${opts.enemyLevel ?? team.enemy.level} resist=${opts.res ?? team.enemy.res}${Object.entries(team.enemy.resBy ?? {}).filter(([e]) => !team.enemy.immune?.includes(e as never)).map(([e, v]) => ` ${e}=${+((v as number) - (opts.res ?? team.enemy.res)).toFixed(4)}`).join('')}${(team.enemy.immune ?? []).map((e) => ` ${e}=1000`).join('')}${n > 1 ? ` pos=${((i - (n - 1) / 2) * 1.2).toFixed(2)},${ahead ? 2.4 : 0}` : ahead || team.members.some((m) => m.key === 'Mavuika') ? ' radius=2 pos=2.1,0' : ''};`))(Math.max(1, Math.min(5, team.enemy.count ?? 1)), team.members.some((m) => m.key === 'Sucrose')),
    'energy every interval=480,720 amount=1;',
    ...team.members.flatMap((m) => memberLines(m)),
    `active ${first};`,
    // looped: the script repeats for the whole duration, each pass marked, so one pass can be read in steady state
    opts.loop ? `while 1 {\nprint("${PASS_MARK}");\n${script.trim()}\n}` : script.trim(),
  ].join('\n')
}

/** The presets' shorthand ("attack:3 x3", "(attack, charge) x6") written out as gcsim script, one character per line. */
export function expandScript(short: string): string {
  return short.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
    const sp = p.indexOf(' ')
    // ("wait 200": the frames to stand by, where a rotation waits for a cooldown before its buffs go up)
    if (/^wait \d+$/.test(p)) return `wait(${p.slice(5)});`
    const items: string[] = []
    let depth = 0, cur = ''
    for (const ch of p.slice(sp + 1)) {
      if (ch === '(') depth++
      if (ch === ')') depth--
      if (ch === ',' && !depth) { items.push(cur.trim()); cur = '' } else cur += ch
    }
    if (cur.trim()) items.push(cur.trim())
    const out: string[] = []
    for (const it of items) {
      const m = it.match(/^(.*?)\s+x(\d+)$/)
      const body = m ? m[1] : it
      const acts = body.startsWith('(') ? body.slice(1, -1).split(',').map((s) => s.trim()) : [body]
      for (let i = 0; i < (m ? +m[2] : 1); i++) out.push(...acts)
    }
    return `${p.slice(0, sp)} ${out.join(', ')};`
  }).join('\n')
}

export interface GcsimAction { member: number; a: string }

/** Actions as a gcsim script: consecutive actions of one character on one line. */
export function actionsToScript(acts: GcsimAction[], team: TeamCtx): string {
  const lines: string[] = []
  let cur: GcsimAction[] = []
  const flush = () => { if (cur.length) lines.push(`${gcsimChar(team.members[cur[0].member].key) ?? team.members[cur[0].member].key.toLowerCase()} ${cur.map((x) => x.a).join(', ')};`); cur = [] }
  for (const x of acts) {
    // (a stay on the field, `wait[f=N]`: gcsim's wait(N), the active character standing by: Mizuki in Dreamdrifter)
    // (with no length: while Mizuki's Dreamdrifter lasts, its time left read again after each wait, hitlag stretching it)
    const w = /^wait(?:\[f=(\d+)\])?$/.exec(x.a)
    if (w) {
      flush()
      const st = `.${gcsimChar(team.members[x.member].key) ?? team.members[x.member].key.toLowerCase()}.status.dreamdrifter-state`
      lines.push(w[1] ? `wait(${w[1]});` : `while ${st} > 0 { wait(${st}); }`)
      continue
    }
    if (cur.length && cur[0].member !== x.member) flush()
    cur.push(x)
  }
  flush()
  return lines.join('\n')
}

/** Characters whose own moves the plain default misses (Mitya's damage is his special Charged Attack after a held
 * Skill: Prydwen's combo hE CA Q CA; Valeriy's Normal Attack right after his Skill is his Mortar, which gives the
 * party Offensive Directive), and those whose Burst has another form (core/gcsim/forms.ts), in KQM's quick guides'
 * combos (keqingmains.com/q/<name>-quickguide, Combos): Flins's short Bursts after Northland Spearstorm (C0
 * E N1 E sQ 2[N4D] N2 E sQ N4D N5; C1+ E N2 E sQ N4D N3 E sQ N4D N2 E sQ N4), Varesa's Rush, Charged Attack and
 * Plunge with Volcano Kablam after the Fiery Passion Plunge (C0 2x ECP ECP sQ; C2+ ECP sQ x4), Skirk's
 * Havoc: Extinction in Seven-Phase Flash (tE N5Q N5D N5C N5; hE Q off the field), Tartaglia's Ranged Burst before
 * Melee Stance (Q E then mN3C), Durin's White form 2[E]Q (Dark E N1 Q on the field). Alhaitham's Burst first, with no
 * Mirrors: it then makes 3 of them 2s later (3 minus the Mirrors it consumed, game text; gcsim burst.go), so E Q at
 * the start throws the Mirrors away; Normals in N3 strings with a dash, the Skill in the middle (the KQM-validated
 * gcsim DB rotation for Alhaitham/Nahida/Xingqiu/Kuki: Q 2[N3D] N1E N3D N3C 3[N3D] N3; with Max's build 74k DPS
 * against 57k for E Q 3[N3], 75.5k in his in-game run). As the first member / as a support. */
const ECP = ['skill', 'charge', 'high_plunge']
const MAIN_COMBO: Record<string, string[] | ((cons: number) => string[])> = {
  YumemizukiMizuki: ['skill', 'burst'],
  Mitya: ['skill[hold=1]', 'charge', 'burst', 'charge'],
  Alhaitham: ['burst', 'attack:3', 'dash', 'attack:3', 'dash', 'attack', 'skill', 'attack:3', 'dash', 'attack:3', 'charge', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3'],
  // Nefer: KQM's preferred combo, each Phantasm Performance cancelled by a dash once its hits are out (E 3[CD] E CD CQ
  // CD); at C6 the second Nefer hit is Lunar-Bloom, so no dashes (E 3[C] E 3[C]). Without the dashes her team made 112k
  // against 170k this way (Ranger024's DPS Test Dummy++ run, video ip9pCMOeopM: about 205k in the game).
  Nefer: (c) => (c >= 6 ? ['skill', 'charge', 'charge', 'charge', 'skill', 'charge', 'charge', 'charge']
    : ['skill', 'charge', 'dash', 'charge', 'dash', 'charge', 'dash', 'skill', 'charge', 'dash', 'charge', 'burst', 'charge', 'dash']),
  Flins: (c) => (c >= 1
    ? ['skill', 'attack:2', 'skill', 'burst', 'attack:4', 'dash', 'attack:3', 'skill', 'burst', 'attack:4', 'dash', 'attack:2', 'skill', 'burst', 'attack:4']
    : ['skill', 'attack', 'skill', 'burst', 'attack:4', 'dash', 'attack:4', 'dash', 'attack:2', 'skill', 'burst', 'attack:4', 'dash', 'attack:5']),
  Varesa: (c) => (c >= 2 ? [...ECP, 'burst', ...ECP, 'burst', ...ECP, 'burst', ...ECP, 'burst'] : [...ECP, ...ECP, 'burst', ...ECP, ...ECP, 'burst']),
  Skirk: ['skill', 'attack:5', 'burst', 'attack:5', 'dash', 'attack:5', 'charge', 'attack:5'],
  Tartaglia: ['burst', 'skill', 'attack:3', 'charge', 'attack:3', 'charge', 'attack:3', 'charge', 'attack:3', 'charge'],
  Durin: ['skill', 'attack', 'burst', 'attack:4', 'attack:4', 'attack:4'],
  // Varka: KQM's basic combo, E 2[N5 sE] N2 (the special Skill after each N5); his Burst is "rarely worth using". The plain
  // default (E Q N3x3) gave his team 182k against 203k this way (BOSUSAN's DPS Test Dummy++ run, video Z0svLDLN3Dg:
  // 199-225k a rotation in the game).
  Varka: ['skill', 'attack:5', 'skill', 'attack:5', 'skill', 'attack:2'],
  // Sandrone: her damage is Fagio's beams from the held Charged Attack, her Skill repairs Fagio between them (KQM's
  // quick guide: 3[C E] (Q) at C0, 2[C E] (Q) at C1+, the Burst between Charged Attacks). The plain default (E Q N3x3)
  // gave her team 76k against 187k this way (VTonYT's DPS Test Dummy++ run, video H3l0fi4cDBY: 190-197k in the game).
  Sandrone: (c) => (c >= 1 ? ['charge', 'skill', 'burst', 'charge', 'skill'] : ['charge', 'skill', 'charge', 'skill', 'burst', 'charge', 'skill']),
  // Vesna: The Art of Victory, then a Windborne Sword for every Sword Essence (2 from it, 1 per 6 Wind Pinions: N1C makes
  // 3, N3C 6; 1 from the Burst): E N1C E N1C E Q N3C E E E is Lv. 1, Lv. 2 and Lv. 3 three times, the limit; at C1 the
  // first Lv. 3 is free and the limit is 4, so N3C before the Burst and one more E. The plain default (E Q N3x3) made no
  // Windborne Sword at all: her team 94k against 245k this way (bubskola's DPS Test Dummy++ run, video eBInThy5u-k:
  // 247k in the game; ClearinGacha's C1 run, uTr8TzdwdEw, the C1 string: 310k against 322k).
  Vesna: (c) => (c >= 1
    ? ['skill', 'attack', 'charge', 'skill', 'attack', 'charge', 'skill', 'attack:3', 'charge', 'burst', 'skill', 'skill', 'skill', 'skill']
    : ['skill', 'attack', 'charge', 'skill', 'attack', 'charge', 'skill', 'burst', 'attack:3', 'charge', 'skill', 'skill', 'skill']),
  // Zibai: her damage is the N4's Lunar-Crystallize hit in Lunar Phase Shift, one Skill charge after each N4 (KQM and
  // Prydwen: E 4[N4 E], the Burst in place of a string). Conquer30's DPS Test Dummy++ run (video 2qiirX46TU0: 211k
  // in the game) made 216k this way with the default support moves, 133k with the plain default (E Q N3x3).
  Zibai: ['skill', 'attack:4', 'skill', 'attack:4', 'skill', 'attack:4', 'skill', 'attack:4', 'skill', 'attack', 'burst'],
  // Lohen: N1C repeated in Masterstroke, the Skill between (Prydwen: 2[N1C] E, N1C for 6s, E, N1C; the next rotation's
  // Skill enters Masterstroke again: a fourth press at the end set his 18s CD and stalled the loop). Conquer30's
  // DPS Test Dummy++ run (video fEKfzZVUI50: 186k in the game) made 191k this way with its support moves, 161k with the
  // default ones (the plain default: 116k).
  // Arlecchino: KQM's sample rotations, her Skill before the supports (MAIN_OPENER), then C 5[N3D] N3 without the
  // Burst. The Directive turns into a Blood-Debt Due 5s after it lands, and her Charged Attack absorbs it for a Bond of
  // Life of 130% of her Max HP; her Masque of the Red Death Normals (Pyro, + ATK x Bond) consume 7.5% of it a hit, and
  // each of them cuts her 30s Skill CD. The plain default (E Q N3x3) absorbed the Directive only with the Burst, whose
  // heal then cleared the Bond: Physical Normals, 494k in 15.6s for a tester's Arlecchino / Bennett / Kazuha / Xilonen
  // (9 Dec 2026), against 1.67M in 17.4s on the in-game dummy (96k DPS, Arlecchino 1.53M); this way 1.68M in 16.5s.
  Arlecchino: ['charge', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3', 'dash', 'attack:3'],
  Lohen: ['skill', 'attack', 'charge', 'attack', 'charge', 'skill', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'skill', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge', 'attack', 'charge'],
}
// (Odette: E E, KQM's default combo, the second press being Coda at Dawn's Tolling: its Stellar hit, and it upgrades
// her Solo Dance Double, whose Plume and Wing moves then deal their Stellar parts for 20s. Her Burst is "often skipped"
// there. Skill then Burst, as before, left the Dance Double un-upgraded: in Conquer30's DPS Test Dummy++ run (video
// IL7YzDfNsRA) her share was 15% with E E against 2% without.)
// (Xilonen: E N2, KQM's support combo: her Normal Attacks in Nightsoul's Blessing fill her points, which turns her
// Samplers on, and only then do they shred the party's elements' RES (36% at C0). Skill then Burst never turned them on:
// Lohen / Nicole / Durin / Xilonen made 136k that way against 196k with E N2.)
/** The first member's actions before the supports' (their Skill set up to ripen while the others act) */
const MAIN_OPENER: Record<string, string[]> = { Arlecchino: ['skill'] }
const SUPPORT_COMBO: Record<string, string[]> = { Valeriy: ['burst', 'skill', 'attack'], Durin: ['skill', 'skill', 'burst'], Skirk: ['skill[hold=1]', 'burst'], Odette: ['skill', 'skill'], Xilonen: ['skill', 'attack:2'] }

/** a support's turn in a default rotation: their own combo, else Skill then Burst */
export const supportCombo = (key: string): string[] => SUPPORT_COMBO[key] ?? ['skill', 'burst']

/** The default actions: supports' Skill and Burst, then the first member's Skill, Burst and three Normal combos
 * (or the combos above for the characters that need their own, with an opener before the supports for some). The Anemo
 * supports go last, right before the first member, as in KQM's rotations (Max, 9 Dec 2026: for every team, it was
 * Moonsign teams only): VV's shred and Kazuha's A4 then run during the main damage. Looped gcsim DPS with default gear:
 * Arlecchino / Bennett / Kazuha / Xilonen +11%, Keqing / Furina / Kazuha / Bennett +10%, Xiao / Furina / Faruzan /
 * Bennett +6%, Lyney +4%, Tartaglia +3.5%; Diluc / Sucrose / Xingqiu / Bennett -2.9%, Hu Tao / Xingqiu / Kazuha /
 * Zhongli -2.7%. Moonsign teams (KQM's Lunar rotations: Ineffa E Q > Columbina Q E > Sucrose E Q > Flins): their
 * Swirls then meet the Hydro and Electro already on the enemy, so Viridescent Venerer's Electro shred is up for the
 * Lunar-Charged hits (gcsim applies it only from a Swirl with the holder on the field), and Thrilling Tales goes to the
 * first member. Sucrose first, with nothing yet to swirl, cost Flins / Columbina / Ineffa / Sucrose 10% (119k against
 * 132k with her last, team of Conquer30's DPS Test Dummy++ run, video 1q14Pblp5nw: damage shares 49/21/28/2 in the game,
 * 45/23/30/2 with Sucrose last, 40/21/36/2 with her first). */
export function defaultActions(team: TeamCtx): GcsimAction[] {
  const out: GcsimAction[] = []
  if (!team.members.length) return out
  const supports = team.members.map((m, i) => ({ m, i })).slice(1)
  const anemoLast = (x: { m: MemberInput }) => (getCharacter(x.m.key).element === 'anemo' ? 1 : 0)
  supports.sort((a, b) => anemoLast(a) - anemoLast(b))
  for (const a of MAIN_OPENER[team.members[0].key] ?? []) out.push({ member: 0, a })
  for (const { m, i } of supports) for (const a of supportCombo(m.key)) out.push({ member: i, a })
  const main = MAIN_COMBO[team.members[0].key]
  for (const a of (typeof main === 'function' ? main(team.members[0].constellation) : main) ?? ['skill', 'burst', 'attack:3', 'attack:3', 'attack:3']) out.push({ member: 0, a })
  // Mizuki: E Q, then Dreamdrifter on the field to its end (KQM: Mizuki E (Q), nothing else; her Normals wait for the
  // state's end in gcsim anyway)
  if (team.members[0].key === 'YumemizukiMizuki') {
    if (dreamStay(out, team.members.map((m) => m.key), team.members.map((m) => m.constellation))) out.push({ member: 0, a: 'wait' })
  }
  return out
}
