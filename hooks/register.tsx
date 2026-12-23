import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { CrewMember, CrewMoment, CrewPlan } from '../types'
import { castFor, CHARACTERS, DEFAULT_CHARACTER, skyFor, toneFor } from './characters'
import { clockText, detailOf, handOf, MAX_ROWS, nextCrew, poseOfTool, withHands } from './crew'
import type { Doing, Hand } from './crew'
import { codeOf, crabOf } from './code'
import { figure, POSES, shellOf, TONES } from './figure'
import type { Outfit, Pose, ToneId } from './figure'
import { FEASTS, HOURS, minutesOffset, momentOf, SEASONS, weatherOf, WEATHERS } from './moment'
import type { Moment, Weather } from './moment'
import { aged, BAR_TOOL, isPlanTool, percentOf, planned, stillShown, turnEnded } from './plans'
import { favoriteOf, readFavorite, writeFavorite } from './shared'
import { poseOfPlan, track, TRACK_H, TRACK_W } from './track'

const PANE = 'krabbenteam'
const QUIET_DAY: CrewMoment = { season: 'winter', hour: 'tag', isWeekend: false, isNight: false }
const crew = atom({ plugin: 'krabbenteam', key: 'crew' } as const, [], { shape: 'crew-3' })
const moment = atom({ plugin: 'krabbenteam', key: 'moment' } as const, QUIET_DAY, { shape: 'moment-1' })
const dice = atom({ plugin: 'krabbenteam', key: 'dice' } as const, 0)

const plans = atom({ plugin: 'krabbenteam', key: 'plans' } as const, [], { shape: 'plans-1' })
const isListed = atom({ plugin: 'krabbenteam', key: 'isListed' } as const, false)
const isCrewListed = atom({ plugin: 'krabbenteam', key: 'isCrewListed' } as const, false)
// True once a bar of plan-progress is drawn here, so that mod's own row can go.
const ownsBars = atom({ plugin: 'krabbenteam', key: 'ownsBars' } as const, false)
// The code of the favorite crab that all crab mods share.
const shared = atom({ plugin: 'krabbenteam', key: 'favorite' } as const, '')

const WEATHER_MS = 30 * 60_000
const doing = new Map<string, Doing>()
const hands = new Map<string, Hand>()
let ticker: { cancel: () => void } | undefined
let quiet = 0
let offset: number | undefined
let place = 'aus'
let spot: { lat: number; lon: number } | undefined
let weather: Weather | undefined
let weatherAt = 0

