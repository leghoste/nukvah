// The interface tour has to follow the site (Max, 5 Dec 2026: layout changes and new features update it too, see
// docs/TOUR.md). These checks catch what a code change can break without anyone noticing: a step pointing at a class
// no component renders any more, a step without one of its languages, a section left without steps for one layout,
// and wording that addresses the reader (the site's texts are neutral).
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { TOUR_STEPS } from './tourSteps'

const SRC = join(__dirname, '..')
const TOUR_FILES = new Set(['app/tourSteps.ts', 'app/tourSteps.test.ts', 'app/Tour.tsx', 'app/tourState.ts'])

/** every component and module of the site, without the tour's own files and the tests */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (name !== 'data') sources(p, out); continue }
    const rel = relative(SRC, p).replace(/\\/g, '/')
    if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !TOUR_FILES.has(rel)) out.push(readFileSync(p, 'utf8'))
  }
  return out
}
const CODE = sources(SRC).join('\n')

/** the class names a selector needs on the page */
const classesOf = (selector: string) => [...selector.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1])
const rendered = (cls: string) => new RegExp(`(?<![\\w-])${cls.replace(/[-]/g, '\\-')}(?![\\w-])`).test(CODE)

const steps = Object.entries(TOUR_STEPS).flatMap(([page, list]) => list.map((s, i) => ({ page, i, s })))

describe('interface tour', () => {
  it('points only at classes the site still renders', () => {
    const missing: string[] = []
    for (const { page, i, s } of steps) {
      const selectors = [...s.at, ...(s.scope ? [s.scope] : []), ...(s.go?.click ? [s.go.click] : [])]
      for (const cls of selectors.flatMap(classesOf)) if (!rendered(cls)) missing.push(`${page} #${i + 1} «${s.title.ru}»: .${cls}`)
    }
    expect(missing, 'a tour step points at a class no component renders: update web/src/app/tourSteps.ts (docs/TOUR.md)').toEqual([])
  })

  it('has every text in Russian and English', () => {
    for (const { page, i, s } of steps) {
      for (const t of [s.title, s.text, ...(s.go ? [s.go.label] : [])]) {
        expect(t.ru.trim(), `${page} #${i + 1}`).not.toBe('')
        expect(t.en.trim(), `${page} #${i + 1}`).not.toBe('')
        expect(/[А-Яа-яЁё]/.test(t.ru), `${page} #${i + 1} Russian text without Cyrillic: ${t.ru}`).toBe(true)
        expect(/[А-Яа-яЁё]/.test(t.en), `${page} #${i + 1} English text has Cyrillic: ${t.en}`).toBe(false)
      }
    }
  })

  it('gives every section steps on a computer and on a phone', () => {
    for (const [page, list] of Object.entries(TOUR_STEPS)) {
      expect(list.some((s) => s.only !== 'narrow'), `${page}: no step for the computer layout`).toBe(true)
      expect(list.some((s) => s.only !== 'wide'), `${page}: no step for the phone layout`).toBe(true)
    }
  })

  it('does not address the reader', () => {
    // (neutral wording, Max 5 Dec 2026: no ty-forms, no "you", no forms with a gender)
    const personal = /(?<!\p{L})(ты|тебя|тебе|тобой|твой|твоя|твоё|твое|твои|твоих|твоим|твоей|сам|сама|you|your|yours|yourself)(?!\p{L})/iu
    for (const { page, i, s } of steps) {
      for (const t of [s.title, s.text, ...(s.go ? [s.go.label] : [])]) {
        expect(personal.test(t.ru), `${page} #${i + 1}: ${t.ru}`).toBe(false)
        expect(personal.test(t.en), `${page} #${i + 1}: ${t.en}`).toBe(false)
      }
    }
  })
})
