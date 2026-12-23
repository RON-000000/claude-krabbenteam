export type CrewMember = {
  id: string
  task: string
  model: string
  pose: string
  /** What it is at, such as the file it reads; '' where nothing is known. */
  detail: string
  seconds: number
  endedAt: number
  character: string
  tone: string
}
export type CrewMoment = { season: string; feast?: string; hour: string; isWeekend: boolean; isNight: boolean; weather?: 'sonne' | 'wolken' | 'nebel' | 'regen' | 'schnee' | 'gewitter' | 'wind' }

export type CrewStep = { title: string; stage: string; status: 'open' | 'active' | 'done' | 'failed' }
export type CrewPlan = {
  id: string
  source: 'app' | 'bar'
  title: string
  steps: CrewStep[]
  state: 'running' | 'asks' | 'error' | 'done'
  note: string
  endedAt: number
  /** The person has moved on, and no call has touched the plan since. */
  isOld?: boolean
  /** Left open and off the screen; kept, since a short call may take it up again. */
  isAway?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    krabbenteam: { crew: Shaped<CrewMember[]>; moment: Shaped<CrewMoment>; dice: number; plans: Shaped<CrewPlan[]>; isListed: boolean; isCrewListed: boolean; ownsBars: boolean; favorite: string }
  }
}
