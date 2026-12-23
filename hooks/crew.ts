import type { AgentInfo } from 'claude-code'

import type { CrewMember } from '../types'
import { castFor, chance, toneFor } from './characters'
import type { Pose } from './figure'
import type { Moment } from './moment'

/** How long a finished agent stays on show, and how many rows there are. */
export const LINGER_MS = 12_000
export const MAX_ROWS = 5

const LIVE = new Set(['pending', 'running', 'waiting'])

/** What a tool call looks like from outside. */
export function poseOfTool(tool: string, command = ''): Pose {
  if (/^(Read|NotebookRead)$/.test(tool)) return 'lesen'
  if (/^(Grep|Glob|LSP|ToolSearch)$/.test(tool)) return 'suchen'
  if (/^(WebSearch|WebFetch)$/.test(tool) || /browser|chrome|navigate/i.test(tool)) return 'web'
  if (/^(Write|NotebookEdit)$/.test(tool)) return 'schreiben'
  if (/^(Edit|MultiEdit)$/.test(tool)) return 'bauen'
  if (/^(Agent|Task|SendMessage|Workflow)$/.test(tool)) return 'reden'
  if (/^(TodoWrite|TaskCreate|TaskUpdate|ExitPlanMode|EnterPlanMode)$/.test(tool) || /plan/i.test(tool)) return 'planen'
  if (/^(Bash|PowerShell)$/.test(tool)) {
    if (/\b(test|tests|vitest|jest|pytest|playwright|lint|tsc|typecheck)\b/.test(command)) return 'testen'
    if (/\bgit (commit|push|add|merge|tag)\b|\b(install|build|deploy|publish)\b/.test(command)) return 'packen'
    if (/^\s*(rg|grep|find|ls|fd)\b/.test(command)) return 'suchen'
    if (/^\s*(cat|head|tail|sed -n)\b/.test(command)) return 'lesen'
    if (/^\s*(curl|wget)\b/.test(command)) return 'web'
    return 'laufen'
  }
  return /^(Skill|mcp__)/.test(tool) ? 'zaubern' : 'laufen'
}

const short = (s: string, n = 48) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t }
const nameOf = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path

/** What a call is about, in a few words to stand behind its pose: a file, a search, a page, a command's own description. */
export function detailOf(input: Record<string, unknown>): string {
  const of = (key: string) => (typeof input[key] === 'string' ? (input[key] as string).trim() : '')
  const path = of('file_path') || of('notebook_path')
  if (path) return short(nameOf(path))
  if (of('url')) {
    try {
      return short(new URL(of('url')).hostname.replace(/^www\./, ''))
    } catch {
      return ''
    }
  }
  if (of('pattern') || of('query')) return short(`«${of('pattern') || of('query')}»`)
  if (of('description')) return short(of('description'))
  return short(of('command') || of('skill'), 40)
}

export type Doing = { pose: Pose; detail: string }

export function poseOf(status: string, doing: Pose | undefined, id: string, m: Pick<Moment, 'hour' | 'isNight'>): Pose {
  if (status === 'completed' || status === 'idle') return (['ziel', 'pokal', 'konfetti'] as const)[Math.floor(chance(id + 'end') * 3)] ?? 'ziel'
  if (status === 'failed') return 'fehler'
  if (status === 'killed') return 'aufgeben'
  if (status === 'waiting' || status === 'pending') return m.isNight ? 'schlafen' : m.hour === 'morgen' ? 'kaffee' : 'warten'
  return doing ?? 'denken'
}

export function modelName(id: string | undefined): string {
  const found = /(fable|opus|sonnet|haiku)/i.exec(id ?? '')?.[1]
  return found ? found.slice(0, 1).toUpperCase() + found.slice(1).toLowerCase() : ''
}

export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A workflow's agent: `$.agent.list()` leaves these out, so they are kept here from their spawn on. */
export type Hand = { info: AgentInfo; seenAt: number; calls: number; endedAt: number }
/** So long may an agent be silent between two calls. Some end unannounced: stalled, stopped, or run elsewhere. */
export const SILENT_MS = 5 * 60_000

export function handOf(id: string, e: { description: string; subagentType: string; workflow?: { agentIndex: number } }, model: string, now: number): Hand {
  const description = short(e.description, 80) || `Agent ${e.workflow?.agentIndex ?? ''}`.trim()
  return { info: { id, description, type: e.subagentType, status: 'running', kind: 'local_agent', startTime: now, model } as AgentInfo, seenAt: now, calls: 0, endedAt: 0 }
}

/** The listed agents and a workflow's own. Ended ones are dropped here once their moment is over. */
export function withHands(listed: readonly AgentInfo[], hands: Map<string, Hand>, now: number): AgentInfo[] {
  const known = new Set(listed.map(a => a.id))
  const out = [...listed]
  for (const [id, h] of hands) {
    if (h.endedAt && now - h.endedAt > 2 * LINGER_MS) hands.delete(id)
    else if (!known.has(id) && (h.endedAt || h.calls || now - h.seenAt < SILENT_MS)) out.push(h.info)
  }
  return out
}

/** Failed and running agents first, finished ones last: there are only a few rows. */
const rank = (m: CrewMember) => (!m.endedAt ? 1 : m.pose === 'fehler' ? 0 : 2)

/** The next crew: every live agent, and those that ended while on show, for a moment. Who and which color are kept from the first beat on. */
export function nextCrew(before: CrewMember[], agents: readonly AgentInfo[], doing: ReadonlyMap<string, Doing>, now: number, m: Moment, dice = 0): CrewMember[] {
  const known = new Map(before.map(x => [x.id, x]))
  const names = new Set(before.map(x => x.character))
  const tones = new Set(before.map(x => x.tone))
  const out: CrewMember[] = []
  for (const a of agents) {
    if (a.kind !== 'local_agent') continue
    const was = known.get(a.id)
    const isLive = LIVE.has(a.status)
    if (!isLive && !was) continue
    const endedAt = isLive ? 0 : was?.endedAt || now
    if (endedAt && now - endedAt > LINGER_MS) continue
    const seed = `${a.id}:${dice}`
    const character = was?.character ?? castFor(seed, m, names, `${a.type} ${a.description}`).id
    const tone = was?.tone ?? toneFor(seed, tones)
    names.add(character)
    tones.add(tone)
    // Between calls the agent's own progress note says most, where it has one that is not just its task.
    const note = a.label && a.label !== a.description ? short(a.label, 70) : ''
    const detail = isLive && a.status === 'running' ? doing.get(a.id)?.detail || note : ''
    out.push({
      id: a.id, task: a.description, model: modelName(a.model), pose: poseOf(a.status, doing.get(a.id)?.pose, a.id, m), endedAt, character, tone, detail,
      seconds: endedAt && was?.endedAt ? was.seconds : Math.max(0, Math.round((now - a.startTime) / 1000)),
    })
  }
  return out.sort((a, b) => rank(a) - rank(b))
}