/** The weather at the place in the settings, asked at most every half hour. Nothing else leaves the machine. */
async function lookOutside($: EngineInterface, now: number): Promise<void> {
  if (!place || place === 'aus' || now - weatherAt < WEATHER_MS) return
  weatherAt = now
  try {
    if (!spot) {
      const found = await $.http.fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=de`, { timeoutMs: 8000 })
      const hit = JSON.parse(found.text).results?.[0]
      if (typeof hit?.latitude !== 'number' || typeof hit?.longitude !== 'number') return
      spot = { lat: hit.latitude, lon: hit.longitude }
    }
    const got = await $.http.fetch(`https://api.open-meteo.com/v1/forecast?latitude=${spot.lat}&longitude=${spot.lon}&current=weather_code,wind_speed_10m`, { timeoutMs: 8000 })
    const current = JSON.parse(got.text).current
    if (typeof current?.weather_code === 'number') weather = weatherOf(current.weather_code, Number(current.wind_speed_10m) || 0)
  } catch {
    // Offline or refused: the crew goes by season and hour alone.
    weather = undefined
  }
}

async function look($: EngineInterface): Promise<Moment> {
  const now = await $.clock.now()
  offset ??= await $.process.run(['date', '+%z'], { timeoutMs: 3000 }).then(out => minutesOffset(out.stdout), () => -new Date(now).getTimezoneOffset())
  await lookOutside($, now)
  const next = momentOf(now + offset * 60_000, weather)
  const before = await read($, moment)
  if (JSON.stringify(before) !== JSON.stringify(next)) await update($, moment, () => next)
  return next
}

/** Every write of the plans keeps them with the conversation, so a resumed session still knows its way. */
async function writePlans($: EngineInterface, change: (all: CrewPlan[]) => CrewPlan[]): Promise<void> {
  const now = await read($, plans)
  // The transcript gets nothing where nothing changed.
  if (JSON.stringify(change(now)) !== JSON.stringify(now)) await update($, plans, change, { lasts: 'transcript' })
}

async function refresh($: EngineInterface): Promise<void> {
  const [agents, now, before, m, roll] = await Promise.all([$.agent.list(), $.clock.now(), read($, crew), read($, moment), read($, dice)])
  const next = nextCrew(before, withHands(agents, hands, now), doing, now, m, roll)
  if (JSON.stringify(next) !== JSON.stringify(before)) await update($, crew, () => next)
  const way = await read($, plans)
  const left = stillShown(way, now)
  if (JSON.stringify(left) !== JSON.stringify(way)) await writePlans($, all => stillShown(all, now))
  // The timer rests once nobody has been on show for a few beats.
  quiet = next.length || left.some(p => p.endedAt && !p.isAway) ? 0 : quiet + 1
  if (quiet > 5) {
    ticker?.cancel()
    ticker = undefined
    doing.clear()
  }
}

async function recall($: EngineInterface): Promise<void> {
  const code = await readFavorite($)
  if (code !== (await read($, shared))) await update($, shared, () => code)
}

/** A sign of life from a workflow's agent, as a call of its begins (1) or ends (-1). */
async function stir($: EngineInterface, id: string, by: 1 | -1): Promise<void> {
  if (!hands.has(id)) return
  const now = await $.clock.now()
  const hand = hands.get(id)
  if (hand) hands.set(id, { ...hand, seenAt: now, calls: Math.max(0, hand.calls + by) })
}

function watch($: EngineInterface): void {
  quiet = 0
  ticker ??= $.clock.every(1000, () => void refresh($).catch(() => undefined))
}

export const register: Register = (on, options) => {
  const fixedTone = typeof options.farbe === 'string' && options.farbe in TONES ? (options.farbe as ToneId) : undefined
  const isDressed = options.kostueme !== 'aus'
  const talks = isDressed && options.sprueche !== 'aus'
  const moves = options.bewegung !== 'aus'
  const hasWay = options.fortschritt !== 'aus'
  place = String(options.wetterort ?? 'aus').trim()

  const who = (m: Pick<CrewMember, 'character'>) => CHARACTERS.find(x => x.id === m.character) ?? DEFAULT_CHARACTER
  const dress = (m: Pick<CrewMember, 'character' | 'tone'>, now: Moment): Outfit => {
    const tone = fixedTone ?? (m.tone in TONES ? (m.tone as ToneId) : 'ton')
    return isDressed ? { tone, hat: who(m).hat, face: who(m).face, sky: skyFor(now) } : { tone, hat: 'keiner', face: 'keins', sky: 'keiner' }
  }
  /** The second line: what the agent does right now and with what, then who and how long. */
  const line = (m: CrewMember) => {
    const act = POSES[m.pose as Pose] ?? ''
    // A progress note is a sentence of its own; a file or a search goes behind the word for the pose.
    const now = m.detail ? (m.pose === 'denken' ? m.detail : `${act}: ${m.detail}`) : [act, quip(m)].filter(Boolean).join(' ')
    return [now, m.model, clockText(m.seconds)].filter(Boolean).join(' · ')
  }
  const quip = (m: CrewMember) => {
    if (!talks) return ''
    if (m.pose === 'fehler') return '«Autsch.»'
    if (m.pose === 'aufgeben') return '«Na gut.»'
    return m.endedAt ? `«${who(m).done}»` : m.pose === 'denken' ? `«${who(m).says}»` : ''
  }

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'krabben', description: 'Das heutige Krabbenteam ansehen und neu würfeln' })
    hands.clear()
    await update($, crew, () => [])
    void look($).catch(() => undefined)
    void recall($).catch(() => undefined)
    watch($)
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    const hand = hands.get(e.agentId ?? '')
    if (hand) {
      // A run that ended may go on under the same id.
      hands.set(hand.info.id, { ...hand, info: { ...hand.info, status: 'running' }, seenAt: await $.clock.now(), endedAt: 0 })
      watch($)
    }
    if (e.agentId) return next(e)
    void recall($).catch(() => undefined)
    // Without typed text the turn only goes on, say after a background agent.
    if (hasWay && e.text.trim()) await writePlans($, aged)
    return next(e)
  })
  // The engine starts a /clear without the plans, and a resume with those of that conversation. Emptying them here
  // would be stored in the conversation being left. A resume raises no session.start, so the timer starts here.
  on('session.end', ($, e, next) => {
    if (e.reason === 'resume') watch($)
    return next(e)
  })
  on('agent.spawn', async ($, e, next) => {
    void look($).catch(() => undefined)
    watch($)
    const started = await next(e)
    if (e.workflow && started.agentId) {
      hands.set(started.agentId, handOf(started.agentId, e, started.model, await $.clock.now()))
      watch($)
    }
    return started
  })
  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (!id) {
      if (hasWay && isPlanTool(e.tool)) {
        const now = await $.clock.now()
        await writePlans($, all => planned(all, e.tool, e as unknown as Record<string, unknown>, now))
        if (e.tool === BAR_TOOL) await update($, ownsBars, () => true)
        watch($)
      }
      return next(e)
    }
    const at: Doing = { pose: poseOfTool(e.tool, 'command' in e && typeof e.command === 'string' ? e.command : ''), detail: detailOf(e as unknown as Record<string, unknown>) }
    doing.set(id, at)
    await stir($, id, 1)
    watch($)
    try {
      return await next(e)
    } finally {
      await stir($, id, -1)
      // Between calls the agent thinks, unless another call has begun.
      $.clock.after(1500, () => void (doing.get(id) === at && doing.delete(id)))
    }
  })
  on('turn.complete', async ($, e, next) => {
    const hand = hands.get(e.agentId ?? '')
    if (hand) {
      const status = e.reason === 'answer' ? 'completed' : e.reason === 'aborted' ? 'killed' : 'failed'
      hands.set(hand.info.id, { ...hand, info: { ...hand.info, status }, calls: 0, endedAt: await $.clock.now() })
      watch($)
    }
    if (hasWay && !e.agentId) {
      const now = await $.clock.now()
      await writePlans($, all => turnEnded(all, e.reason === 'answer', now))
      watch($)
    }
    return next(e)
  })
  // plan-progress draws the same bars as text and pills; its row makes way for the crab.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if (!hasWay || !((await read($, ownsBars)) || (await read($, plans)).some(p => p.source === 'bar'))) return next(e)
    return next({ ...e, props: { ...e.props, rows: e.props.rows.filter(row => row.plugin !== 'plan-progress') } })
  })
  on('command.run', { command: 'krabben' }, async ($, e) => {
    const word = (e.args ?? '').trim()
    const given = crabOf(word)
    if (given || /^(zufall|zufällig|aus)$/i.test(word)) {
      await writeFavorite($, given ? codeOf(given) : '')
      await recall($)
      return { text: given ? 'Das ist jetzt deine Lieblingskrabbe, in allen Krabben-Mods.' : 'Die Krabben werden wieder ausgelost.' }
    }
    if (word) return { text: 'Das ist kein Krabben-Code. Er beginnt mit krabbe: und kommt aus dem Krabben-Studio. «/krabben zufall» lost wieder aus.' }
    await look($).catch(() => undefined)
    await $.ui.open({ id: PANE, title: 'Krabbenteam' })
    return { text: 'Das Krabbenteam ist da.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const [now, roll] = await Promise.all([read($, moment), read($, dice)])
    const today = [now.feast && FEASTS[now.feast], SEASONS[now.season], HOURS[now.hour], now.weather && WEATHERS[now.weather], now.isWeekend && 'Wochenende'].filter(Boolean).join(' · ')
    const poses = Object.keys(POSES) as Pose[]
    const names = new Set<string>()
    const tones = new Set<string>()
    const cast = Array.from({ length: 8 }, (_, i) => {
      const seed = `probe${i}:${roll}`
      const one = castFor(seed, now, names)
      const tone = toneFor(seed, tones)
      names.add(one.id)
      tones.add(tone)
      return { one, tone, pose: poses[(i * 3 + roll) % poses.length] as Pose }
    })
    const elements = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>{today}</Text>
        {cast.map(({ one, tone, pose }) => (
          <Box key={one.id} flexDirection="row" alignItems="center" gap={1}>
            {'Svg' in elements && <elements.Svg source={figure(pose, dress({ character: one.id, tone }, now), moves)} alt={POSES[pose]} width={70} height={56} isInteractive />}
            <Box flexDirection="column">
              <Text bold>{one.name}</Text>
              <Text dimColor>{one.trait}</Text>
              <Text italic>«{one.says}»</Text>
            </Box>
          </Box>
        ))}
        <Button key="roll" variant="primary" onPress={() => update($, dice, n => n + 1)}>Neu würfeln</Button>
      </Box>
    )
  })

  // The crab of a plan is cast by its name, so it stays the same one all the way.
  const walker = (p: CrewPlan, now: Moment) => {
    const seed = `weg:${p.id}:${p.steps[0]?.title ?? ''}`
    return { character: castFor(seed, now, new Set(), `${p.title} ${p.steps.map(x => x.title).join(' ')}`).id, tone: toneFor(seed, new Set()) }
  }
  const stepOf = (p: CrewPlan) => {
    if (p.state === 'done') return 'Alles geschafft.'
    if (p.note) return p.note
    return p.steps.find(s => s.status === 'active' || s.status === 'failed')?.title ?? ''
  }

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const [all, ways, now, listed, crewListed, code] = await Promise.all([read($, crew), read($, plans), read($, moment), read($, isListed), read($, isCrewListed), read($, shared)])
    const favorite = favoriteOf(options.lieblingskrabbe, code)?.outfit
    const shownWays = hasWay ? ways.filter(p => !p.isAway) : []
    if ((!all.length && !shownWays.length) || e.props.hasSurvey) return next(e)
    const shown = all.slice(0, MAX_ROWS)
    const rest = all.slice(MAX_ROWS)
    const busy = rest.filter(m => !m.endedAt).length
    const restText = `und ${rest.length} weitere${busy ? `, ${busy} am Werk` : ''}`
    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {shownWays.map(p => {
            const done = Math.round((percentOf(p) / 100) * 20)
            const tint = shellOf((favorite ?? dress(walker(p, now), now)).tone).base
            return <Text wrap="truncate">{p.title} <Text color={tint}>{'━'.repeat(done)}▟█▙</Text><Text dimColor>{'─'.repeat(20 - done)}⚑ {percentOf(p)} % {stepOf(p)}</Text></Text>
          })}
          {shown.map(m => <Text wrap="truncate"><Text color={shellOf(dress(m, now).tone).base}>▟█▙</Text> {isDressed ? `${who(m).name}: ` : ''}{m.task} <Text dimColor>{line(m)}</Text></Text>)}
          {rest.length > 0 && <Text dimColor>{restText}</Text>}
          {await next(e)}
        </Box>
      )
    }
    const { Box, Text, Svg, Button } = $.ui.resolve(e)
    const width = Math.max(220, Math.min(620, e.props.bodyColumns * 7))
    const isWide = e.props.bodyColumns >= 60
    return (
      <Box flexDirection="column">
        {shownWays.map(p => {
          const one = walker(p, now)
          const outfit = favorite ?? dress(one, now)
          return (
            <Box key={p.id} flexDirection="column">
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Box flexGrow={1} flexShrink={1} overflow="hidden">
                  <Text wrap="truncate-end"><Text bold>{p.title}</Text><Text dimColor>{`  ${stepOf(p)}`}</Text></Text>
                </Box>
                <Box flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
                  <Text dimColor wrap="truncate-end">{`${p.steps.filter(x => x.status === 'done').length}/${p.steps.length}`}</Text>
                  <Button key={`liste:${p.id}`} plain dimColor onPress={() => update($, isListed, v => !v)}>{listed ? 'Weniger' : 'Schritte'}</Button>
                  <Button key={`weg:${p.id}`} plain dimColor label="×" onPress={() => writePlans($, xs => xs.filter(x => x.id !== p.id))} />
                </Box>
              </Box>
              <Svg source={track(p, outfit, shellOf(outfit.tone).base, poseOfPlan(p, e.props.isWorking), moves)} alt={`${p.title}: ${percentOf(p)} Prozent`} width={width} height={Math.round((width * TRACK_H) / TRACK_W)} isInteractive />
              {listed && (
                <Box flexDirection="row" flexWrap="wrap">
                  {p.steps.map((s, i) => (
                    <Box key={`${p.id}:${i}`} width={isWide ? '50%' : '100%'} flexDirection="row" alignItems="center" gap={1} overflow="hidden">
                      <Svg source={figure(s.status === 'done' ? 'ziel' : s.status === 'failed' ? 'fehler' : s.status === 'active' ? poseOfPlan(p, e.props.isWorking) : 'schlafen', { ...outfit, sky: 'keiner', tone: s.status === 'open' ? 'kiesel' : outfit.tone }, moves && s.status === 'active')} alt={s.status === 'done' ? 'erledigt' : s.status === 'active' ? 'läuft' : 'offen'} width={25} height={20} isInteractive />
                      <Text dimColor={s.status !== 'active'} wrap="truncate-end">{s.title}</Text>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          )
        })}
        {shown.map(m => (
          <Box key={m.id} flexDirection="row" alignItems="center" gap={1}>
            <Svg source={figure(m.pose as Pose, dress(m, now), moves)} alt={POSES[m.pose as Pose] ?? ''} width={50} height={40} isInteractive />
            <Box flexDirection="column" flexGrow={1} flexShrink={1} overflow="hidden">
              <Text wrap="truncate-end">{isDressed && <Text bold>{`${who(m).name}  `}</Text>}{m.task}</Text>
              <Text dimColor wrap="truncate-end">{line(m)}</Text>
            </Box>
          </Box>
        ))}
        {rest.length > 0 && (
          <Box flexDirection="row" flexWrap="wrap">
            <Button key="rest" plain dimColor onPress={() => update($, isCrewListed, v => !v)}>{crewListed ? 'Weniger' : restText}</Button>
          </Box>
        )}
        {rest.length > 0 && crewListed && (
          <Box flexDirection="row" flexWrap="wrap">
            {rest.map(m => (
              <Box key={`rest:${m.id}`} width={isWide ? '50%' : '100%'} overflow="hidden">
                <Text wrap="truncate-end">{m.task}<Text dimColor>{`  ${line(m)}`}</Text></Text>
              </Box>
            ))}
          </Box>
        )}
        {await next(e)}
      </Box>
    )
  })
}
