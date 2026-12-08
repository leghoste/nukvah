// Library "Allogenes": the player's own characters, weapons, artifacts and builds, kept on this device (IndexedDB,
// core/library). Filled by GOOD import (with the update wizard), saved back as a GOOD file.
import { useEffect, useRef, useState } from 'react'
import { useBackdropClose } from '../app/backdrop'
import type { Lang } from '../core/engine/types'
import { getCharacter } from '../core/engine/registry'
import { bringBack, dropGone, toGood, type Good, type ImportPlan } from '../core/library/good'
import { mergeTeams, teamsForFile, teamsFromGo, useSavedTeams } from '../app/savedTeams'
import { type Build } from '../core/library/types'
import { saveMeta } from '../core/library/store'
import { setTravelerLook, type TravelerLook } from '../app/icons'
import { useLibrary } from '../app/useLibrary'
import { ImportWizard, planFromAkasha, planFromGood, planFromText } from '../app/ImportWizard'
import { TransferDialog } from '../app/TransferDialog'
import { mergeFile, mergeRest, setTransferState, type TransferPayload } from '../app/transfer'
import { codeFromRoute } from '../core/library/transfer'
import { PageHead, Panel, Tabs } from './parts'
import { Sheet } from '../app/Sheet'
import { useNarrow } from '../app/narrow'
import { LibBuilds } from './LibBuilds'
import { LibTeams } from './LibTeams'
import { LibArts } from './LibArts'
import { LibChars } from './LibChars'
import { LibWeapons } from './LibWeapons'
import { mergeTags, remapTags, tagsForFile } from '../app/artTags'
import { LibEditor, type Editing } from './LibEditor'
import { BuildCompareDialog } from '../app/BuildCompare'
import { AkashaImport, AkashaPick } from '../app/AkashaImport'
import { GoImport } from '../app/GoImport'
import { readAkasha, type AkashaExport } from '../core/library/akasha'
import { ENKA_PROXY, enkaToGood, fetchEnka } from '../core/library/enka'
import { planImport } from '../core/library/good'

type Kind = 'chars' | 'weapons' | 'artifacts' | 'builds' | 'teams'
const known = (k: string) => { try { getCharacter(k); return true } catch { return false } }

