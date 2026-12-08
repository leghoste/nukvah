// Allogenes, "My teams": the teams saved on this device (the calculator's "Save team", app/savedTeams.ts), each opened
// in the calculator as a whole or in Alchemy as one character with the others as ally modifiers. A new team can be put
// together here from the player's builds. Teams carry the player's tags (the same list as builds and artifacts).
import { PickExtras, PickRoles, richPick } from '../app/PickTile'
import { useEffect, useMemo, useState } from 'react'
import type { Lang, MemberInput } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import type { ArtTag, Build, Library as Lib } from '../core/library/types'
import { buildToMember } from '../core/library/build'
import { DEFAULT_ENEMY, decodeState, defaultMember, encodeState, fixTeam } from '../app/state'
import { removeTeam, renameTeam, replaceTeam, saveTeam, setTeamTags, teamNamed, type SavedTeam } from '../app/savedTeams'
import { liveTag, tagPass, useArtTags } from '../app/artTags'
import { fromTeam, saveAlchemy } from '../app/alchemy'
import { useBackdropClose } from '../app/backdrop'
import { dropDraft, useDraft } from '../app/drafts'
import { GameElement, imgUrl, Tile } from '../app/icons'
import { CardBg, cardTone, toneStyle } from '../app/namecards'
import weaponsJson from '../data/weapons.json'
import { EleFilter, matches, remember, remembered, SearchBox, SortSelect, type SortOption } from './LibTools'
import { buildTitle } from './LibBuilds'
import { TagField, TagFilter, TagPills } from './LibTags'

const weapons = weaponsJson as unknown as Record<string, { name: Record<Lang, string>; rarity: number }>
const known = (k: string) => { try { getCharacter(k); return true } catch { return false } }
/** a build's line under its character's name: its own name, or "as in the game" */
const buildSub = (b: Build, lang: Lang) => b.name || (b.ingame ? (lang === 'ru' ? 'как в игре' : 'as in the game') : '')

type SortKey = 'date' | 'name'

/** the team in the calculator: the comparison pool kept this session stays */
function openInCalc(x: SavedTeam, lang: Lang) {
  const kept = sessionStorage.getItem('calcHash')
  const s0 = kept ? decodeState(kept) : null
  const next = encodeState({ lang: s0?.lang ?? lang, team: structuredClone(x.team), pool: s0?.pool ?? [] })
  sessionStorage.setItem('calcHash', next)
  location.hash = `#${next}`
}

/** member i in Alchemy, the others as ally modifiers, with the team's enemy and condition choices */
function openInAlchemy(x: SavedTeam, i: number) {
  const team = fixTeam(x.team)
  saveAlchemy(fromTeam(team.members, i, team.enemy, team.conds))
  location.hash = '#/alchemy'
}

