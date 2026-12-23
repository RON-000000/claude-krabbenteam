import type { AgentInfo } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { castFor, CHARACTERS, skyFor, toneFor, tradeOf, weightsOf } from '../hooks/characters'
import { codeOf, crabOf } from '../hooks/code'
import { detailOf, LINGER_MS, nextCrew, poseOf, poseOfTool } from '../hooks/crew'
import { easter, FEASTS, HOURS, feastOf, minutesOffset, momentOf, SEASONS, weatherOf, WEATHERS } from '../hooks/moment'

import { figure, shellOf } from '../hooks/figure'
import { APP_STEPS, BAR_TOOL, percentOf, planned, turnEnded } from '../hooks/plans'

const at = (iso: string) => momentOf(Date.parse(iso + 'Z'))
const NOON = at('2026-06-10T14:00')
const agent = (status: string, more = {}) =>
  ({ id: 'a1', description: 'Tests schreiben', type: 'Explore', status, kind: 'local_agent', startTime: 1000, model: 'claude-opus-5-6', ...more }) as unknown as AgentInfo

test('tools have their pose', () => {
  expect(poseOfTool('Read')).toBe('lesen')
  expect(poseOfTool('Grep')).toBe('suchen')
  expect(poseOfTool('WebSearch')).toBe('web')
  expect(poseOfTool('Edit')).toBe('bauen')
  expect(poseOfTool('Bash', 'npm test')).toBe('testen')
  expect(poseOfTool('Bash', 'git commit -m x')).toBe('packen')
  expect(poseOfTool('Bash', 'node a.js')).toBe('laufen')
  expect(poseOfTool('mcp__notion__fetch')).toBe('zaubern')
})

test('waiting follows the hour, an end is a win', () => {
  expect(poseOf('waiting', undefined, 'a', NOON)).toBe('warten')
  expect(poseOf('waiting', undefined, 'a', at('2026-06-10T07:00'))).toBe('kaffee')
  expect(poseOf('waiting', undefined, 'a', at('2026-06-10T23:30'))).toBe('schlafen')
  expect(['ziel', 'pokal', 'konfetti'].includes(poseOf('completed', undefined, 'a', NOON))).toBe(true)
  expect(poseOf('killed', undefined, 'a', NOON)).toBe('aufgeben')
})

test('feasts fall on their days', () => {
  expect(new Date(easter(2026)).toISOString().slice(0, 10)).toBe('2026-04-05')
  expect(new Date(easter(2027)).toISOString().slice(0, 10)).toBe('2027-03-28')
  expect(feastOf(2026, 12, 23)).toBe('weihnachten')
  expect(feastOf(2026, 12, 6)).toBe('samichlaus')
  expect(feastOf(2026, 8, 1)).toBe('august')
  expect(feastOf(2026, 2, 12)).toBe('fasnacht')
  expect(feastOf(2026, 5, 10)).toBe('muttertag')
  expect(feastOf(2026, 6, 10)).toBe(undefined)
})

test('weather codes and offsets read right', () => {
  expect(weatherOf(0, 5)).toBe('sonne')
  expect(weatherOf(2, 55)).toBe('wind')
  expect(weatherOf(63, 5)).toBe('regen')
  expect(weatherOf(75, 5)).toBe('schnee')
  expect(weatherOf(96, 5)).toBe('gewitter')
  expect(minutesOffset('+0100')).toBe(60)
  expect(minutesOffset('-0330')).toBe(-210)
})

test('every tag has a character and every character a tag', () => {
  const tags = ['immer', 'wochenende', ...Object.keys(SEASONS), ...Object.keys(FEASTS), ...Object.keys(WEATHERS), ...Object.keys(HOURS).filter(h => h !== 'tag')]
  for (const tag of tags) expect(CHARACTERS.some(c => c.when === tag)).toBe(true)
  for (const c of CHARACTERS) expect(tags.includes(c.when)).toBe(true)
  expect(new Set(CHARACTERS.map(c => c.id)).size).toBe(CHARACTERS.length)
})

test('a team is dressed for the day, all different', () => {
  const xmas = { ...at('2026-12-24T19:00'), weather: 'schnee' as const }
  const allowed = new Set(weightsOf(xmas).map(([tag]) => tag))
  const names = new Set<string>()
  const tones = new Set<string>()
  for (let i = 0; i < 12; i += 1) {
    const who = castFor(`x${i}`, xmas, names)
    expect(allowed.has(who.when)).toBe(true)
    expect(names.has(who.id)).toBe(false)
    const tone = toneFor(`x${i}`, tones)
    expect(tones.has(tone)).toBe(false)
    names.add(who.id)
    tones.add(tone)
  }
  expect(skyFor(xmas)).toBe('schnee')
})

