import type { AgentInfo } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { LINGER_MS, MAX_ROWS, nextCrew } from '../hooks/crew'
import { momentOf } from '../hooks/moment'
import { APP_STEPS, BAR_TOOL, PLAN_LINGER_MS, planned, turnEnded } from '../hooks/plans'
import { poseOfPlan } from '../hooks/track'
import type { CrewMember, CrewPlan } from '../types'

const NOON = momentOf(Date.parse('2026-06-10T14:00Z'))
const MINUTE = 60_000
const agent = (id: string, status: string) => ({ id, description: `Aufgabe ${id}`, type: 'x', status, kind: 'local_agent', startTime: 0 }) as unknown as AgentInfo
const ITEMS = [{ content: 'Alt eins', status: 'completed' }, { content: 'Alt zwei', status: 'in_progress' }, { content: 'Alt drei', status: 'pending' }]

/** A session at work, with the engine's own answers in place. */
async function begin($: any, on: any, tool: (e: any) => Promise<void> = async () => undefined) {
  const clock = mock.clock(on, { now: 1000 })
  let crew: CrewMember[] = []
  const kept: { value: CrewPlan[]; lasts?: string }[] = []
  on('state.set', (_: any, e: any, next: any) => {
    if (e.plugin === 'krabbenteam' && e.key === 'plans') kept.push(e)
    if (e.plugin === 'krabbenteam' && e.key === 'crew') crew = Array.isArray(e.value) ? e.value : e.value.value
    return next(e)
  })
  on('http.fetch', () => ({ value: { status: 500, ok: false, headers: {}, text: '' } }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '+0100\n', stderr: '' } }))
  on('command.register', () => ({ value: { command: 'krabben' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', (_: any, e: any) => (e.prompt === 'nein' ? { deny: 'nein' } : { model: 'claude-opus-5-6', agentId: `w${e.workflow?.agentIndex ?? 0}` }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', async (_: any, e: any) => {
    await tool(e)
    return { result: {} }
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  return { clock, kept, crewNow: () => crew }
}
const band = ($: any, surface = 'desktop') => $.ui.mount({ plugin: 'krabbenteam', component: 'AbovePrompt', surface, props: { hasSurvey: false, isWorking: true, bodyColumns: 100 } })
async function texts($: any, surface = 'desktop'): Promise<string> {
  const ui = await band($, surface)
  const out = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join(' | ')
  await ui.unmount()
  return out
}
const spawn = ($: any, i: number, more = {}) =>
  $.agent.spawn({ tool_use_id: 't', prompt: 'Los', description: `Teil ${i}`, subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-6', background: true, fork: false, workflow: { runId: 'wf_1', agentIndex: i }, ...more })
const end = (agentId: string | undefined, reason = 'answer') => ({ reason, answer: 'x', durationMs: 1, isAborted: reason === 'aborted', turnId: 't', ...(agentId ? { agentId } : {}) })

test('a workflow agent has its row, from spawn to end', async ($, on) => {
  const { clock, crewNow } = await begin($, on)
  expect(await spawn($, 1)).toEqual({ model: 'claude-opus-5-6', agentId: 'w1' })
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal']) expect(await texts($, surface)).toContain('Teil 1')
  // Under its own id, where the Krabbenexplorer looks for it.
  expect((crewNow()).map(m => [m.id, m.model])).toEqual([['w1', 'Opus']])
  await $.turn.complete(end('w1') as never)
  await clock.advance(1000)
  expect((crewNow())[0]?.endedAt).toBeGreaterThan(0)
  await clock.advance(LINGER_MS + 2000)
  expect(await texts($)).toBe('engine')
})

test('a failed or stopped workflow agent shows it', async ($, on) => {
  const { clock, crewNow } = await begin($, on)
  await spawn($, 1)
  await spawn($, 2)
  await clock.advance(1000)
  await $.turn.complete(end('w1', 'error') as never)
  await $.turn.complete(end('w2', 'aborted') as never)
  await clock.advance(1000)
  expect((crewNow()).map(m => m.pose).sort()).toEqual(['aufgeben', 'fehler'])
})

test('no row for a refused spawn, an unknown loop or an agent the list has anyway', async ($, on) => {
  const { clock, crewNow } = await begin($, on)
  await spawn($, 1, { prompt: 'nein' })
  await spawn($, 0, { workflow: undefined })
  await $.tool.call({ tool: 'Read', file_path: '/src/a.ts', agentId: 'verdichten' } as never)
  await clock.advance(1000)
  expect(crewNow()).toEqual([])
})

test('a workflow agent without a description still has a name', async ($, on) => {
  const { clock, crewNow } = await begin($, on)
  await spawn($, 3, { description: '' })
  await clock.advance(1000)
  expect((crewNow())[0]?.task).toBe('Agent 3')
})

test('a silent workflow agent leaves, and is back with its next call', async ($, on) => {
  const { clock, crewNow } = await begin($, on)
  await spawn($, 1)
  await clock.advance(4 * MINUTE)
  expect((crewNow()).length).toBe(1)
  await clock.advance(2 * MINUTE)
  expect(crewNow()).toEqual([])
  await $.tool.call({ tool: 'Read', file_path: '/src/a.ts', agentId: 'w1' } as never)
  await clock.advance(1000)
  expect((crewNow()).length).toBe(1)
})

test('one long call is not silence', async ($, on) => {
  let finish = () => {}
  const { clock, crewNow } = await begin($, on, () => new Promise<void>(done => { finish = done }))
  await spawn($, 1)
  const call = $.tool.call({ tool: 'Bash', command: 'npm test', agentId: 'w1' } as never)
  await clock.advance(5.5 * MINUTE)
  expect(crewNow().length).toBe(1)
  finish()
  await call
  await clock.advance(5.1 * MINUTE)
  expect(crewNow()).toEqual([])
})

test('twelve workflow agents stay compact, and the rest opens', async ($, on) => {
  const { clock } = await begin($, on)
  for (let i = 1; i <= 12; i += 1) await spawn($, i)
  await clock.advance(1000)
  expect(await texts($, 'terminal')).toContain('und 7 weitere, 7 am Werk')
  for (let i = 1; i <= 6; i += 1) await $.turn.complete(end(`w${i}`) as never)
  await clock.advance(1000)
  const ui = await band($)
  expect((await ui.findAll({ type: 'Svg' })).length).toBe(MAX_ROWS)
  // The five on show are at work; of the seven others one is.
  for (const i of [7, 8, 9, 10, 11]) expect((await ui.find({ type: 'Text', text: new RegExp(`Teil ${i}$`) })) !== undefined).toBe(true)
  expect(await ui.find({ type: 'Text', text: /Teil 12$/ })).toBe(undefined)
  expect((await ui.find({ type: 'Button', text: /und 7 weitere, 1 am Werk/ })) !== undefined).toBe(true)
  await ui.press({ key: 'rest' })
  expect((await ui.find({ type: 'Text', text: /Teil 12/ })) !== undefined).toBe(true)
  expect((await ui.findAll({ type: 'Svg' })).length).toBe(MAX_ROWS)
  await ui.press({ key: 'rest' })
  expect(await ui.find({ type: 'Text', text: /Teil 12/ })).toBe(undefined)
  await ui.unmount()
  expect(await texts($, 'terminal')).toContain('und 7 weitere, 1 am Werk')
})

test('failed and running agents stand before finished ones', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `a${i}`)
  let crew = nextCrew([], ids.map(i => agent(i, 'running')), new Map(), 1000, NOON)
  crew = nextCrew(crew, ids.map((id, i) => agent(id, i < 5 ? 'completed' : i === 11 ? 'failed' : 'running')), new Map(), 2000, NOON)
  expect(crew.map(m => m.id)).toEqual(['a11', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a0', 'a1', 'a2', 'a3', 'a4'])
})

test('a plan left open goes after the next typed turn that does not touch it', async ($, on) => {
  const { clock } = await begin($, on)
  await $.tool.call({ tool: APP_STEPS, items: ITEMS } as never)
  await $.turn.complete(end(undefined, 'aborted') as never)
  // A turn that goes on by itself, say after a background agent, leaves it.
  await $.turn.start({ text: '', turnId: 'u' } as never)
  await $.turn.complete(end(undefined, 'aborted') as never)
  await clock.advance(PLAN_LINGER_MS + 5000)
  expect(await texts($)).toContain('Alt zwei')
  await $.turn.start({ text: 'Etwas anderes', turnId: 'v' } as never)
  expect(await texts($)).toContain('Alt zwei')
  await $.turn.complete(end(undefined) as never)
  expect(await texts($)).toContain('1/3')
  await clock.advance(PLAN_LINGER_MS + 5000)
  expect(await texts($)).toBe('engine')
  // Claude may still take it up again, with a short call.
  await $.tool.call({ tool: APP_STEPS, advance: true } as never)
  expect(await texts($)).toContain('Alt drei')
  // Put away once more, then finished in one call: the finish has its moment.
  await $.turn.start({ text: 'Und noch etwas', turnId: 'w' } as never)
  await $.turn.complete(end(undefined) as never)
  await clock.advance(PLAN_LINGER_MS + 5000)
  await $.tool.call({ tool: APP_STEPS, done: [2, 3] } as never)
  await clock.advance(5000)
  expect(await texts($)).toContain('Alles geschafft')
})

test('a plan taken up in the turn is not old', () => {
  const old = planned([], APP_STEPS, { items: ITEMS }, 0).map(p => ({ ...p, isOld: true }))
  expect(poseOfPlan(old[0]!, true)).toBe('warten')
  const fresh = planned(old, APP_STEPS, { advance: true }, 5)
  expect(fresh[0]?.isOld).toBe(undefined)
  expect(poseOfPlan(fresh[0]!, true)).toBe('laufen')
  expect(turnEnded(fresh, false, 9)[0]?.endedAt).toBe(0)
})

test('plans are kept with the conversation, whoever writes them', async ($, on) => {
  const { clock, kept } = await begin($, on)
  // A session without a plan writes nothing.
  await $.turn.start({ text: 'Hallo', turnId: 'a' } as never)
  await $.turn.complete(end(undefined) as never)
  expect(kept.length).toBe(0)
  await $.tool.call({ tool: APP_STEPS, items: ITEMS } as never)
  await $.turn.start({ text: 'Weiter', turnId: 'v' } as never)
  await $.turn.complete(end(undefined) as never)
  await clock.advance(PLAN_LINGER_MS + 5000)
  await $.tool.call({ tool: APP_STEPS, items: ITEMS } as never)
  const ui = await band($)
  await ui.press({ key: 'weg:schritte' })
  await ui.unmount()
  expect(kept.length).toBeGreaterThan(5)
  expect(kept.every(e => e.lasts === 'transcript')).toBe(true)
})

test('neither session start nor the end of a session writes the plans', async ($, on) => {
  const { kept } = await begin($, on)
  await $.tool.call({ tool: APP_STEPS, items: ITEMS } as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: APP_STEPS, advance: true } as never)
  expect(await texts($)).toContain('Alt drei')
  // A write here is stored in the conversation being left, which would come back without its plan.
  const before = kept.length
  for (const reason of ['clear', 'resume', 'other']) await $.session.end({ reason, sessionId: 's', resume: { id: 's' } } as never)
  expect(kept.length).toBe(before)
})

test('later turns about something else leave an old plan as it was', async ($, on) => {
  const { clock } = await begin($, on)
  const turn = async (text: string) => {
    await $.turn.start({ text, turnId: text } as never)
    await $.turn.complete(end(undefined) as never)
  }
  await $.tool.call({ tool: APP_STEPS, items: ITEMS } as never)
  await turn('Etwas anderes')
  // The next prompt comes while the plan still lingers: it checks nothing off and does not bring it back for good.
  await clock.advance(5000)
  await turn('Und noch etwas')
  expect(await texts($)).toContain('1/3')
  await clock.advance(PLAN_LINGER_MS)
  expect(await texts($)).toBe('engine')
  await turn('Ein drittes')
  await clock.advance(2000)
  await $.tool.call({ tool: APP_STEPS, start: 2 } as never)
  expect(await texts($)).toContain('1/3')
})

test('a bar that came back with the conversation still stands in for the row of plan-progress', async ($, on) => {
  let rows: { plugin: string }[] = []
  // A new process has heard no call of the bar tool yet.
  on('state.set', { plugin: 'krabbenteam', key: 'ownsBars' }, () => ({ value: { isSet: true, version: 1 } }))
  on('ui.render', { component: 'AbovePromptList' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    rows = e.props.rows
    return <Text>rows</Text>
  })
  const { clock } = await begin($, on)
  await $.tool.call({ tool: BAR_TOOL, id: 'x', title: 'Umzug', steps: ['Packen', 'Fahren'] } as never)
  await clock.advance(1000)
  const ui = await $.ui.mount({ plugin: 'krabbenteam', component: 'AbovePromptList', surface: 'desktop', props: { rows: [{ plugin: 'plan-progress' }, { plugin: 'andere' }] } } as never)
  await ui.unmount()
  expect(rows.map(r => r.plugin)).toEqual(['andere'])
})
