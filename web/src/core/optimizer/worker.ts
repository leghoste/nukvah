/// <reference lib="webworker" />
// A search worker: compiles the job's scenario and runs its share of the work units, reporting its list as it goes
// and taking the best K-th value the others found between units.
import { runShare, type Job, type JobResult } from './job'
import { simulate, type Rotation } from '../engine/rotation'
import type { TeamCtx } from '../engine/types'

// (or a batch of whole-team evaluations: the team's damage over the frozen rotation for each candidate team)
type In = { type: 'start'; job: Job; w: number; W: number; threshold?: number } | { type: 'threshold'; value: number }
  | { type: 'eval'; teams: TeamCtx[]; rotation: Rotation }
export type Out = { type: 'progress'; r: JobResult } | { type: 'done'; r: JobResult } | { type: 'error'; message: string }
  | { type: 'evals'; totals: number[]; by: number[][] }

let threshold = -Infinity
// (an error outside the search's own try: report it as a message, the page's onerror gets no text from a module worker)
self.addEventListener('unhandledrejection', (e) => post({ type: 'error', message: String((e as PromiseRejectionEvent).reason?.stack ?? (e as PromiseRejectionEvent).reason) }))
self.addEventListener('error', (e) => post({ type: 'error', message: `${(e as ErrorEvent).message} ${(e as ErrorEvent).filename}:${(e as ErrorEvent).lineno}` }))
const post = (m: Out) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)
// a pause that lets queued messages in without the 4 ms clamp of setTimeout
const channel = new MessageChannel()
const pause = () => new Promise<void>((resolve) => { channel.port1.onmessage = () => resolve(); channel.port2.postMessage(0) })

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data
  if (m.type === 'threshold') { threshold = Math.max(threshold, m.value); return }
  if (m.type === 'eval') {
    try {
      const sims = m.teams.map((t) => simulate(t, m.rotation))
      post({ type: 'evals', totals: sims.map((x) => x.total), by: sims.map((x) => x.byMember) })
    } catch (err) { post({ type: 'error', message: err instanceof Error ? err.message : String(err) }) }
    return
  }
  threshold = Math.max(threshold, m.threshold ?? -Infinity)
  try {
    const r = await runShare(m.job, m.w, m.W, () => threshold, pause, (p) => post({ type: 'progress', r: p }))
    post({ type: 'done', r })
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? `${err.message}
${err.stack ?? ''}` : String(err) })
  }
}