test('an agent keeps character, color and time, lingers and leaves', () => {
  const live = nextCrew([], [agent('running')], new Map(), 11000, NOON)
  expect(live[0]?.seconds).toBe(10)
  const done = nextCrew(live, [agent('completed')], new Map(), 12000, at('2026-12-24T23:00'))
  expect(done[0]?.character).toBe(live[0]?.character)
  expect(done[0]?.tone).toBe(live[0]?.tone)
  const later = nextCrew(done, [agent('completed')], new Map(), 20000, NOON)
  expect(later[0]?.seconds).toBe(done[0]?.seconds)
  expect(nextCrew(later, [agent('completed')], new Map(), 12001 + LINGER_MS, NOON)).toEqual([])
  expect(nextCrew([], [agent('completed')], new Map(), 5000, NOON)).toEqual([])
})

test('a spawned agent gets a row, with the weather asked once', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-12-24T12:00Z') })
  const asked: string[] = []
  on('http.fetch', (_, e) => {
    asked.push(new URL(e.url).host)
    const text = e.url.includes('geocoding') ? '{"results":[{"latitude":47.4,"longitude":8.5}]}' : '{"current":{"weather_code":73,"wind_speed_10m":5}}'
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '+0100\n', stderr: '' } }) as never)
  on('command.register', () => ({ value: { command: 'krabben' } }))
  on('agent.list', () => ({ value: [agent('running', { startTime: Date.parse('2026-12-24T11:59:56Z') })] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1000)
  await clock.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ plugin: 'krabbenteam', component: 'AbovePrompt', surface, props: { hasSurvey: false } } as never)
    expect((await ui.find({ type: 'Text', text: /Tests schreiben/ })) !== undefined).toBe(true)
    expect((await ui.find({ type: 'Text', text: /überlegt.* · Opus · 0:0\d/ })) !== undefined).toBe(true)
    if (surface === 'desktop') expect(String((await ui.find({ type: 'Svg' }))?.props.source).includes('fall0')).toBe(true)
    await ui.unmount()
  }
  const pane = await $.ui.mount({
    plugin: 'krabbenteam', component: 'Pane', requestId: 'krabbenteam', surface: 'desktop',
    props: { title: 'Krabbenteam', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  })
  expect((await pane.find({ type: 'Text', text: /Weihnachten · Winter · Tag · Schnee/ })) !== undefined).toBe(true)
  await pane.press({ key: 'roll' })
  await pane.unmount()
  expect(asked).toEqual(['geocoding-api.open-meteo.com', 'api.open-meteo.com'])
})

test('the steps of the app are followed', () => {
  const items = ['Lesen', 'Bauen', 'Testen'].map((content, i) => ({ content, status: i ? 'pending' : 'in_progress' }))
  let p = planned([], APP_STEPS, { items }, 0)
  p = planned(p, APP_STEPS, { advance: true }, 0)
  expect(p[0]?.steps.map(s => s.status)).toEqual(['done', 'active', 'open'])
  p = planned(p, APP_STEPS, { done: [2], start: 3 }, 0)
  expect(p[0]?.steps.map(s => s.status)).toEqual(['done', 'done', 'active'])
  expect(turnEnded(p, false, 5)[0]?.state).toBe('running')
  p = turnEnded(p, true, 5)
  expect(p[0]?.state).toBe('done')
  expect(percentOf(p[0]!)).toBe(100)
})

test('the bars of plan-progress are followed', () => {
  let p = planned([], BAR_TOOL, { id: 'x', title: 'Handyversion', stages: [{ name: 'A', steps: ['eins', { title: 'zwei' }] }, { name: 'B', steps: ['drei'] }] }, 0)
  expect(p[0]?.steps.map(s => s.status)).toEqual(['active', 'open', 'open'])
  p = planned(p, BAR_TOOL, { id: 'x', next: true }, 0)
  p = planned(p, BAR_TOOL, { id: 'x', state: 'needs_input', note: 'Welche Farbe?' }, 0)
  expect(p[0]?.state).toBe('asks')
  p = planned(p, BAR_TOOL, { id: 'x', done: ['zwei'], active: 'drei' }, 0)
  expect(p[0]?.steps.map(s => s.status)).toEqual(['done', 'done', 'active'])
  p = planned(p, BAR_TOOL, { id: 'x', next: true }, 9)
  expect(p[0]?.state).toBe('done')
  expect(p[0]?.endedAt).toBe(9)
})

