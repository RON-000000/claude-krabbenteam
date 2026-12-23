import type { AgentInfo } from 'claude-code'

import type { CrewMember } from '../types'
import type { HatId, Pose } from './figure'

/** How long a finished agent stays on show, and how many rows there are. */
export const LINGER_MS = 12_000
export const MAX_ROWS = 5

const LIVE = new Set(['pending', 'running', 'waiting'])

export function poseOf(status: string, tool: string | undefined): Pose {
  if (status === 'completed' || status === 'idle') return 'ziel'
  if (status === 'failed' || status === 'killed') return 'fehler'
  if (status === 'waiting' || status === 'pending') return 'warten'
  if (tool === undefined) return 'denken'
  if (/^(Read|Grep|Glob|WebSearch|WebFetch|LSP|ToolSearch)$/.test(tool)) return 'suchen'
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'bauen'
  return 'laufen'
}

export function hatOf(type: string, option: string): HatId {
  if (option === 'keine') return 'keiner'
  if (option === 'samichlaus') return 'samichlaus'
  if (/explore|search|research|such/i.test(type)) return 'zauberer'
  if (/plan|architect/i.test(type)) return 'krone'
  if (/review|audit|quality|check/i.test(type)) return 'kopfhoerer'
  return /general|claude|fork/i.test(type) ? 'helm' : 'keiner'
}

export function modelName(id: string | undefined): string {
  const found = /(fable|opus|sonnet|haiku)/i.exec(id ?? '')?.[1]
  return found ? found[0]?.toUpperCase() + found.slice(1).toLowerCase() : ''
}

export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The next crew: every live agent, and those that ended while on show, for a moment. */
export function nextCrew(before: CrewMember[], agents: readonly AgentInfo[], tools: ReadonlyMap<string, string>, now: number): CrewMember[] {
  const known = new Map(before.map(m => [m.id, m]))
  const out: CrewMember[] = []
  for (const a of agents) {
    if (a.kind !== 'local_agent') continue
    const was = known.get(a.id)
    const isLive = LIVE.has(a.status)
    if (!isLive && !was) continue
    const endedAt = isLive ? 0 : was?.endedAt || now
    if (endedAt && now - endedAt > LINGER_MS) continue
    out.push({
      id: a.id, task: a.description, type: a.type, model: modelName(a.model), pose: poseOf(a.status, tools.get(a.id)), endedAt,
      seconds: endedAt && was?.endedAt ? was.seconds : Math.max(0, Math.round((now - a.startTime) / 1000)),
    })
  }
  return out
}
