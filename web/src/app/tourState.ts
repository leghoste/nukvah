// The interface tour (Max, 5 Dec 2026): on the first visit the site asks whether to show it; then, on each section that
// has one, dashed frames go round the main controls one by one, each with a line on what it is and a button to use it
// at once. Taps anywhere else move on (so a few taps skip it all; there is no skip button), arrows in a corner go back
// and forth, and "Help" in the footer starts it over. Kept on this device only (localStorage), like the language.
import { useEffect, useState } from 'react'

/** the sections with their own tour (app/tourSteps.ts) */
export type TourPage = 'calc' | 'alchemy' | 'library' | 'atlas'

type Saved = {
  /** the first-visit question was answered */
  asked?: boolean
  /** the tour is on (answered yes, or started again from the footer) */
  on?: boolean
  /** each section's next step; at its step count or beyond, that section's tour is over */
  at?: Partial<Record<TourPage, number>>
}

const KEY = 'tour'
const EVENT = 'nukvah-tour'
/** "Help" in the footer: the sections' tours start from their first step */
export const RESTART_EVENT = 'nukvah-tour-restart'

export function readTour(): Saved {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved } catch { return {} }
}

function write(s: Saved) {
  localStorage.setItem(KEY, JSON.stringify(s))
  dispatchEvent(new Event(EVENT))
}

/** the answer to the first-visit question */
export const answerTour = (on: boolean) => write({ asked: true, on, at: {} })
/** "Help" in the footer: every section's tour from its first step. The mark in this tab's session tells the calculator,
 * when it opens next, that the tour starts there (an empty team gets the default one: App.tsx) */
export const TOUR_FRESH = 'tourFresh'
export const restartTour = () => {
  write({ asked: true, on: true, at: {} })
  sessionStorage.setItem(TOUR_FRESH, '1')
  dispatchEvent(new Event(RESTART_EVENT))
}
/** where this section's tour stands (the step to show next) */
export const setTourAt = (page: TourPage, step: number) => { const s = readTour(); write({ ...s, at: { ...s.at, [page]: step } }) }

/** the tour's state, redrawn when it changes here or in another tab */
export function useTourState(): Saved {
  const [s, setS] = useState(readTour)
  useEffect(() => {
    const on = () => setS(readTour())
    const storage = (e: StorageEvent) => { if (e.key === KEY) on() }
    addEventListener(EVENT, on)
    addEventListener('storage', storage)
    return () => { removeEventListener(EVENT, on); removeEventListener('storage', storage) }
  }, [])
  return s
}

/** the section a route belongs to, for its tour (null: a section without one) */
export function tourPageOf(current: string): TourPage | null {
  return current === 'calc' || current === 'alchemy' || current === 'library' || current === 'atlas' ? current : null
}
