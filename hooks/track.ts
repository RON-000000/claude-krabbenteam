import type { CrewPlan } from '../types'
import { figure } from './figure'
import type { Outfit, Pose } from './figure'

export const TRACK_W = 460
export const TRACK_H = 44
const GROUND = 38

export function poseOfPlan(p: CrewPlan, isWorking: boolean): Pose {
  if (p.state === 'done') return 'ziel'
  if (p.state === 'error') return 'fehler'
  if (p.state === 'asks') return 'reden'
  return isWorking && !p.isOld ? 'laufen' : 'warten'
}

const place = (svg: string, x: number, h: number) => svg.replace('<svg xmlns="http://www.w3.org/2000/svg" ', `<svg x="${x}" y="${GROUND - h}" width="${h * 1.25}" height="${h}" `)

/** The way of a plan: a stone per step, a pennant on each one done, the crab where it stands and the goal at the end. */
export function track(p: CrewPlan, outfit: Outfit, tint: string, pose: Pose, motion: boolean): string {
  const n = p.steps.length
  const x = (i: number) => 26 + (i * (TRACK_W - 78)) / Math.max(1, n)
  const lead = p.steps.findIndex(s => s.status === 'active' || s.status === 'failed')
  const open = p.steps.findIndex(s => s.status === 'open')
  const at = p.state === 'done' ? n : lead >= 0 ? lead : open >= 0 ? open : n
  let out = `<rect x="8" y="${GROUND}" width="${TRACK_W - 16}" height="3" class="way"/><rect x="8" y="${GROUND}" width="${Math.max(0, x(at) - 8)}" height="3" fill="${tint}"/>`
  p.steps.forEach((s, i) => {
    const isStage = i > 0 && s.stage !== p.steps[i - 1]?.stage
    if (isStage) out += `<rect x="${(x(i) + x(i - 1)) / 2 - 1}" y="${GROUND - 8}" width="2" height="8" class="post"/>`
    if (i === at && p.state !== 'done') return
    out += s.status === 'done'
      ? `<rect x="${x(i)}" y="${GROUND - 12}" width="2" height="12" class="post"/><path d="M${x(i) + 2} ${GROUND - 12}h4v2h4v2h-4v2h-4z" fill="${s.status === 'done' ? '#4fa565' : tint}"/>`
      : `<rect x="${x(i) - 2}" y="${GROUND - 4}" width="6" height="4" class="stone"/>`
  })
  // The goal: a flag of its own until the crab holds one up.
  if (p.state !== 'done') {
    const gx = x(n) + 14
    out += `<rect x="${gx}" y="${GROUND - 24}" width="2" height="24" class="post"/>` + Array.from({ length: 24 }, (_, i) => `<rect x="${gx + 2 + (i % 6) * 3}" y="${GROUND - 24 + Math.floor(i / 6) * 3}" width="3" height="3" fill="${((i % 6) + Math.floor(i / 6)) % 2 ? '#f4f1ea' : '#26252b'}"/>`).join('')
  }
  out += place(figure(pose, { ...outfit, sky: 'keiner' }, motion), x(at) - 16, 36)
  const css = '.way{fill:#8d8a99;opacity:.35}.post{fill:#8d8a99}.stone{fill:#8d8a99;opacity:.6}'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TRACK_W} ${TRACK_H}" shape-rendering="crispEdges"><style>${css}</style>${out}</svg>`
}
