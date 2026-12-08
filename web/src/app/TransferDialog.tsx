// «Перенести данные» (Max, 4 Dec 2026): the library, saved teams, tags and Alchemy's characters from one device to
// another without a file. The sending device shows a code and a QR code with the code in a link; the other device
// scans the QR code (the phone's camera opens the site at #/transfer?c=…) or types the code. The data passes the
// site's transfer box once, sealed with the code, and is gone from it when taken or after 10 minutes
// (core/library/transfer.ts, tools/transfer-box). Received, it is merged through the import wizard (the default, as
// every import) or replaces what this device has.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { encode } from 'uqr'
import type { Lang } from '../core/engine/types'
import type { Library } from '../core/library/types'
import { TransferError, boxStatus, cancelBox, normCode, receiveBox, sendBox, showCode, tidyCode, transferLink, type TransferFailure } from '../core/library/transfer'
import { useBackdropClose } from './backdrop'
import { useNarrow } from './narrow'
import { useSavedTeams } from './savedTeams'
import { useArtTags } from './artTags'
import { useSavedChars } from './savedChars'
import { countsOf, makePayload, onTransferState, payloadCounts, readPayload, replaceAll, setTransferState, transferState, type Counts, type TransferPayload } from './transfer'
import './transfer.css'

type Mode = 'send' | 'receive'

/** the QR code of `text` as an SVG: one path of dark modules on a light square with the quiet zone around */
export function Qr({ text, size = 176, label }: { text: string; size?: number; label: string }) {
  const q = encode(text, { ecc: 'M', border: 0 })
  const n = q.size, pad = 3
  let d = ''
  q.data.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (!row[x]) continue
      let w = 1
      while (x + w < n && row[x + w]) w++
      d += `M${x + pad} ${y + pad}h${w}v1h-${w}z`
      x += w - 1
    }
  })
  return (
    <svg className="tr-qr" role="img" aria-label={label} viewBox={`0 0 ${n + pad * 2} ${n + pad * 2}`} width={size} height={size} shapeRendering="crispEdges">
      <rect width={n + pad * 2} height={n + pad * 2} fill="#fff" />
      <path d={d} fill="#221c3e" />
    </svg>
  )
}

const failText = (why: TransferFailure, retry: number | undefined, t: (en: string, ru: string) => string) => {
  const min = Math.max(1, Math.ceil((retry ?? 600) / 60))
  switch (why) {
    case 'network': return t('No connection to the transfer server. Check the internet and try again.', 'Нет связи с сервером переноса. Стоит проверить интернет и повторить попытку.')
    case 'none': return t('No data under this code: it has been used already, has expired (codes live 10 minutes), or has a typo.', 'По этому коду ничего нет: он уже использован, истёк (код живёт 10 минут) или в нём опечатка.')
    case 'rate': return t(`Too many wrong codes from this network. Try again in ${min} min.`, `Слишком много неверных кодов из этой сети. Повторить можно через ${min} мин.`)
    case 'too-large': return t('Too much data for one transfer (over 4 MB packed). Move it with a file instead: Export here, Import there.', 'Слишком много данных для одного переноса (больше 4 МБ в сжатом виде). Перенести их можно файлом: «Экспорт» здесь, «Импорт» там.')
    case 'full': return t('The transfer server is busy. Try again in a minute.', 'Сервер переноса сейчас занят. Повторить можно через минуту.')
    case 'version': return t('The other device runs a newer version of the site. Reload this page and send again.', 'На другом устройстве более новая версия сайта: эту страницу нужно обновить и отправить данные ещё раз.')
    case 'browser': return t('This browser cannot unpack the data. Update the browser and send again.', 'Этот браузер не умеет распаковывать данные: браузер нужно обновить и отправить данные ещё раз.')
    case 'crypto': return t('Transfer works only on the site itself (an https page).', 'Перенос работает только на самом сайте (страница https).')
    case 'format': return t('The data did not open. Send it again from the other device.', 'Данные не открылись: их нужно отправить с другого устройства ещё раз.')
    default: return t('The transfer server answered with an error. Try again.', 'Сервер переноса ответил ошибкой. Попытку можно повторить.')
  }
}