test('a plan call draws a way, and its list opens', async ($, on) => {
  mock.clock(on, { now: 1000 })
  on('tool.call', () => ({ result: {} }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.tool.call({ tool: BAR_TOOL, id: 'x', title: 'Handyversion', steps: ['Lesen', 'Bauen'] } as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'krabbenteam', component: 'AbovePrompt', surface, props: { hasSurvey: false, isWorking: true, bodyColumns: 100 } } as never)
    expect((await ui.find({ type: 'Text', text: /Handyversion/ })) !== undefined).toBe(true)
    if (surface === 'desktop') {
      expect((await ui.find({ type: 'Text', text: /^Bauen$/ })) === undefined).toBe(true)
      await ui.press({ key: 'liste:balken:x' })
      expect((await ui.find({ type: 'Text', text: /^Bauen$/ })) !== undefined).toBe(true)
    }
    await ui.unmount()
  }
})

test('a code brings back the very same crab', () => {
  const crab = { pose: 'pokal', outfit: { tone: '#3aa0ff', hat: 'geweih', face: 'rotnase', sky: 'schnee' } } as const
  const code = codeOf(crab)
  expect(code).toBe('krabbe:pokal.geweih.rotnase.schnee.3aa0ff')
  expect(crabOf(`  Schau: ${code.toUpperCase()} !`)).toEqual(crab)
  expect(figure('pokal', crab.outfit).includes('#3aa0ff')).toBe(true)
  expect(codeOf({ ...crab, outfit: { ...crab.outfit, tone: 'ton' } }).endsWith('.c07f5c')).toBe(true)
  expect(shellOf('#zzzzzz')).toEqual(shellOf('ton'))
  for (const bad of ['', 'krabbe:', 'krabbe:weg.geweih.keins.keiner.3aa0ff', 'krabbe:denken.constructor.keins.keiner.3aa0ff', 'krabbe:denken.elf.keins.keiner.3aa0f']) expect(crabOf(bad)).toBe(undefined)
})

test('tasks have their trade, and every trade its characters', () => {
  expect(tradeOf('Fix login bug')).toContain('florian')
  expect(tradeOf('Explore Code durchsuchen')).toContain('sherlock')
  expect(tradeOf('general-purpose Tests schreiben')).toContain('labine')
  expect(tradeOf('Hallo')).toEqual([])
  for (const word of ['bug', 'auth', 'test', 'deploy', 'design', 'plan', 'suche', 'readme', 'daten', 'musik', 'tempo', 'baue']) {
    const ids = tradeOf(word)
    expect(ids.length > 0).toBe(true)
    for (const id of ids) expect(CHARACTERS.some(c => c.id === id)).toBe(true)
  }
  let fits = 0
  for (let i = 0; i < 200; i += 1) if (tradeOf('fix bug').includes(castFor(`f${i}`, NOON, new Set(), 'fix bug').id)) fits += 1
  expect(fits > 130).toBe(true)
})

test('/krabben keeps a favorite for all mods, and lets it go again', async ($, on) => {
  const files: Record<string, string> = {}
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }) as never)
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.read', (_, e) => ({ value: files[e.path] }) as never)
  on('fs.write', (_, e) => {
    files[e.path] = String((e as { text?: unknown }).text)
    return { value: undefined } as never
  })
  const run = async (args: string) => String(((await $.command.run({ command: 'krabben', args } as never)) as { text?: string }).text)
  expect(await run('krabbe:pokal.geweih.rotnase.schnee.3aa0ff')).toContain('Lieblingskrabbe')
  expect(files).toEqual({ '/h/.claude/krabbe.json': '{"code":"krabbe:pokal.geweih.rotnase.schnee.3aa0ff"}\n' })
  expect(await run('quatsch')).toContain('kein Krabben-Code')
  expect(await run('zufall')).toContain('ausgelost')
  expect(files['/h/.claude/krabbe.json']).toBe('{"code":""}\n')
})

test('the second line says what an agent is at', () => {
  expect(detailOf({ file_path: '/p/src/register.tsx', old_string: 'x' })).toBe('register.tsx')
  expect(detailOf({ pattern: 'getUser' })).toBe('«getUser»')
  expect(detailOf({ url: 'https://www.anthropic.com/news?x=1' })).toBe('anthropic.com')
  expect(detailOf({ url: 'kaputt' })).toBe('')
  expect(detailOf({ command: 'npm test', description: 'Tests laufen lassen' })).toBe('Tests laufen lassen')
  expect(detailOf({ command: 'x'.repeat(90) }).length).toBe(40)
  const doing = new Map([['a1', { pose: 'lesen' as const, detail: 'a.ts' }]])
  expect(nextCrew([], [agent('running', { label: 'Tests schreiben' })], doing, 5000, NOON)[0]?.detail).toBe('a.ts')
  expect(nextCrew([], [agent('running', { label: 'Schreibt die letzten Tests' })], new Map(), 5000, NOON)[0]?.detail).toBe('Schreibt die letzten Tests')
  expect(nextCrew([], [agent('running', { label: 'Tests schreiben' })], new Map(), 5000, NOON)[0]?.detail).toBe('')
})