export function Library({ lang, route = '', onOpenCalc }: { lang: Lang; route?: string; onOpenCalc: () => void }) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const { lib, error, save } = useLibrary()
  // the message listener below is set once; it reads the library as it is when a message comes
  const libRef = useRef(lib)
  useEffect(() => { libRef.current = lib }, [lib])
  const savedTeams = useSavedTeams()
  const [fileTeams, setFileTeams] = useState<unknown[]>([])
  // the artifact tags of a file of this site (nukvah.artTags): merged into this device's on import, the pieces' ids mapped
  const [fileTags, setFileTags] = useState<unknown[]>([])
  // removing the missing deletes them for good: a second click does it
  const [dropSure, setDropSure] = useState(false)
  const [kind, setKind] = useState<Kind>('chars')
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  // the twin an Enka showcase shows: the site's look follows it once that import is applied
  const [twin, setTwin] = useState<TravelerLook | undefined>()
  const [fileError, setFileError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  // «Сравнить» on a build: its character's builds side by side
  const [comparing, setComparing] = useState<Build | null>(null)
  const [akasha, setAkasha] = useState(false)
  const [goOpen, setGoOpen] = useState(false)
  const narrow = useNarrow()
  const [ioOpen, setIoOpen] = useState(false)
  // an Akasha export waiting for the player to choose its builds
  const [akashaFile, setAkashaFile] = useState<AkashaExport | null>(null)
  // the Akasha bookmarklet opens this page and hands its builds over by postMessage (no file to find): only from
  // akasha.cv, only an export in this site's format; the answer tells the bookmarklet to stop resending
  useEffect(() => {
    const on = (e: MessageEvent) => {
      // Genshin Optimizer's bookmarklet (core/library/go.ts): a GOOD file, into the usual wizard
      if (e.origin === 'https://frzyc.github.io') {
        const g = e.data as { format?: string } | undefined
        if (!g || g.format !== 'GOOD' || !libRef.current) return
        ;(e.source as Window | null)?.postMessage('nukvah-ok', e.origin)
        setGoOpen(false)
        const text = JSON.stringify(g)
        setPlan((cur) => cur ?? planFromText(libRef.current!, text))
        return
      }
      if (e.origin !== 'https://akasha.cv') return
      const d = e.data as AkashaExport | undefined
      if (!d || d.format !== 'nukvah-akasha' || !Array.isArray(d.builds)) return
      ;(e.source as Window | null)?.postMessage('nukvah-ok', e.origin)
      setAkasha(false)
      setAkashaFile((cur) => cur ?? d)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])
  // by UID through Enka: only when the site has its proxy (core/library/enka.ts, tools/enka-proxy)
  const [enka, setEnka] = useState<{ uid: string; busy: boolean; error?: string } | null>(null)
  const enkaBackdrop = useBackdropClose(() => setEnka(null))
  const byUid = async () => {
    if (!enka || !lib) return
    setEnka({ ...enka, busy: true, error: undefined })
    try {
      localStorage.setItem('akashaUid', enka.uid)
      const { good, unknown, twin } = enkaToGood(await fetchEnka(enka.uid.trim()))
      const p = planImport(lib, good, known)
      setEnka(null)
      setTwin(twin)
      setPlan({ ...p, skipped: [...p.skipped, ...unknown] })
    } catch (e) { setEnka({ ...enka, busy: false, error: (e as Error).message }) }
  }

  // «Перенести данные»: open, with the code a QR code's link brought (#/transfer?c=…), which then leaves the address so
  // a reload does not ask for a used code again
  const [transfer, setTransfer] = useState<{ code?: string } | null>(() => { const c = codeFromRoute(route); return c === null ? null : { code: c } })
  useEffect(() => { if (codeFromRoute(route) !== null) location.replace('#/library') }, [route])
  // a transfer merged through the wizard: the rest of it (Alchemy's characters, settings) joins once the wizard applies
  const [fileRest, setFileRest] = useState<TransferPayload | null>(null)
  const mergeTransfer = (p: TransferPayload) => {
    if (!lib) return
    const m = mergeFile(p)
    setTransfer(null)
    // a merge never hides what this device has and the other lacks
    setPlan({ ...planFromGood(lib, m.good), gone: [] })
    setFileTeams(m.teams)
    setFileTags(m.tags)
    setFileRest(p)
  }
  const exportFile = async () => {
    if (!lib) return
    const blob = new Blob([JSON.stringify(toGood(lib, await teamsForFile(), await tagsForFile()), null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `nukvah-library-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    await saveMeta({ lastExport: Date.now(), dirty: false })
  }
  const toCalc = (b: Build) => { sessionStorage.setItem('addBuild', b.id); onOpenCalc() }
  // the build into the calculator's team and the build finder open on it
  const toFind = (b: Build) => { sessionStorage.setItem('optimize', b.charKey); toCalc(b) }

  const gone = lib ? [...lib.chars, ...lib.weapons, ...lib.arts].filter((x) => x.gone).length : 0
  const live = <T extends { gone?: number }>(xs: T[]) => xs.filter((x) => !x.gone)

  return (
    <>
      <PageHead title={t('Allogenes', 'Аллогены')} />
      <div className="page-bar">
        <Tabs label={t('Kind', 'Вид')} value={kind} onChange={setKind} tabs={[
          { key: 'chars', name: narrow ? t('Characters', 'Персонажи') : t('My characters', 'Мои персонажи'), count: lib ? live(lib.chars).length : undefined },
          { key: 'weapons', name: narrow ? t('Weapons', 'Оружие') : t('My weapons', 'Моё оружие'), count: lib ? live(lib.weapons).length : undefined },
          { key: 'artifacts', name: narrow ? t('Artifacts', 'Артефакты') : t('My artifacts', 'Мои артефакты'), count: lib ? live(lib.arts).length : undefined },
          { key: 'builds', name: narrow ? t('Builds', 'Сборки') : t('My builds', 'Мои сборки'), count: lib?.builds.length },
          { key: 'teams', name: narrow ? t('Teams', 'Отряды') : t('My teams', 'Мои отряды'), count: savedTeams.length },
        ]} />
        <span className="bar-gap" />
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (!f || !lib) return
          try {
            setFileError(null)
            const text = await f.text()
            if (text.slice(0, 200).includes('nukvah-akasha')) setAkashaFile(readAkasha(text))
            else {
              setPlan(planFromText(lib, text))
              // the calculator's saved teams, when the file is this site's export: they come in with the import
              const nk = (JSON.parse(text) as Good).nukvah
              setFileTeams(Array.isArray(nk?.teams) ? nk.teams : [])
              setFileTags(Array.isArray(nk?.artTags) ? nk.artTags : [])
            }
          } catch (err) { setFileError((err as Error).message) }
        }} />
        {narrow ? <button className="lib-io-btn" disabled={!lib} onClick={() => setIoOpen(true)}>{t('Import and export', 'Импорт и экспорт')}</button> : (
        <div className="lib-io">
        <button disabled={!lib} title={t('A GOOD file: Genshin Optimizer, Inventory Kamera, Irminsul...', 'Файл GOOD: Genshin Optimizer, Inventory Kamera, Irminsul и др.')} onClick={() => fileRef.current?.click()}>{t('Import account (GOOD)', 'Импорт аккаунта (GOOD)')}</button>
        {ENKA_PROXY && <button className="ghost on-dark lib-enka" disabled={!lib} title={t('Your in-game showcase (up to 12 characters with their gear), through Enka', 'Витрина из игры (до 12 персонажей с экипировкой), через Enka')} onClick={() => setEnka({ uid: localStorage.getItem('akashaUid') ?? '', busy: false })}>{t('By UID (Enka)', 'По UID (Enka)')}</button>}
        <button className="ghost on-dark" disabled={!lib} title={t('Your showcased characters with their builds, from akasha.cv', 'Персонажи из витрины со сборками, с akasha.cv')} onClick={() => setAkasha(true)}>{t('From Akasha', 'Из Akasha')}</button>
        <button className="ghost on-dark" disabled={!lib} title={t('Your whole Genshin Optimizer database, as it is in GO', 'Вся база Genshin Optimizer, как она есть в GO')} onClick={() => setGoOpen(true)}>{t('From GO', 'Из GO')}</button>
        <button className="ghost on-dark" disabled={!lib || (!lib.chars.length && !savedTeams.length)} onClick={exportFile}>{t('Export', 'Экспорт')}</button>
        <button className="ghost on-dark lib-transfer" title={t('To or from your other device (phone, PC) by a short code or a QR code, without a file', 'На другое устройство или с него (телефон, ПК) по короткому коду или QR-коду, без файла')} onClick={() => setTransfer({})}>{t('Transfer data', 'Перенести данные')}</button>
        </div>
        )}
      </div>
      {ioOpen && lib && (
        <Sheet onClose={() => setIoOpen(false)} label={t('Import and export', 'Импорт и экспорт')} title={t('Import and export', 'Импорт и экспорт')} className="io-sheet">
          <ul className="io-list">
            {[
              // the other device first: on a phone that is the likeliest way in
              { k: 'transfer', tile: 'QR', name: t('Transfer data', 'Перенести данные'), note: t('To or from your other device by a short code or a QR code', 'На другое устройство или с него, по короткому коду или QR-коду'), go: () => setTransfer({}) },
              { k: 'good', tile: 'GOOD', name: t('Account file (GOOD)', 'Файл аккаунта (GOOD)'), note: t('Genshin Optimizer, Inventory Kamera, Irminsul and others', 'Genshin Optimizer, Inventory Kamera, Irminsul и др.'), go: () => fileRef.current?.click() },
              ...(ENKA_PROXY ? [{ k: 'enka', img: 'enka', name: t('By UID (Enka)', 'По UID (Enka)'), note: t('The in-game showcase: up to 12 characters with their gear', 'Витрина из игры: до 12 персонажей с экипировкой'), go: () => setEnka({ uid: localStorage.getItem('akashaUid') ?? '', busy: false }) }] : []),
              { k: 'akasha', img: 'akasha', name: t('From Akasha', 'Из Akasha'), note: t('Showcased characters with their builds', 'Персонажи из витрины со сборками'), go: () => setAkasha(true) },
              { k: 'go', img: 'go', name: t('From GO', 'Из GO'), note: t('The whole Genshin Optimizer database', 'Вся база Genshin Optimizer'), go: () => setGoOpen(true) },
            ].map((x) => (
              <li key={x.k}><button className={`io-row io-${x.k}`} onClick={() => { x.go(); setIoOpen(false) }}>
                {'img' in x && x.img ? <img src={`${import.meta.env.BASE_URL}img/realms/${x.img}.webp`} alt="" /> : <span className="io-tile">{'tile' in x ? x.tile : ''}</span>}
                <span><b>{x.name}</b><small>{x.note}</small></span>
              </button></li>
            ))}
          </ul>
          <button className="ghost io-export" disabled={!lib.chars.length && !savedTeams.length} onClick={() => { exportFile(); setIoOpen(false) }}>{t('Export the library (GOOD)', 'Экспорт библиотеки (GOOD)')}</button>
        </Sheet>
      )}
      {(error || fileError) && <p className="warn">{error ?? `${t('Not a GOOD file or an Akasha export', 'Это не файл GOOD и не выгрузка Akasha')}: ${fileError}`}</p>}
      {gone > 0 && lib && (
        <p className="lib-gone">{t('Not in the last import', 'Нет в последнем импорте')}: {gone}.{' '}
          <button className="small ghost" onClick={() => save(bringBack(lib))}>{t('Bring back', 'Вернуть')}</button>{' '}
          <button className={`small ghost${dropSure ? ' danger' : ''}`} onBlur={() => setDropSure(false)} onClick={() => { if (!dropSure) { setDropSure(true); return } setDropSure(false); void save(dropGone(lib)) }}>
            {dropSure ? t(`Delete ${gone} for good?`, `Удалить ${gone} насовсем?`) : t(`Remove the missing (${gone})`, `Убрать отсутствующие (${gone})`)}</button></p>
      )}
      {enka && (
        <div className="import-dialog" role="dialog" aria-modal="true" aria-label="Enka" {...enkaBackdrop}>
          <div className="import-box">
            <h3>{t('Import by UID (Enka)', 'Импорт по UID (Enka)')}</h3>
            <p className="wiz-note">{t('The characters of your in-game showcase with "Show character details" on, with what they wear.', 'Персонажи витрины в игре с включённым «Показывать подробности», с тем, что на них надето.')}</p>
            <div className="akasha-row">
              <input inputMode="numeric" placeholder="UID" value={enka.uid} onChange={(e) => setEnka({ ...enka, uid: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void byUid()} aria-label="UID" />
              <button disabled={enka.busy || !/^\d{9,10}$/.test(enka.uid.trim())} onClick={() => void byUid()}>{enka.busy ? t('Loading…', 'Загрузка…') : t('Import', 'Импортировать')}</button>
            </div>
            {enka.error && <p className="warn">{enka.error}</p>}
            <div className="import-actions"><span className="bar-gap" /><button className="ghost" onClick={() => setEnka(null)}>{t('Close', 'Закрыть')}</button></div>
          </div>
        </div>
      )}
      {akashaFile && lib && <AkashaPick lang={lang} x={akashaFile} onClose={() => setAkashaFile(null)} onPick={(x) => { setAkashaFile(null); setPlan(planFromAkasha(lib, x)) }} />}
      {goOpen && <GoImport lang={lang} onClose={() => setGoOpen(false)} onFile={() => { setGoOpen(false); fileRef.current?.click() }} />}
      {akasha && <AkashaImport lang={lang} onClose={() => setAkasha(false)} onFile={() => { setAkasha(false); fileRef.current?.click() }} />}
      {plan && lib && <ImportWizard lang={lang} lib={lib} plan={plan} teams={fileTeams.length + (plan.goTeams?.length ?? 0)} title={fileRest ? t('Merge with the other device', 'Объединение с другим устройством') : undefined} action={fileRest ? t('Merge', 'Объединить') : undefined}
        onClose={() => { setPlan(null); setFileTeams([]); setFileTags([]); setTwin(undefined); setFileRest(null) }}
        onApply={async (next) => { setPlan(null); if (twin) setTravelerLook(twin); setTwin(undefined); const ids = await mergeTags(fileTags); setFileTags([]); await save(remapTags(next, ids)); await mergeTeams([...fileTeams, ...(plan.goTeams ? teamsFromGo(next, plan.goTeams, lang) : [])], ids); setFileTeams([]); await saveMeta({ lastImport: Date.now() })
          if (fileRest) { await mergeRest(fileRest); setFileRest(null); setTransferState({ got: undefined }) } }} />}
      {transfer && <TransferDialog lang={lang} lib={lib} save={save} code={transfer.code} onClose={() => setTransfer(null)} onMerge={mergeTransfer} />}

      {comparing && lib && <BuildCompareDialog lang={lang} lib={lib} charId={comparing.charId} focus={comparing.id} onClose={() => setComparing(null)} />}
      {editing && lib && <LibEditor lang={lang} lib={lib} editing={editing} onClose={() => setEditing(null)}
        onSave={async (next) => { setEditing(null); await save(next) }} onDelete={async (next) => { setEditing(null); await save(next) }} />}
      <Panel>
        {!lib && <p>{t('Loading…', 'Загрузка…')}</p>}
        {lib && kind !== 'teams' && !lib.chars.length && !lib.arts.length && (
          <div className="lib-empty">
            <p>{t('The library is empty. Fill it with the buttons above: a GOOD file (Inventory Kamera, Irminsul, Genshin Optimizer), your showcase by UID through Enka, your Akasha profile or the whole Genshin Optimizer database. Or add characters by hand.', 'Библиотека пуста. Заполнить её можно кнопками выше: файл GOOD (Inventory Kamera, Irminsul, Genshin Optimizer), витрина по UID через Enka, профиль Akasha или вся база Genshin Optimizer. Или добавить персонажей вручную.')}</p>
            <p>{t('Filled it on another device already? ', 'Уже заполнял её на другом устройстве? ')}<button className="small ghost" onClick={() => setTransfer({ code: '' })}>{t('Transfer data', 'Перенести данные')}</button></p>
          </div>
        )}

        {lib && kind === 'chars' && <LibChars lang={lang} lib={lib} onEdit={(ch) => setEditing({ kind: 'char', item: ch })} onNew={() => setEditing({ kind: 'char' })} />}

        {lib && kind === 'weapons' && <LibWeapons lang={lang} lib={lib} save={save} onEdit={(w) => setEditing({ kind: 'weapon', item: w })} onNew={() => setEditing({ kind: 'weapon' })} />}

        {lib && kind === 'artifacts' && <LibArts lang={lang} lib={lib} save={save} onEdit={(a) => setEditing({ kind: 'art', item: a })} onNew={() => setEditing({ kind: 'art' })}
          onOpenBuild={(b) => { setKind('builds'); setEditing({ kind: 'build', item: b }) }} />}

        {lib && kind === 'builds' && <LibBuilds lang={lang} lib={lib} save={save} onEdit={(b) => setEditing({ kind: 'build', item: b })} onNew={() => setEditing({ kind: 'build' })} onCalc={toCalc} onFind={toFind} onCompare={setComparing} />}

        {lib && kind === 'teams' && <LibTeams lang={lang} lib={lib} teams={savedTeams} />}
      </Panel>
    </>
  )
}