/** the counts as small plates, named as the library's tabs name them (no plural forms to get wrong) */
function CountChips({ c, lang }: { c: Counts; lang: Lang }) {
  const ru = lang === 'ru'
  const rows: [number, string][] = [
    [c.chars, ru ? 'Персонажи' : 'Characters'],
    [c.weapons, ru ? 'Оружие' : 'Weapons'],
    [c.arts, ru ? 'Артефакты' : 'Artifacts'],
    [c.builds, ru ? 'Сборки' : 'Builds'],
    [c.teams, ru ? 'Отряды' : 'Teams'],
    [c.tags, ru ? 'Метки' : 'Tags'],
    [c.alchemy, ru ? 'Алхимия' : 'Alchemy'],
  ]
  const shown = rows.filter(([n], i) => n > 0 || i < 3)
  // spans, not a list: the chips also stand inside the "Replace" button
  return <span className="tr-chips">{shown.map(([n, w]) => <span key={w} className={n ? '' : 'zero'}>{w}<b>{n}</b></span>)}</span>
}

const Arrow = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {up ? <><path d="M12 19V6" /><path d="m6 11 6-6 6 6" /><path d="M5 21h14" opacity=".55" /></> : <><path d="M12 3v13" /><path d="m6 11 6 6 6-6" /><path d="M5 21h14" opacity=".55" /></>}
  </svg>
)

const Camera = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13.2" r="3.4" />
  </svg>
)
const Keys = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
  </svg>
)

