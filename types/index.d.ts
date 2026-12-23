export type CrewMember = {
  id: string
  task: string
  model: string
  pose: string
  seconds: number
  endedAt: number
  character: string
  tone: string
}
export type CrewMoment = { season: string; feast?: string; hour: string; isWeekend: boolean; isNight: boolean; weather?: 'sonne' | 'wolken' | 'nebel' | 'regen' | 'schnee' | 'gewitter' | 'wind' }

declare module 'claude-code' {
  interface PluginState {
    krabbenteam: { crew: Shaped<CrewMember[]>; moment: Shaped<CrewMoment>; dice: number }
  }
}