export function LibTeams({ lang, lib, teams }: { lang: Lang; lib: Lib; teams: SavedTeam[] }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortKey>(() => remembered('teams.sort', 'date'))
  const [down, setDown] = useState<boolean>(() => remembered('teams.down', true))
  const [making, setMaking] = useState(false)
  const tags = useArtTags()
  const tagById = useMemo(() => new Map(tags.map((x) => [x.id, x])), [tags])
  const [tag0, setTag] = useState<string>(() => remembered('teams.tag', ''))
  // a removed tag filters nothing (artTags.ts liveTag)
  const tag = liveTag(tag0, tags)
  // a team open for changes, and the member clicked to open it (its place is the one a picked build takes)
  const [changing, setChanging] = useState<{ x: SavedTeam; at: number } | null>(null)
  const options: SortOption<SortKey>[] = [{ key: 'date', label: t('By date', 'По дате') }, { key: 'name', label: t('By name', 'По названию') }]
  const builds = lib.builds.filter((b) => known(b.charKey))

  const shown = useMemo(() => {
    const cmp = (a: SavedTeam, b: SavedTeam) => (sort === 'date' ? a.updatedAt - b.updatedAt : 0) || a.name.localeCompare(b.name, lang)
    return teams
      .filter((x) => tagPass(tag, x.tags) && matches(q, [x.name, ...x.team.members.filter((m) => known(m.key)).flatMap((m) => { const c = getCharacter(m.key); return [c.name.en, c.name.ru] })]))
      .sort((a, b) => (down ? -cmp(a, b) : cmp(a, b)))
  }, [teams, q, tag, sort, down, lang])

  return (
    <>
      <div className="lib-tools">
        <SearchBox value={q} onChange={setQ} placeholder={t('Team or character', 'Отряд или персонаж')} />
        <TagFilter lang={lang} tags={tags} value={tag} onChange={(v) => { setTag(v); remember('teams.tag', v) }} />
        <span className="bar-gap" />
        <SortSelect lang={lang} options={options} value={sort} down={down}
          onChange={(k) => { const d = k === 'date'; setSort(k); setDown(d); remember('teams.sort', k); remember('teams.down', d) }}
          onDown={(d) => { setDown(d); remember('teams.down', d) }} />
      </div>
      {!teams.length && <p className="lib-none">{t('Teams saved in the calculator with "Save team" land here. A team can also be put together from your builds.', 'Сюда попадают отряды, сохранённые в калькуляторе кнопкой «Сохранить отряд». Отряд можно собрать и из своих сборок.')}</p>}
      {!shown.length && teams.length > 0 && <p className="lib-none">{t('Nothing found', 'Ничего не нашлось')} <button className="small ghost on-dark" onClick={() => { setQ(''); setTag(''); remember('teams.tag', '') }}>{t('Clear the search', 'Очистить поиск')}</button></p>}
      <ul className="team-list">
        {shown.map((x) => <TeamCard key={x.id} x={x} lang={lang} lib={lib} tags={tags} tagById={tagById} onChange={(at) => setChanging({ x, at })} />)}
        <li className="team-add"><button className="lib-add" disabled={!builds.length} onClick={() => setMaking(true)}><span className="plus" aria-hidden="true">+</span>{t('New team from my builds', 'Новый отряд из моих сборок')}</button></li>
      </ul>
      {making && <NewTeam lang={lang} lib={lib} builds={builds} teams={teams} onClose={() => setMaking(false)} />}
      {changing && <NewTeam key={changing.x.id} lang={lang} lib={lib} builds={builds} teams={teams} edit={changing.x} focus={changing.at} onClose={() => setChanging(null)} />}
    </>
  )
}

