// The crew's figure: a block body, stub arms and two pairs of legs, drawn in units on a 18 by 14 stage, feet on y 13.
export type Pose = 'denken' | 'suchen' | 'bauen' | 'laufen' | 'warten' | 'ziel' | 'fehler'
export type HatId = 'keiner' | 'samichlaus' | 'zauberer' | 'helm' | 'krone' | 'kopfhoerer'

export const POSES: Record<Pose, string> = {
  denken: 'überlegt', suchen: 'sucht', bauen: 'schreibt', laufen: 'führt aus', warten: 'wartet', ziel: 'fertig', fehler: 'Fehler',
}
export const TONES = {
  ton: { label: 'Ton', base: '#c07f5c', shade: '#9a6247' },
  terrakotta: { label: 'Terrakotta', base: '#d97757', shade: '#b1593b' },
  meer: { label: 'Meer', base: '#4f9da6', shade: '#377780' },
  moos: { label: 'Moos', base: '#7fa35b', shade: '#5f8040' },
  flieder: { label: 'Flieder', base: '#a08bd0', shade: '#7c67ad' },
} as const
export type ToneId = keyof typeof TONES

export const HATS: Record<HatId, { label: string; x: number; sink: number; rows: string[] }> = {
  keiner: { label: 'Kein Hut', x: 0, sink: 0, rows: [] },
  samichlaus: { label: 'Samichlaus', x: 1, sink: 0, rows: ['...rr.', '.rrrrw', 'wwwwww'] },
  zauberer: { label: 'Zauberhut', x: 0, sink: 0, rows: ['...pp...', '..pyp...', 'pppppppp'] },
  helm: { label: 'Bauhelm', x: 0, sink: 0, rows: ['..yyyy..', '.yyooyy.', 'yyyyyyyy'] },
  krone: { label: 'Krone', x: 1, sink: 0, rows: ['y.yy.y', 'yyyyyy'] },
  kopfhoerer: { label: 'Kopfhörer', x: -1, sink: 3, rows: ['.kkkkkkkk.', 'k........k', 'b........b', 'b........b'] },
}
const INK: Record<string, string> = { r: '#c8372d', w: '#fbf7ef', p: '#5b4a9c', y: '#f2c14e', o: '#cf8f2a', k: '#3a3945', b: '#6fb3c8' }

const r = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
const EYE = '#17120f'

const eyes = {
  open: (dx = 0) => `<g class="blink">${r(5 + dx, 6, 1, 1.5, EYE)}${r(10 + dx, 6, 1, 1.5, EYE)}</g>`,
  happy: () => [4.5, 9.5].map(x => r(x, 7, 0.5, 0.5, EYE) + r(x + 0.5, 6.5, 1, 0.5, EYE) + r(x + 1.5, 7, 0.5, 0.5, EYE)).join(''),
  shut: () => [[5, 1], [10.5, -1]].map(([x, d]) => [0, 0.5, 1, 0.5, 0].map((n, i) => r((x as number) + n * (d as number), 5.75 + i * 0.5, 0.5, 0.5, EYE)).join('')).join(''),
}

function hat(id: HatId): string {
  const h = HATS[id]
  return h.rows.map((row, y) => [...row].map((c, x) => (c === '.' ? '' : r(4 + h.x + x, 5 - h.rows.length + h.sink + y, 1, 1, INK[c] as string))).join('')).join('')
}

const LEGS = [4, 6, 9, 11]

