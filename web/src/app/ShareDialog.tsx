// "Share" in the calculator (Max, 6 Dec 2026): a picture of the team's card (app/shareCard.ts) or the short link.
// The picture shows here first, then goes to a file, the clipboard, or the phone's share sheet.
import { useEffect, useState } from 'react'
import type { Lang } from '../core/engine/types'
import { useBackdropClose } from './backdrop'
import { copyPending } from './shortLink'
import { cardBlob, renderCard, type CardInput } from './shareCard'
import './share.css'

type Step = 'choose' | 'link' | 'image'

export function ShareDialog({ lang, narrow, link, card, fileName, onClose }: {
  lang: Lang
  narrow: boolean
  /** this team's short link (the full one when the site's Worker does not answer: `short` false) */
  link: () => Promise<{ url: string; short: boolean }>
  /** the card's data for a QR code with this link; null while the team has no rotation computed */
  card: ((link?: string) => CardInput) | null
  fileName: string
  onClose: () => void
}) {
  const t = (en: string, ru: string) => (lang === 'ru' ? ru : en)
  const [step, setStep] = useState<Step>('choose')
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState<'link' | 'image' | null>(null)
  const [png, setPng] = useState<{ blob: Blob; src: string; qr: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const backdrop = useBackdropClose(onClose)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])
  useEffect(() => () => { if (png) URL.revokeObjectURL(png.src) }, [png])
  const flash = (what: 'link' | 'image') => { setCopied(what); setTimeout(() => setCopied(null), 1800) }

  const shareLink = async () => {
    const pending = link().then((l) => l.url)
    // phones: the system's share sheet (messengers, copy); a computer copies the link
    if (narrow && navigator.share) {
      const u = await pending
      try { await navigator.share({ title: document.title, url: u }); onClose() } catch { setUrl(u); setStep('link') }
      return
    }
    setStep('link')
    try { await copyPending(pending); flash('link') } catch { /* shown below to copy by hand */ }
    setUrl(await pending)
  }

  const makeImage = async () => {
    if (!card) return
    setStep('image')
    setFailed(false)
    try {
      const l = await link()
      const canvas = await renderCard(card(l.short ? l.url : undefined))
      const blob = await cardBlob(canvas)
      setPng({ blob, src: URL.createObjectURL(blob), qr: l.short })
    } catch { setFailed(true) }
  }

  const file = () => new File([png!.blob], fileName, { type: 'image/png' })
  const canShareFile = !!png && narrow && !!navigator.canShare?.({ files: [file()] })
  const canCopyImage = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
  const download = () => {
    const a = document.createElement('a')
    a.href = png!.src
    a.download = fileName
    a.click()
  }

  return (
    <div className="import-dialog share-dialog" role="dialog" aria-modal="true" aria-label={t('Share', 'Поделиться')} {...backdrop}>
      <div className={`import-box share-box${step === 'image' ? ' wide' : ''}`}>
        <h3>{t('Share', 'Поделиться')}</h3>
        {step === 'choose' && (
          <div className="first-choices">
            <button className="share-image" disabled={!card} onClick={makeImage}>
              <b>{t('Picture', 'Картинка')}</b>
              <small>{card
                ? t('PNG: damage and DPS, the team’s builds, the damage chart, the rotation and a QR code that opens the team here.', 'PNG: урон и DPS, сборки отряда, график урона, ротация и QR-код, открывающий отряд здесь.')
                : t('Available once the team has a computed rotation.', 'Доступна, когда у отряда посчитана ротация.')}</small>
            </button>
            <button className="share-link" onClick={shareLink}>
              <b>{t('Link', 'Ссылка')}</b>
              <small>{t('A short link to this team with its rotation and stats.', 'Короткая ссылка на этот отряд с ротацией и статами.')}</small>
            </button>
          </div>
        )}
        {step === 'link' && (
          <div className="share-linkbox">
            <input type="text" readOnly value={url} placeholder={t('Making the link…', 'Ссылка готовится…')} onFocus={(e) => e.currentTarget.select()} aria-label={t('Link', 'Ссылка')} />
            <button disabled={!url} onClick={async () => { await navigator.clipboard.writeText(url); flash('link') }}>{copied === 'link' ? t('Copied', 'Скопировано') : t('Copy', 'Копировать')}</button>
          </div>
        )}
        {step === 'image' && (
          <>
            <div className="share-preview">
              {png ? <img src={png.src} alt={t('The team’s card', 'Карточка отряда')} />
                : failed ? <p className="warn">{t('The picture could not be made.', 'Картинку не удалось сделать.')}</p>
                  : <p className="share-wait">{t('Drawing the picture…', 'Картинка рисуется…')}</p>}
            </div>
            {png && !png.qr && <p className="hint-line">{t('No QR code: the short link could not be made (no connection to the server).', 'Без QR-кода: короткую ссылку не удалось сделать (нет связи с сервером).')}</p>}
            <div className="import-actions">
              <button disabled={!png} onClick={download}>{t('Download PNG', 'Скачать PNG')}</button>
              {canCopyImage && !narrow && (
                <button className="ghost" disabled={!png} onClick={async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png!.blob })]); flash('image') } catch { /* the browser refused */ } }}>
                  {copied === 'image' ? t('Copied', 'Скопировано') : t('Copy', 'Копировать')}
                </button>
              )}
              {canShareFile && <button className="ghost" onClick={() => navigator.share({ files: [file()], title: document.title }).catch(() => {})}>{t('Send…', 'Отправить…')}</button>}
              {failed && <button className="ghost" onClick={makeImage}>{t('Try again', 'Ещё раз')}</button>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