function TeamCard({ x, lang, lib, tags, tagById, onChange }: { x: SavedTeam; lang: Lang; lib: Lib; tags: ArtTag[]; tagById: Map<string, ArtTag>; onChange: (at: number) => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const members = x.team.members.filter((m) => known(m.key))
  const lead = members[0]?.key
  const [naming, setNaming] = useState<string | null>(null)
  const [taken, setTaken] = useState(false)
  // "To Alchemy": the portraits become the choice of the character, the others go along as modifiers
  const [choosing, setChoosing] = useState(false)
  const [sure, setSure] = useState(false)
  // the card's tags open for changes under the portraits
  const [tagging, setTagging] = useState(false)
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 3000); return () => clearTimeout(id) }, [sure])
  useEffect(() => {
    if (!choosing) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setChoosing(false) }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [choosing])

  const commit = () => {
    if (naming === null) return
    if (naming.trim() === x.name) { setNaming(null); return }
    if (renameTeam(x.id, naming)) { setNaming(null); setTaken(false) } else setTaken(true)
  }
  const toAlchemy = () => (members.length === 1 ? openInAlchemy(x, 0) : setChoosing(!choosing))

  return (
    <li className={`team-card ${cardTone(lead) ? 'on-card' : ''} ${choosing ? 'choosing' : ''}`} style={toneStyle(lead)}>
      <CardBg id={lead} />
      <div className="team-head">
        {naming === null ? (
          <h3>
            <span className="team-name-text">{x.name}</span>
            <TagPills ids={x.tags} tagById={tagById} max={3} />
            <button className="team-rename" aria-label={t('Rename', 'Переименовать')} title={t('Rename', 'Переименовать')} onClick={() => { setNaming(x.name); setTaken(false) }}>✎</button>
          </h3>
        ) : (
          <form className="team-name" onSubmit={(e) => { e.preventDefault(); commit() }}>
            <input type="text" autoFocus value={naming} maxLength={60} aria-label={t('Team name', 'Название отряда')} aria-invalid={taken}
              onChange={(e) => { setNaming(e.target.value); setTaken(false) }} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null) }} />
            <button type="submit" disabled={!naming.trim()}>{t('Save', 'Сохранить')}</button>
            <button type="button" className="ghost" onClick={() => setNaming(null)}>{t('Cancel', 'Отмена')}</button>
            {taken && <span className="team-taken">{t('This name is taken', 'Это имя уже занято')}</span>}
          </form>
        )}
      </div>
      <div className="team-faces" role={choosing ? 'group' : undefined} aria-label={choosing ? t('Character for Alchemy', 'Персонаж для алхимии') : undefined}>
        {members.map((m, i) => {
          const face = <Face m={m} lang={lang} lib={lib} />
          return choosing
            ? <button key={`${m.key}${i}`} className="team-face pick" title={getCharacter(m.key).name[lang]} onClick={() => openInAlchemy(x, i)}>{face}</button>
            : <button key={`${m.key}${i}`} className="team-face edit" title={t('Change the team', 'Изменить отряд')} onClick={() => onChange(i)}>{face}</button>
        })}
      </div>
      <div className="team-actions">
        <button className="ghost" onClick={() => openInCalc(x, lang)}>{t('To the calculator', 'В калькулятор')}</button>
        <button className="ghost" onClick={() => { sessionStorage.setItem('optimize', '#0'); openInCalc(x, lang) }}>{t('Find builds', 'Подобрать')}</button>
        <button className={`ghost ${choosing ? 'on' : ''}`} aria-pressed={members.length > 1 ? choosing : undefined} onClick={toAlchemy}>
          {choosing ? t('Whom to count?', 'Кого считать?') : t('To Alchemy', 'В алхимию')}
        </button>
        <button className={`ghost ${tagging ? 'on' : ''}`} aria-expanded={tagging} onClick={() => setTagging(!tagging)}>{t('Tags', 'Теги')}</button>
        <button className={`ghost team-del ${sure ? 'sure' : ''}`} onClick={() => (sure ? removeTeam(x.id) : setSure(true))}>{sure ? t('Delete?', 'Удалить?') : '✕'}</button>
      </div>
      {tagging && <div className="team-tags"><TagField lang={lang} tags={tags} value={x.tags ?? []} onChange={(ids) => setTeamTags(x.id, ids)} /></div>}
    </li>
  )
}

/** a member's portrait with the element, the constellation, the weapon and its refinement; a gold rim when its stats
 * come from one of the player's builds */
function Face({ m, lang, lib }: { m: MemberInput; lang: Lang; lib: Lib }) {
  const c = getCharacter(m.key)
  const w = weapons[m.weapon.key]
  const b = m.buildId ? lib.builds.find((x) => x.id === m.buildId) : undefined
  return (
    <>
      <span className={`tile-face ${b ? 'mine' : ''}`} title={b ? `${lang === 'ru' ? 'Сборка' : 'Build'}: ${buildTitle(b, lang)}` : undefined}>
        <Tile src={imgUrl('c', m.key)} rarity={c.rarity} size={64} />
        <i className="l"><GameElement element={c.element} size={16} /></i>
      </span>
      <span className="team-face-name">{c.name[lang]}</span>
      <span className="team-face-gear">
        {w && <Tile src={imgUrl('w', m.weapon.key)} rarity={w.rarity} size={22} />}
        <span>C{m.constellation}{w ? ` · R${m.weapon.refinement}` : ''}</span>
      </span>
    </>
  )
}

/** up to four of the player's builds, one per character, saved as a team under a name */
/** a place of the team: one of the player's builds, or (a team being changed) a member that came from the calculator
 * with its own stats, kept as it is until the player swaps it */
