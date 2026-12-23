import type { CrewPlan, CrewStep } from '../types'

// Plans are read off the calls Claude already makes, so they cost no tokens of their own.
type Raw = Record<string, unknown>
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export const APP_STEPS = 'mcp__ccd_turn__update_plan'
export const BAR_TOOL = 'mcp__plan-progress__plan_progress'
export const isPlanTool = (tool: string) => tool === APP_STEPS || tool === BAR_TOOL || tool === 'TodoWrite'

const statusOf = (v: unknown): CrewStep['status'] => (v === 'completed' || v === 'done' ? 'done' : v === 'in_progress' || v === 'active' ? 'active' : v === 'failed' ? 'failed' : 'open')

function settle(plan: CrewPlan): CrewPlan {
  if (plan.steps.length && plan.steps.every(s => s.status === 'done')) return { ...plan, state: 'done' }
  if (plan.steps.some(s => s.status === 'failed')) return { ...plan, state: 'error' }
  return plan.state === 'done' || plan.state === 'error' ? { ...plan, state: 'running' } : plan
}
function startNext(steps: CrewStep[]): CrewStep[] {
  if (steps.some(s => s.status === 'active')) return steps
  const at = steps.findIndex(s => s.status === 'open')
  return steps.map((s, i) => (i === at ? { ...s, status: 'active' } : s))
}
const advance = (steps: CrewStep[]) => startNext(steps.map(s => (s.status === 'active' ? { ...s, status: 'done' as const } : s)))

function fromSteps(input: Raw, prev: CrewPlan | undefined, key: 'items' | 'todos'): CrewPlan | undefined {
  const items = list(input[key]) as Raw[]
  let steps = prev?.steps ?? []
  if (items.length) steps = items.map(i => ({ title: text(i.content), stage: '', status: statusOf(i.status) })).filter(s => s.title)
  if (!steps.length) return undefined
  if (input.advance === true) steps = advance(steps)
  const done = new Set(list(input.done))
  if (done.size) steps = steps.map((s, i) => (done.has(i + 1) ? { ...s, status: 'done' } : s))
  if (typeof input.start === 'number') steps = steps.map((s, i) => (i + 1 === input.start ? { ...s, status: 'active' } : s.status === 'active' ? { ...s, status: 'open' } : s))
  return settle({ id: 'schritte', source: 'app', title: 'Schritte', steps, state: 'running', note: '', endedAt: 0 })
}

function fromBar(input: Raw, prev: CrewPlan | undefined): CrewPlan | undefined {
  const id = text(input.id)
  if (!id) return undefined
  const was = new Map((prev?.steps ?? []).map(s => [s.title.toLowerCase(), s.status]))
  const read = (stage: string) => (raw: unknown): CrewStep => {
    const step = (typeof raw === 'string' ? { title: raw } : raw ?? {}) as Raw
    const title = text(step.title)
    return { title, stage, status: step.status === undefined ? (was.get(title.toLowerCase()) === 'done' ? 'done' : 'open') : statusOf(step.status) }
  }
  const stages = list(input.stages) as Raw[]
  let steps = stages.length ? stages.flatMap(s => list(s.steps).map(read(text(s.name)))) : list(input.steps).length ? list(input.steps).map(read('')) : prev?.steps ?? []
  steps = steps.filter(s => s.title)
  if (!steps.length) return undefined
  for (const name of list(input.done).map(text)) steps = steps.map(s => (same(s.title, name) ? { ...s, status: 'done' } : s))
  if (input.next === true) steps = advance(steps)
  const active = text(input.active)
  if (active) steps = steps.map(s => (same(s.title, active) ? { ...s, status: 'active' } : s.status === 'active' ? { ...s, status: 'open' } : s))
  const failed = text(input.failed)
  if (failed) steps = steps.map(s => (same(s.title, failed) ? { ...s, status: 'failed' } : s))
  if (input.state === 'done') steps = steps.map(s => ({ ...s, status: 'done' }))
  else if (!failed) steps = startNext(steps)
  const plan = settle({ id: `balken:${id}`, source: 'bar', title: text(input.title) || prev?.title || id, steps, state: 'running', note: text(input.note), endedAt: 0 })
  return input.state === 'needs_input' ? { ...plan, state: 'asks' } : input.state === 'error' ? { ...plan, state: 'error' } : plan
}

/** The plans after one call of a plan tool. */
export function planned(before: CrewPlan[], tool: string, input: Raw, now: number): CrewPlan[] {
  const id = tool === BAR_TOOL ? `balken:${text(input.id)}` : 'schritte'
  const prev = before.find(p => p.id === id)
  const next = tool === BAR_TOOL ? fromBar(input, prev) : fromSteps(input, prev, tool === APP_STEPS ? 'items' : 'todos')
  if (!next) return before
  const kept = { ...next, endedAt: next.state === 'done' ? (prev?.state === 'done' && prev.endedAt) || now : 0 }
  return prev ? before.map(p => (p.id === id ? kept : p)) : [...before, kept].slice(-4)
}

/** The app checks the last step off when a turn ends well; so do we. */
export function turnEnded(before: CrewPlan[], isAnswer: boolean, now: number): CrewPlan[] {
  return before.map(p => {
    // Nothing touched it in this turn, so nothing of it was done either.
    if (p.isOld) return p.endedAt ? p : { ...p, endedAt: now }
    if (p.source !== 'app' || !isAnswer || p.state === 'done') return p
    const steps = p.steps.map(s => (s.status === 'active' ? { ...s, status: 'done' as const } : s))
    const next = settle({ ...p, steps })
    return { ...next, endedAt: next.state === 'done' ? now : 0 }
  })
}

/** A typed prompt means something new: a plan still open is old until a call takes it up again. */
export const aged = (before: CrewPlan[]): CrewPlan[] => before.map(p => (p.source === 'app' && !p.endedAt ? { ...p, isOld: true } : p))

export const PLAN_LINGER_MS = 30_000
/** Finished plans go after a moment; one left open is only put away, for a short call names no steps. */
export const stillShown = (plans: CrewPlan[], now: number): CrewPlan[] =>
  plans.flatMap(p => (!p.endedAt || p.isAway || now - p.endedAt < PLAN_LINGER_MS ? [p] : p.isOld ? [{ ...p, isAway: true }] : []))

export function percentOf(p: CrewPlan): number {
  if (!p.steps.length) return 0
  const points = p.steps.reduce((sum, s) => sum + (s.status === 'done' ? 1 : s.status === 'active' ? 0.4 : 0), 0)
  return Math.round((points / p.steps.length) * 100)
}
