export type CrewMember = { id: string; task: string; type: string; model: string; pose: string; seconds: number; endedAt: number }

declare module 'claude-code' {
  interface PluginState {
    krabbenteam: { crew: Shaped<CrewMember[]> }
  }
}