interface Place { id: string; charKey: string; b?: Build; m?: MemberInput }
const fromBuild = (b: Build): Place => ({ id: b.id, charKey: b.charKey, b })

/** up to four of the player's builds, one per character, saved as a team under a name; with `edit`, that saved team
 * changed in place, `focus` the place a picked build goes to (the member clicked on the team's card) */
function NewTeam({ lang, lib, builds, teams, edit, focus: focus0, onClose }: { lang: Lang; lib: Lib; builds: Build[]; teams: SavedTeam[]; edit?: SavedTeam; focus?: number; onClose: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  // a click well outside or Esc closes the window and keeps the picked builds and the name for next time (app/drafts.ts);
  // Cancel and Save throw them away. A team being changed keeps no draft.
  const [kept, setKept] = useDraft<Build[]>('team:new', 'picked', [])
  const [changed, setChanged] = useState<Place[]>(() => (edit?.team.members ?? []).filter((m) => known(m.key)).map((m, i) => {
    const b = m.buildId ? builds.find((x) => x.id === m.buildId) : undefined
    return b ? fromBuild(b) : { id: `member${i}`, charKey: m.key, m }
  }))
  const picked: Place[] = edit ? changed : kept.flatMap((b) => { const x = builds.find((y) => y.id === b.id); return x ? [fromBuild(x)] : [] })
  const setPicked = (xs: Place[]) => (edit ? setChanged(xs) : setKept(xs.flatMap((p) => (p.b ? [p.b] : []))))
  const [focus, setFocus] = useState<number | null>(focus0 ?? null)
  const [q, setQ] = useState('')
  const [ele, setEle] = useState<string | null>(null)
  const [draftName, setDraftName] = useDraft('team:new', 'name', '')
  // a name that was only the members' names follows the new members
  const [editName, setEditName] = useState(() => (edit && edit.name !== edit.team.members.filter((m) => known(m.key)).map((m) => getCharacter(m.key).name[lang]).join(' / ') ? edit.name : ''))
  const name = edit ? editName : draftName
  const setName = edit ? setEditName : setDraftName
  const cancel = () => { if (!edit) dropDraft('team:new'); onClose() }
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const backdrop = useBackdropClose(onClose)
  const auto = picked.map((p) => getCharacter(p.charKey).name[lang]).join(' / ')
  const finalName = name.trim() || auto
  const namesake = finalName ? teamNamed(teams, finalName) : undefined
  const over = !!namesake && namesake.id !== edit?.id
  // a build goes to the chosen place, or takes the place of its character's other build, or comes last; the same
  // character twice cannot stand in one team
  const toggle = (b: Build) => {
    const at = picked.findIndex((p) => p.b?.id === b.id)
    if (at >= 0) { setPicked(picked.filter((_, i) => i !== at)); setFocus(null); return }
    if (focus !== null && focus < picked.length) { setPicked(picked.map((p, i) => (i === focus ? fromBuild(b) : p)).filter((p, i) => i === focus || p.charKey !== b.charKey)); setFocus(null); return }
    const same = picked.findIndex((p) => p.charKey === b.charKey)
    if (same >= 0) setPicked(picked.map((p, i) => (i === same ? fromBuild(b) : p)))
    else if (picked.length < 4) setPicked([...picked, fromBuild(b)])
  }
  const takeOut = (i: number) => { setPicked(picked.filter((_, j) => j !== i)); setFocus(null) }
  const list = builds.filter((b) => { const c = getCharacter(b.charKey); return (!ele || c.element === ele) && matches(q, [b.name, c.name.en, c.name.ru]) })
    .sort((a, b) => getCharacter(a.charKey).name[lang].localeCompare(getCharacter(b.charKey).name[lang], lang) || Number(!!b.ingame) - Number(!!a.ingame))
  const save = () => {
    const members = picked.flatMap((p): MemberInput[] => {
      if (!p.b) return p.m ? [p.m] : []
      const s = buildToMember(p.b, lib, defaultMember(p.charKey).weapon)
      return s ? [{ ...s.member, buildId: p.b.id, buildRev: p.b.rev }] : []
    })
    if (!members.length) return
    if (edit) { if (replaceTeam(edit.id, finalName, { ...edit.team, name: finalName, members })) onClose(); return }
    saveTeam(finalName, { name: finalName, members, conds: {}, enemy: DEFAULT_ENEMY })
    cancel()
  }
  return (
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label={edit ? t('Change the team', 'Изменить отряд') : t('New team', 'Новый отряд')} {...backdrop}>
      <div className="import-box lib-editor team-new">
        <h3>{edit ? t('Change the team', 'Изменить отряд') : t('New team', 'Новый отряд')}</h3>
        <div className="team-new-slots">
          {[0, 1, 2, 3].map((i) => {
            const p = picked[i]
            if (!p) return <span key={i} className="team-new-slot empty">{i + 1}</span>
            const c = getCharacter(p.charKey)
            const sub = p.b ? buildSub(p.b, lang) : t('from the calculator', 'из калькулятора')
            return (
              <div key={p.id} className={`team-new-slot ${focus === i ? 'focus' : ''}`}>
                <button type="button" className="team-new-slot-main" aria-pressed={focus === i} title={t('Swap: pick a build below', 'Замена: сборка выбирается ниже')} onClick={() => setFocus(focus === i ? null : i)}>
                  <Tile src={imgUrl('c', p.charKey)} rarity={c.rarity} size={64} />
                  <span className="team-new-slot-name">{c.name[lang]}<small>{focus === i ? t('pick below', 'выбор ниже') : sub}</small></span>
                </button>
                <button type="button" className="x dark team-new-slot-x" aria-label={t('Take out', 'Убрать')} title={t('Take out', 'Убрать')} onClick={() => takeOut(i)}>✕</button>
              </div>
            )
          })}
        </div>
        <div className="le-bar">
          <SearchBox value={q} onChange={setQ} placeholder={t('Build or character', 'Сборка или персонаж')} />
          <EleFilter lang={lang} value={ele} onChange={setEle} />
        </div>
        <div className="picker-grid le-grid">
          {list.map((b) => {
            const c = getCharacter(b.charKey)
            const at = picked.findIndex((x) => x.b?.id === b.id)
            const full = at < 0 && picked.length >= 4 && focus === null && !picked.some((x) => x.charKey === b.charKey)
            return (
              <button key={b.id} type="button" className={`${richPick(c.element, c.rarity)} ${at >= 0 ? 'on' : ''}`} aria-pressed={at >= 0} disabled={full} title={buildTitle(b, lang)} onClick={() => toggle(b)}>
                <span className="pick-art">
                  <img src={imgUrl('c', b.charKey)} alt="" loading="lazy" decoding="async" draggable={false} />
                  <span className="pick-ele"><GameElement element={c.element} size={20} /></span>
                  <PickExtras weaponType={c.weaponType} rarity={c.rarity} />
                  {at >= 0 && <span className="pick-flag" aria-hidden="true">{at + 1}</span>}
                </span>
                <span className="pick-name">{c.name[lang]}<small className="pick-build">{buildSub(b, lang)}</small></span>
                <PickRoles id={c.key} lang={lang} />
              </button>
            )
          })}
          {!list.length && <p className="empty-note">{t('Nothing found', 'Ничего не нашлось')}</p>}
        </div>
        <div className="import-actions">
          <input type="text" className="team-new-name" value={name} maxLength={60} placeholder={auto || t('Team name', 'Название отряда')} aria-label={t('Team name', 'Название отряда')}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && picked.length) save() }} />
          <span className="bar-gap" />
          <button className="ghost" onClick={cancel}>{t('Cancel', 'Отмена')}</button>
          {edit && over && <span className="team-taken">{t('This name is taken', 'Это имя уже занято')}</span>}
          <button disabled={!picked.length || (!!edit && over)} onClick={save}>{over && !edit ? t('Save over the old one', 'Сохранить поверх') : t('Save', 'Сохранить')}</button>
        </div>
      </div>
    </div>
  )
}