const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function TransferDialog({ lang, lib, save, code: code0, onClose, onMerge }: {
  lang: Lang
  lib: Library | null
  save: (l: Library) => Promise<void>
  /** a code from the address (#/transfer?c=…): opens on "Receive" and takes the data at once; '' opens it empty */
  code?: string
  onClose: () => void
  /** "Merge": the Library page shows its import wizard with this */
  onMerge: (p: TransferPayload) => void
}) {
  const ru = lang === 'ru'
  const t = (en: string, ru_: string) => (ru ? ru_ : en)
  const backdrop = useBackdropClose(onClose)
  const narrow = useNarrow()
  const st = useSyncExternalStore(onTransferState, transferState)
  const teams = useSavedTeams(), tags = useArtTags(), alchemy = useSavedChars()
  const [mode, setMode] = useState<Mode>(() => (code0 !== undefined || transferState().got ? 'receive' : transferState().sent ? 'send' : narrow ? 'receive' : 'send'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState(code0 ? showCode(code0) : '')
  const [choice, setChoice] = useState<'merge' | 'replace'>('merge')
  const [sure, setSure] = useState(false)
  const [done, setDone] = useState<Counts | null>(null)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose }, [onClose])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])

  const mine = lib ? countsOf(lib, teams.length, tags.length, alchemy.length) : null
  const empty = !mine || Object.values(mine).every((n) => !n)
  const fail = (e: unknown) => setError(e instanceof TransferError ? failText(e.why, e.retry, t) : (e as Error).message)

  // ---- sending ----
  const sent = st.sent
  const send = async () => {
    if (!lib || busy) return
    setBusy(true); setError(null); setCopied(false)
    try {
      if (sent) void cancelBox(sent)
      const s = await sendBox(await makePayload(lib))
      setTransferState({ sent: { ...s, counts: mine! } })
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  // what the box said last, for the box it was asked about (a new code starts as waiting)
  const [box, setBox] = useState<{ id: string; state: 'waiting' | 'taken' | 'gone' } | null>(null)
  const boxState = box && box.id === sent?.id ? box.state : 'waiting'
  const live = !!sent && boxState === 'waiting' && now < sent.exp
  // the clock under the code, and a look at the box every few seconds while this window is open and the page seen
  useEffect(() => {
    if (!live || !sent) return
    const ask = () => boxStatus(sent).then((state) => setBox({ id: sent.id, state }), () => {})
    void ask()
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const look = setInterval(() => {
      if (document.visibilityState === 'visible') void ask()
    }, 4000)
    return () => { clearInterval(tick); clearInterval(look) }
  }, [live, sent])
  const cancel = async () => { if (!sent) return; await cancelBox(sent); setTransferState({ sent: undefined }) }

  // ---- receiving ----
  const got = st.got
  const receive = async (raw = typed) => {
    const c = normCode(raw)
    if (!c || busy) return
    setBusy(true); setError(null); setDone(null); setSure(false); setChoice('merge')
    try {
      const p = readPayload(await receiveBox(c))
      setTransferState({ got: p })
      setTyped('')
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  // a code from the address is taken once, when the window opens
  const auto = useRef<string | null>(null)
  const receiveRef = useRef(receive)
  useEffect(() => { receiveRef.current = receive })
  useEffect(() => {
    if (!code0 || auto.current === code0 || transferState().got) return
    auto.current = code0
    void receiveRef.current(code0)
  }, [code0])
  const apply = async () => {
    if (!got || busy) return
    if (choice === 'merge') { onMerge(got); return }
    // with something here to lose, a second click is the confirmation
    if (!sure && !empty) { setSure(true); return }
    setBusy(true); setError(null)
    try {
      await replaceAll(got, save)
      setDone(payloadCounts(got))
      setTransferState({ got: undefined })
    } catch (e) { fail(e) } finally { setBusy(false); setSure(false) }
  }
  const drop = () => { setTransferState({ got: undefined }); setSure(false) }

  const valid = !!normCode(typed)
  const sentAt = got ? new Date(got.at).toLocaleString(ru ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''

  let body: ReactNode
  if (mode === 'send') {
    body = (
      <div className="tr-pane">
        {!sent || boxState === 'gone' || (!live && boxState !== 'taken') ? (
          <>
            <p className="wiz-note">{t('Everything in Allogenes (characters, weapons, artifacts, builds, tags), the calculator\'s saved teams and Alchemy\'s characters go to the other device in one sealed package. The server keeps it 10 minutes at most and deletes it the moment the other device takes it.', 'Всё из Аллогенов (персонажи, оружие, артефакты, сборки, метки), сохранённые отряды калькулятора и персонажи Алхимии уедут на другое устройство одним запечатанным пакетом. Сервер держит его не больше 10 минут и удаляет, как только другое устройство его заберёт.')}</p>
            {mine && <CountChips c={mine} lang={lang} />}
            {sent && boxState !== 'taken' && <p className="tr-status gone">{t('The last code has expired.', 'Прошлый код истёк.')}</p>}
            <div className="tr-go">
              <button className="tr-big" disabled={!lib || busy || empty} onClick={() => void send()}>{busy ? t('Packing…', 'Упаковываю…') : t('Make a code', 'Получить код')}</button>
              {empty && lib && <small>{t('Nothing to send yet: the library is empty.', 'Пока нечего отправлять: библиотека пуста.')}</small>}
            </div>
          </>
        ) : (
          <>
            <div className={`tr-ticket${boxState === 'taken' ? ' taken' : ''}`}>
              <Qr text={transferLink(sent.code)} size={narrow ? 148 : 176} label={t('QR code with the link', 'QR-код со ссылкой')} />
              <div className="tr-ticket-text">
                <span className="tr-label">{t('Code', 'Код')}</span>
                <output className="tr-code" aria-live="polite">{showCode(sent.code)}</output>
                {boxState === 'taken'
                  ? <p className="tr-status ok">{t('Taken by the other device. The server copy is deleted.', 'Другое устройство забрало данные. С сервера они удалены.')}</p>
                  : <p className="tr-status">{t('Waiting for the other device', 'Ждём другое устройство')} · <span className="tr-clock">{mmss(sent.exp - now)}</span></p>}
                <CountChips c={sent.counts} lang={lang} />
              </div>
            </div>
            {boxState !== 'taken' && (
              <ul className="tr-ways">
                <li><Camera /><b>{t('Point the phone camera at the QR code', 'QR-код для камеры телефона')}</b><small>{t('The site opens there and takes the data by itself.', 'Там откроется сайт и сам заберёт данные.')}</small></li>
                <li><Keys /><b>{t('Or type the code there', 'Или код вручную на телефоне')}</b><small>{t('Allogenes → Transfer data → Receive here.', 'Аллогены → «Перенести данные» → «Получить сюда».')}</small></li>
              </ul>
            )}
          </>
        )}
      </div>
    )
  } else if (done) {
    body = (
      <div className="tr-pane">
        <p className="tr-status ok big">{t('Done: this device now has the other one\'s data.', 'Готово: на этом устройстве теперь данные с другого.')}</p>
        <CountChips c={done} lang={lang} />
      </div>
    )
  } else if (got) {
    body = (
      <div className="tr-pane">
        <p className="tr-status ok">{t(`Received (sent ${sentAt}). The server copy is deleted.`, `Получено (отправлено ${sentAt}). С сервера данные удалены.`)}</p>
        <CountChips c={payloadCounts(got)} lang={lang} />
        <div className="tr-choice" role="radiogroup" aria-label={t('What to do with it', 'Что с ними сделать')}>
          <button type="button" role="radio" aria-checked={choice === 'merge'} className={choice === 'merge' ? 'on' : ''} onClick={() => { setChoice('merge'); setSure(false) }}>
            <b>{t('Merge', 'Объединить')} <em>{t('recommended', 'рекомендуется')}</em></b>
            <span>{t('New items are added, upgraded ones updated, nothing here is lost.', 'Новое добавится, улучшенное обновится, здесь ничего не пропадёт.')}</span>
          </button>
          <button type="button" role="radio" aria-checked={choice === 'replace'} className={`danger${choice === 'replace' ? ' on' : ''}`} onClick={() => setChoice('replace')}>
            <b>{t('Replace', 'Заменить')}</b>
            {empty
              ? <span>{t('This device becomes an exact copy of the other. Nothing is here yet, so nothing is lost.', 'Здесь станет ровно как там. На этом устройстве пока пусто, так что ничего не пропадёт.')}</span>
              : <><span>{t('This device becomes an exact copy of the other. What is here now is deleted:', 'Здесь станет ровно как там. То, что сейчас на этом устройстве, будет удалено:')}</span>
                {mine && <CountChips c={mine} lang={lang} />}</>}
          </button>
        </div>
      </div>
    )
  } else {
    body = (
      <div className="tr-pane">
        <p className="wiz-note">{t('On the other device: Allogenes → Transfer data → Make a code. Then scan its QR code with this device\'s camera, or type the code here.', 'На другом устройстве: Аллогены → «Перенести данные» → «Получить код». Потом отсканировать его QR-код камерой этого устройства или ввести код здесь.')}</p>
        <form className="tr-enter" onSubmit={(e) => { e.preventDefault(); void receive() }}>
          <input className="tr-code-input" value={typed} onChange={(e) => { setTyped(tidyCode(e.target.value)); setError(null) }} placeholder="XXXX-XXXX" aria-label={t('Code', 'Код')}
            autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} inputMode="text" maxLength={12} autoFocus={!code0} />
          <button className="tr-big" type="submit" disabled={!valid || busy || !lib}>{busy ? t('Receiving…', 'Получаю…') : t('Receive', 'Получить')}</button>
        </form>
      </div>
    )
  }

  return createPortal(
    <div className="import-dialog" role="dialog" aria-modal="true" aria-label={t('Transfer data', 'Перенос данных')} {...backdrop}>
      <div className="import-box transfer">
        <h3>{t('Transfer data', 'Перенос данных')}</h3>
        <div className="tr-mode" role="tablist" aria-label={t('Direction', 'Направление')}>
          <button type="button" role="tab" aria-selected={mode === 'send'} className={mode === 'send' ? 'on' : ''} onClick={() => { setMode('send'); setError(null) }}><Arrow up />{narrow ? t('Send', 'Отправить') : t('Send from here', 'Отправить отсюда')}</button>
          <button type="button" role="tab" aria-selected={mode === 'receive'} className={mode === 'receive' ? 'on' : ''} onClick={() => { setMode('receive'); setError(null) }}><Arrow />{narrow ? t('Receive', 'Получить') : t('Receive here', 'Получить сюда')}</button>
        </div>
        {body}
        {error && <p className="warn tr-error" role="alert">{error}</p>}
        <div className="import-actions">
          {mode === 'send' && sent && live && <button className="ghost" onClick={async () => { await navigator.clipboard.writeText(transferLink(sent.code)); setCopied(true) }}>{copied ? t('Link copied', 'Ссылка скопирована') : t('Copy the link', 'Скопировать ссылку')}</button>}
          {mode === 'send' && sent && live && <button className="ghost danger" onClick={() => void cancel()}>{t('Cancel the code', 'Отменить код')}</button>}
          {mode === 'send' && sent && boxState === 'taken' && <button className="ghost" disabled={busy} onClick={() => void send()}>{t('Send again', 'Отправить ещё раз')}</button>}
          {mode === 'receive' && got && !done && <button className="ghost" onClick={drop}>{t('Discard', 'Не нужно')}</button>}
          <span className="bar-gap" />
          {mode === 'receive' && got && !done
            ? <button className={choice === 'replace' ? 'danger-fill' : ''} disabled={busy || !lib} onClick={() => void apply()}>
                {choice === 'merge' ? t('Merge…', 'Объединить…') : sure && !empty ? t('Delete what is here and replace?', 'Удалить здешнее и заменить?') : t('Replace', 'Заменить')}</button>
            : <button className="ghost" onClick={onClose}>{t('Close', 'Закрыть')}</button>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
