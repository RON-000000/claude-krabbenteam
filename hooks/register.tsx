import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { CrewMember, CrewMoment } from '../types'
import { castFor, CHARACTERS, DEFAULT_CHARACTER, skyFor, toneFor } from './characters'
import { clockText, MAX_ROWS, nextCrew, poseOfTool } from './crew'
import { figure, POSES, TONES } from './figure'
import type { Outfit, Pose, ToneId } from './figure'
import { FEASTS, HOURS, minutesOffset, momentOf, SEASONS, weatherOf, WEATHERS } from './moment'
import type { Moment, Weather } from './moment'

const PANE = 'krabbenteam'
const QUIET_DAY: CrewMoment = { season: 'winter', hour: 'tag', isWeekend: false, isNight: false }
const crew = atom({ plugin: 'krabbenteam', key: 'crew' } as const, [], { shape: 'crew-2' })
const moment = atom({ plugin: 'krabbenteam', key: 'moment' } as const, QUIET_DAY, { shape: 'moment-1' })
const dice = atom({ plugin: 'krabbenteam', key: 'dice' } as const, 0)

const WEATHER_MS = 30 * 60_000
const doing = new Map<string, Pose>()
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

async function refresh($: EngineInterface): Promise<void> {
  const [agents, now, before, m, roll] = await Promise.all([$.agent.list(), $.clock.now(), read($, crew), read($, moment), read($, dice)])
  const next = nextCrew(before, agents, doing, now, m, roll)
  if (JSON.stringify(next) !== JSON.stringify(before)) await update($, crew, () => next)
  // The timer rests once nobody has been on show for a few beats.
  quiet = next.length ? 0 : quiet + 1
  if (quiet > 5) {
    ticker?.cancel()
    ticker = undefined
    doing.clear()
  }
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
  place = String(options.wetterort ?? 'aus').trim()

  const who = (m: Pick<CrewMember, 'character'>) => CHARACTERS.find(x => x.id === m.character) ?? DEFAULT_CHARACTER
  const dress = (m: Pick<CrewMember, 'character' | 'tone'>, now: Moment): Outfit => {
    const tone = fixedTone ?? (m.tone in TONES ? (m.tone as ToneId) : 'ton')
    return isDressed ? { tone, hat: who(m).hat, face: who(m).face, sky: skyFor(now) } : { tone, hat: 'keiner', face: 'keins', sky: 'keiner' }
  }
  const line = (m: CrewMember) => [m.model, POSES[m.pose as Pose] ?? '', clockText(m.seconds)].filter(Boolean).join(' · ')
  const quip = (m: CrewMember) => {
    if (!talks) return ''
    if (m.pose === 'fehler') return '«Autsch.»'
    if (m.pose === 'aufgeben') return '«Na gut.»'
    return m.endedAt ? `«${who(m).done}»` : m.pose === 'denken' || m.seconds % 40 < 12 ? `«${who(m).says}»` : ''
  }

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'krabben', description: 'Das heutige Krabbenteam ansehen und neu würfeln' })
    await update($, crew, () => [])
    void look($).catch(() => undefined)
    watch($)
    return next(e)
  })
  on('agent.spawn', async ($, e, next) => {
    void look($).catch(() => undefined)
    watch($)
    return next(e)
  })
  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (!id) return next(e)
    const pose = poseOfTool(e.tool, 'command' in e && typeof e.command === 'string' ? e.command : '')
    doing.set(id, pose)
    watch($)
    try {
      return await next(e)
    } finally {
      // Between calls the agent thinks, unless another call has begun.
      $.clock.after(1500, () => void (doing.get(id) === pose && doing.delete(id)))
    }
  })
  on('command.run', { command: 'krabben' }, async $ => {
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const all = await read($, crew)
    if (!all.length || e.props.hasSurvey) return next(e)
    const now = await read($, moment)
    const shown = all.slice(0, MAX_ROWS)
    const rest = all.length - shown.length
    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {shown.map(m => <Text wrap="truncate"><Text color={TONES[dress(m, now).tone].base}>▟█▙</Text> {isDressed ? `${who(m).name}: ` : ''}{m.task} <Text dimColor>{line(m)} {quip(m)}</Text></Text>)}
          {rest > 0 && <Text dimColor>und {rest} weitere</Text>}
          {await next(e)}
        </Box>
      )
    }
    const { Box, Text, Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {shown.map(m => (
          <Box key={m.id} flexDirection="row" alignItems="center" gap={1}>
            <Svg source={figure(m.pose as Pose, dress(m, now), moves)} alt={POSES[m.pose as Pose] ?? ''} width={50} height={40} isInteractive />
            {isDressed && <Text bold>{who(m).name}</Text>}
            <Text wrap="truncate">{m.task}</Text>
            <Text dimColor>{line(m)}</Text>
            {quip(m) !== '' && <Text dimColor italic wrap="truncate">{quip(m)}</Text>}
          </Box>
        ))}
        {rest > 0 && <Text dimColor>und {rest} weitere</Text>}
        {await next(e)}
      </Box>
    )
  })
}
