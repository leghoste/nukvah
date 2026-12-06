// The optimizer's driver on the page: a pool of workers (hardware threads - 1) each running every W-th work unit of the
// job. Their lists are merged as they report; the merged K-th value goes back to all, so each prunes with the best
// any of them found. A new job or cancel() ends the workers (they are made again, not asked to stop).
import type { Job, JobResult } from './job'
import type { Rotation } from '../engine/rotation'
import type { TeamCtx } from '../engine/types'
import type { Build } from './search'
import type { Out } from './worker'

export interface RunProgress {
  builds: Build[]
  /** units finished, out of all */
  done: number
  units: number
  evals: number
  ms: number
}

export interface RunFinal extends RunProgress {
  status: 'proved' | 'timeout'
  /** timeout: at most this much better (fraction) could be among the units not finished */
  gap?: number
}

export interface RunHandle { done: Promise<RunFinal>; cancel: () => void }

export function workerCount() {
  const n = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 2 : 2
  return Math.max(1, Math.min(16, n - 1))
}

export function mergeBuilds(lists: Build[][], top: number): Build[] {
  const seen = new Set<string>()
  const all: Build[] = []
  for (const l of lists) for (const b of l) { const k = `${b.weapon ?? ''}|${b.ids.join('|')}`; if (!seen.has(k)) { seen.add(k); all.push(b) } }
  return all.sort((a, b) => b.value - a.value).slice(0, top)
}

export function runJob(job0: Job, onProgress: (p: RunProgress) => void, W = workerCount()): RunHandle {
  const t0 = performance.now()
  // one deadline for all workers, counted from now (their compiling included)
  const job: Job = job0.budgetMs !== undefined ? { ...job0, deadline: Date.now() + job0.budgetMs, budgetMs: undefined } : job0
  const top = job.top ?? 10
  const workers: Worker[] = []
  const last: (JobResult | undefined)[] = new Array(W)
  const finished: boolean[] = new Array(W).fill(false)
  let cancelled = false
  let sentKth = -Infinity
  const snapshot = (): RunProgress => {
    const rs = last.filter((r): r is JobResult => !!r)
    return {
      builds: mergeBuilds(rs.map((r) => r.builds), top),
      done: rs.reduce((a, r) => a + r.done, 0),
      units: rs.reduce((a, r) => a + r.units, 0),
      evals: rs.reduce((a, r) => a + r.evals, 0),
      ms: performance.now() - t0,
    }
  }
  const done = new Promise<RunFinal>((resolve, reject) => {
    // a worker that fails before it says anything (its scripts did not load: many at once on a slow connection, or the
    // browser short of memory) is started again, twice at most; one that fails later ends the run
    const tries: number[] = new Array(W).fill(0)
    const start = (w: number) => {
      const wk = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      workers[w] = wk
      let heard = false
      wk.onmessage = (e: MessageEvent<Out>) => {
        if (cancelled) return
        heard = true
        const m = e.data
        if (m.type === 'error') { cancel(); reject(new Error(m.message)); return }
        if (m.type === 'evals') return
        last[w] = m.r
        const snap = snapshot()
        if (snap.builds.length >= top) {
          const kth = snap.builds[snap.builds.length - 1].value
          if (kth > sentKth) { sentKth = kth; for (const x of workers) x?.postMessage({ type: 'threshold', value: kth }) }
        }
        if (m.type === 'done') {
          finished[w] = true
          if (finished.every(Boolean)) {
            const rs = last as JobResult[]
            const timeout = rs.some((r) => r.status === 'timeout')
            const open = Math.max(...rs.map((r) => r.openBound ?? -Infinity))
            const best = snap.builds[0]?.value
            for (const x of workers) x?.terminate()
            resolve({ ...snap, status: timeout ? 'timeout' : 'proved', gap: timeout && best ? Math.max(0, open / best - 1) : undefined })
            return
          }
        }
        onProgress(snap)
      }
      wk.onerror = (e) => {
        if (cancelled) return
        if (!heard && tries[w] < 2) { tries[w]++; wk.terminate(); setTimeout(() => { if (!cancelled) start(w) }, 300 * tries[w]); return }
        cancel()
        reject(new Error(e.message || 'optimizer worker failed'))
      }
      wk.postMessage({ type: 'start', job, w, W, threshold: sentKth })
    }
    for (let w = 0; w < W; w++) start(w)
  })
  const cancel = () => { cancelled = true; for (const x of workers) x?.terminate() }
  return { done, cancel }
}

/** whole teams' damage over one frozen rotation, the teams dealt out to workers (the whole-team search's exact check of
 * its candidate combinations: simulate() as the calculator runs it). Results in the teams' order. */
export function runEvals(teams: TeamCtx[], rotation: Rotation, W = workerCount()): { done: Promise<{ totals: number[]; by: number[][] }>; cancel: () => void } {
  const n = Math.max(1, Math.min(W, teams.length))
  const workers: Worker[] = []
  let cancelled = false
  const cancel = () => { cancelled = true; for (const x of workers) x?.terminate() }
  const done = new Promise<{ totals: number[]; by: number[][] }>((resolve, reject) => {
    if (!teams.length) { resolve({ totals: [], by: [] }); return }
    const totals: number[] = new Array(teams.length), by: number[][] = new Array(teams.length)
    let left = n
    const tries: number[] = new Array(n).fill(0)
    const start = (w: number) => {
      const idx = teams.map((_, i) => i).filter((i) => i % n === w)
      const wk = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      workers[w] = wk
      wk.onmessage = (e: MessageEvent<Out>) => {
        if (cancelled) return
        const m = e.data
        if (m.type === 'error') { cancel(); reject(new Error(m.message)); return }
        if (m.type !== 'evals') return
        idx.forEach((i, k) => { totals[i] = m.totals[k]; by[i] = m.by[k] })
        wk.terminate()
        if (--left === 0) resolve({ totals, by })
      }
      wk.onerror = (e) => {
        if (cancelled) return
        if (tries[w] < 2) { tries[w]++; wk.terminate(); setTimeout(() => { if (!cancelled) start(w) }, 300 * tries[w]); return }
        cancel()
        reject(new Error(e.message || 'optimizer worker failed'))
      }
      wk.postMessage({ type: 'eval', teams: idx.map((i) => teams[i]), rotation })
    }
    for (let w = 0; w < n; w++) start(w)
  })
  return { done, cancel }
}