/** One figure as SVG. Motion is CSS alone and rests in a whole pose. */
export function figure(pose: Pose, tone: ToneId, hatId: HatId, motion = true): string {
  const { base, shade } = TONES[tone]
  const body = r(4, 5, 8, 6, base)
  const legs = pose === 'laufen'
    ? `<g class="a">${LEGS.map((x, i) => r(x, 11, 1, i % 2 ? 2 : 1.5, base) + (i % 2 ? '' : r(x + 0.5, 12, 1, 0.5, base))).join('')}</g>`
    : LEGS.map(x => r(x, 11, 1, 2, base)).join('')
  const left = r(2, 7, 2, 2, base)
  const right = r(12, 7, 2, 2, base)
  const raised = r(11, 3.5, 2, 2, base)
  let front = ''
  let face = eyes.open()
  let arms = left + right
  if (pose === 'suchen') {
    face = eyes.open(0.5)
    front = `<g class="look">${r(14, 8, 1, 1, '#8a8f99')}${r(14.5, 5, 2, 0.5, '#8a8f99')}${r(14.5, 7.5, 2, 0.5, '#8a8f99')}${r(14, 5.5, 0.5, 2, '#8a8f99')}${r(16.5, 5.5, 0.5, 2, '#8a8f99')}${r(14.5, 5.5, 2, 2, '#bfe3ee')}</g>`
  }
  if (pose === 'bauen') {
    arms = left
    front = `<g class="hit">${raised}${r(13, 2, 0.75, 2.5, '#8b6a4a')}${r(12, 1, 3, 1.25, '#9aa0aa')}</g>`
  }
  if (pose === 'laufen') front = [0, 1, 2].map(i => `<g class="dust${i}">${r(0.5 + i * 0.8, 9 + i, 1, 0.5, '#9d968c')}</g>`).join('')
  if (pose === 'warten') {
    face = eyes.open(0.5)
    arms = left
    front = r(12.5, 9.5, 4.5, 3.5, '#dbe8f4') + r(13.25, 6.5, 3, 3, '#eef5fb') + r(12.5, 12.5, 4.5, 0.5, '#b9cfe3') + r(13.75, 4.5, 2, 1.5, '#34343c') + r(13, 6, 3.5, 0.5, '#34343c') + r(13.75, 7.25, 0.5, 0.5, EYE) + r(15.25, 7.25, 0.5, 0.5, EYE) + r(14.25, 8, 1.25, 0.5, '#e8864a') + r(14.5, 10.5, 0.5, 0.5, EYE)
  }
  if (pose === 'ziel') {
    face = eyes.happy()
    arms = left
    let cloth = ''
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 7; x += 1) cloth += r(12.75 + x * 0.6, 0.25 + y * 0.6 + (x > 2 ? 0.3 : 0), 0.6, 0.6, (x + y) % 2 ? '#fbfaf6' : '#1c1b1a')
    front = `<g class="wave">${raised}${r(12.25, 0, 0.5, 4, '#6a6660')}${cloth}</g>`
  }
  if (pose === 'fehler') {
    face = eyes.shut()
    front = r(15, 3, 1, 2.5, '#d9534a') + r(15, 6, 1, 1, '#d9534a')
  }
  const css = motion
    ? '<style>@keyframes blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.15)}}@keyframes bob{50%{transform:translateY(-.5px)}}@keyframes step{50%{transform:translateX(.5px)}}@keyframes hit{50%{transform:rotate(18deg)}}@keyframes look{50%{transform:translate(-.8px,.6px)}}@keyframes puff{50%{opacity:.2}}' +
      '.blink{animation:blink 4s infinite;transform-origin:8px 6.7px}.up{animation:bob 1.2s steps(2) infinite}.a{animation:step .8s steps(2) infinite}.hit{animation:hit .9s steps(3) infinite;transform-origin:12px 5px}.look{animation:look 2.4s ease-in-out infinite}.wave{animation:bob 1s steps(2) infinite}[class^=dust]{animation:puff 1s infinite}</style>'
    : ''
  const lively = pose === 'laufen' || pose === 'bauen' || pose === 'suchen'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 14" shape-rendering="crispEdges">${css}<g${lively ? ' class="up"' : ''}>${arms}${body}${r(4, 10.5, 8, 0.5, shade)}${face}${hat(hatId)}</g>${legs}${front}</svg>`
}
