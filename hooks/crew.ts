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

/** The next crew: every live agent, and those that ended while on show, for a moment. Who and which color are kept from the first beat on. */
export function nextCrew(before: CrewMember[], agents: readonly AgentInfo[], doing: ReadonlyMap<string, Pose>, now: number, m: Moment, dice = 0): CrewMember[] {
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
    out.push({
      id: a.id, task: a.description, model: modelName(a.model), pose: poseOf(a.status, doing.get(a.id), a.id, m), endedAt, character, tone,
      seconds: endedAt && was?.endedAt ? was.seconds : Math.max(0, Math.round((now - a.startTime) / 1000)),
    })
  }
  return out
}
