import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { clockText, hatOf, MAX_ROWS, nextCrew } from './crew'
import { figure, POSES, TONES } from './figure'
import type { Pose, ToneId } from './figure'

const crew = atom({ plugin: 'krabbenteam', key: 'crew' } as const, [], { shape: 'crew-1' })

const tools = new Map<string, string>()
let ticker: { cancel: () => void } | undefined
let quiet = 0

async function refresh($: EngineInterface): Promise<void> {
  const [agents, now, before] = await Promise.all([$.agent.list(), $.clock.now(), read($, crew)])
  const next = nextCrew(before, agents, tools, now)
  if (JSON.stringify(next) !== JSON.stringify(before)) await update($, crew, () => next)
  // The timer rests once nobody has been on show for a few beats.
  quiet = next.length ? 0 : quiet + 1
  if (quiet > 5) {
    ticker?.cancel()
    ticker = undefined
    tools.clear()
  }
}
function watch($: EngineInterface): void {
  quiet = 0
  ticker ??= $.clock.every(1000, () => void refresh($).catch(() => undefined))
}

export const register: Register = (on, options) => {
  const tone: ToneId = typeof options.farbe === 'string' && options.farbe in TONES ? (options.farbe as ToneId) : 'ton'
  const hats = String(options.huete ?? 'nach Aufgabe')
  const moves = options.bewegung !== 'aus'

  on('session.start', async ($, e, next) => {
    await update($, crew, () => [])
    watch($)
    return next(e)
  })
  on('agent.spawn', ($, e, next) => {
    watch($)
    return next(e)
  })
  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (!id) return next(e)
    tools.set(id, e.tool)
    watch($)
    try {
      return await next(e)
    } finally {
      // Between calls the agent thinks, unless another call has begun.
      if (tools.get(id) === e.tool) $.clock.after(1500, () => void (tools.get(id) === e.tool && tools.delete(id)))
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const all = await read($, crew)
    if (!all.length || e.props.hasSurvey) return next(e)
    const shown = all.slice(0, MAX_ROWS)
    const rest = all.length - shown.length
    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {shown.map(m => <Text wrap="truncate">{m.pose === 'ziel' ? '⚑' : m.pose === 'fehler' ? '✗' : '▟█▙'} {m.task} <Text dimColor>{[m.model, POSES[m.pose as Pose], clockText(m.seconds)].filter(Boolean).join(' · ')}</Text></Text>)}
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
            <Svg source={figure(m.pose as Pose, tone, hatOf(m.type, hats), moves)} alt={POSES[m.pose as Pose]} width={45} height={35} isInteractive />
            <Text wrap="truncate">{m.task}</Text>
            <Text dimColor>{[m.model, POSES[m.pose as Pose], clockText(m.seconds)].filter(Boolean).join(' · ')}</Text>
          </Box>
        ))}
        {rest > 0 && <Text dimColor>und {rest} weitere</Text>}
        {await next(e)}
      </Box>
    )
  })
}
