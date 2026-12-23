import type { AgentInfo } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { hatOf, LINGER_MS, nextCrew, poseOf } from '../hooks/crew'

const agent = (status: string, more = {}) =>
  ({ id: 'a1', description: 'Tests schreiben', type: 'Explore', status, kind: 'local_agent', startTime: 1000, model: 'claude-opus-5-6', ...more }) as unknown as AgentInfo

test('the pose follows status and tool', () => {
  expect(poseOf('running', undefined)).toBe('denken')
  expect(poseOf('running', 'Grep')).toBe('suchen')
  expect(poseOf('running', 'Edit')).toBe('bauen')
  expect(poseOf('running', 'Bash')).toBe('laufen')
  expect(poseOf('waiting', 'Bash')).toBe('warten')
  expect(poseOf('completed', 'Bash')).toBe('ziel')
  expect(poseOf('killed', undefined)).toBe('fehler')
})

test('an ended agent keeps its time, lingers and leaves', () => {
  const live = nextCrew([], [agent('running')], new Map(), 11000)
  expect(live[0]?.seconds).toBe(10)
  const done = nextCrew(live, [agent('completed')], new Map(), 12000)
  expect(done[0]?.pose).toBe('ziel')
  const later = nextCrew(done, [agent('completed')], new Map(), 20000)
  expect(later[0]?.seconds).toBe(done[0]?.seconds)
  expect(nextCrew(later, [agent('completed')], new Map(), 12001 + LINGER_MS)).toEqual([])
})

test('agents that ended before the mod saw them stay out', () => {
  expect(nextCrew([], [agent('completed')], new Map(), 5000)).toEqual([])
})

test('hats follow the task or the option', () => {
  expect(hatOf('Explore', 'nach Aufgabe')).toBe('zauberer')
  expect(hatOf('general-purpose', 'nach Aufgabe')).toBe('helm')
  expect(hatOf('Explore', 'samichlaus')).toBe('samichlaus')
  expect(hatOf('Plan', 'keine')).toBe('keiner')
})

test('a row draws on every surface', async ($, on) => {
  const member = { id: 'a1', task: 'Tests schreiben', type: 'Explore', model: 'Opus', pose: 'suchen', seconds: 65, endedAt: 0 }
  on('state.get', () => ({ value: { value: { shape: 'crew-1', value: [member] }, version: 1 } }) as never)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'krabbenteam', component: 'AbovePrompt', surface, props: { hasSurvey: false } } as never)
    const found = await ui.find({ type: 'Text', text: /engine/ })
    expect(found?.text).toBe('engine')
    expect((await ui.find({ type: 'Text', text: /1:05/ })) !== undefined).toBe(true)
    if (surface === 'desktop') expect((await ui.find({ type: 'Svg' }))?.type).toBe('Svg')
    await ui.unmount()
  }
})
