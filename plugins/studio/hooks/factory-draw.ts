// Draws the factory as one isometric scene, cut into the tiles a person can click.
// Pure: the same floor gives the same markup, so the running animation is left alone
// until something really changes.
import type { Crate, Doc, Floor, Place, Station, Worker } from '../types'

import { DOCS_SHOWN, STATIONS, badge, docsAt, stationOf, toGo } from './factory-logic'
import { chatOf, stopsOf } from './factory-talk'
import type { Stop } from './factory-talk'

type Point = [number, number]
type Rect = [left: number, top: number, right: number, bottom: number]

// ---- The view ----------------------------------------------------------------
// World: x runs down to the right, y down to the left, z up. Departments stand on a grid
// of 254, which puts them 220 apart on screen, each in a column of tiles.

const GRID = 254
const COS = Math.cos(Math.PI / 6)
const LEFT = -350
const TOP = -368
const COLUMN = 225
const BOTTOM = 598

const n1 = (v: number) => Math.round(v * 10) / 10
const iso = (x: number, y: number, z = 0): Point => [(x - y) * COS, (x + y) / 2 - z]
const at = (x: number, y: number, z = 0) => iso(x, y, z).map(n1).join(' ')

/** Lays flat artwork on the ground (or on a level z), in world units. */
const flat = (z: number) => `matrix(.866 .5 -.866 .5 0 ${n1(-z)})`
/** Stands artwork up along x, facing the lower left; its origin is the top left corner. */
const wall = (x: number, y: number, z: number) => `matrix(.866 .5 0 1 ${at(x, y, z)})`

export type Tile = { key: string; place: Place; column: number; top: number; bottom: number }
/** Column by column, top to bottom. Together they cover the scene exactly. */
export const TILES: Tile[] = [
  { key: 'product', place: 'product', column: 0, top: TOP, bottom: -19 },
  { key: 'shipped', place: 'shipped', column: 0, top: -19, bottom: 268 },
  { key: 'rest', place: 'rest', column: 0, top: 268, bottom: BOTTOM },
  { key: 'queue', place: 'queue', column: 1, top: TOP, bottom: 108 },
  { key: 'ci', place: 'ci', column: 1, top: 108, bottom: 380 },
  { key: 'rest-2', place: 'rest', column: 1, top: 380, bottom: BOTTOM },
  { key: 'plan', place: 'plan', column: 2, top: TOP, bottom: 236 },
  { key: 'review', place: 'review', column: 2, top: 236, bottom: BOTTOM },
  { key: 'build', place: 'build', column: 3, top: TOP, bottom: BOTTOM },
]

/** A piece of the scene and the part of the screen it can touch, so a tile holds only its own. */
type Piece = { svg: string; box: Rect | Rect[] | null }

// ---- Solids ------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const poly = (cls: string, points: string[]) => `<path class="${cls}" d="M${points.join('L')}z"/>`

/** A block: one outline in its colour, then a light shade on its left face and a dark one on its right. */
function block(cls: string, x: number, y: number, z: number, dx: number, dy: number, dz: number): string {
  // Relative moves: along x, along y, and up. A shape that is only filled closes itself.
  const [ax, ay, bx, by, h] = [dx * COS, dx / 2, dy * COS, dy / 2, dz].map(n1) as [number, number, number, number, number]
  const top = z + dz
  return (
    `<path class="${cls}" d="M${at(x, y, top)}l${ax} ${ay}v${h}l${-bx} ${by} ${-ax} ${-ay}v${-h}"/>` +
    `<path class="sl" d="M${at(x, y + dy, top)}l${ax} ${ay}v${h}l${-ax} ${-ay}"/>` +
    `<path class="sr" d="M${at(x + dx, y + dy, top)}l${bx} ${-by}v${h}l${-bx} ${by}"/>`
  )
}

const shadow = (x: number, y: number, dx: number, dy: number) =>
  `<rect class="shade" transform="${flat(0)}" x="${n1(x)}" y="${n1(y)}" width="${n1(dx)}" height="${n1(dy)}" rx="5"/>`

/** Parts that are drawn many times, moving ones too: each tile holds them once and points to them. */
const PARTS: Record<string, string> = {}
function part(id: string, svg: string): string {
  PARTS[id] = svg
  return `<use href="#${id}"/>`
}

/** The parts a drawing points to, those inside other parts included. */
function partsOf(svg: string): string {
  const used = new Set<string>()
  const follow = (from: string) => {
    for (const [, id = ''] of from.matchAll(/href="#([\w-]+)"/g)) {
      if (used.has(id)) continue
      used.add(id)
      follow(PARTS[id] ?? '')
    }
  }
  follow(svg)
  return used.size > 0 ? `<defs>${[...used].map(id => `<g id="${id}">${PARTS[id]}</g>`).join('')}</defs>` : ''
}

// ---- The belt ----------------------------------------------------------------

const BELT_Z = 24
// In two runs, so what stands behind the second is drawn between them.
const RUNS = [
  { d: `M-404 0H560a50 50 0 0 1 50 50V${GRID - 50}`, dash: 0 },
  // The first run is 964 + 78.5 + 154 long: the treads carry on from there.
  { d: `M610 ${GRID - 50}a50 50 0 0 1-50 50H-64`, dash: -1196.5 },
]

function belt(run: (typeof RUNS)[number], isRunning: boolean): string {
  const id = `belt${RUNS.indexOf(run)}`
  part(id, `<path d="${run.d}"/>`)
  // Its side is the same path, stacked: each step holds the one below it twice, that much higher.
  const twice = (name: string, of: string, up: number) => part(name, `<use href="#${of}"/><use href="#${of}" transform="translate(-${up} -${up})"/>`)
  twice(`${id}a`, id, 2)
  twice(`${id}b`, `${id}a`, 4)
  twice(`${id}c`, `${id}b`, 8)
  return (
    `<g class="side" transform="${flat(0)}">${twice(`${id}d`, `${id}c`, 10)}</g><g class="top"><use href="#${id}" transform="${flat(BELT_Z)}"/></g>` +
    `<path class="tread${isRunning ? ' run' : ''}" transform="${flat(BELT_Z)}" stroke-dashoffset="${run.dash}" style="--from:${run.dash}px;--to:${run.dash - 24}px" d="${run.d}"/>`
  )
}

/** The part of the screen a belt takes up, in steps along it. */
const beltBox = (row: number): Rect[] => {
  const xs = Array.from({ length: 18 }, (_, i) => -404 + i * 60).filter(x => row === 0 || x >= -100)
  return [...xs.map((x): Rect => bounds(x, row * GRID - 32, 64, 64, 0, BELT_Z)), bounds(530, 0, 112, GRID + 32, 0, BELT_Z)]
}

export const GROUND: Record<Station, Point> = {
  product: [-GRID, 0],
  queue: [0, 0],
  plan: [GRID, 0],
  build: [GRID * 2, 0],
  review: [GRID * 2, GRID],
  ci: [GRID, GRID],
  shipped: [0, GRID],
}
const BEND: Point[] = [
  [560, 0],
  [596, 14],
  [610, 50],
  [610, GRID - 50],
  [596, GRID - 14],
  [560, GRID],
]

/** Painted on the belt between two departments: the way work goes. */
export const ARROWS = STATIONS.slice(1).map(({ id: to }, i) => {
  const from = STATIONS[i]?.id ?? to
  const [p, q] = [GROUND[from], GROUND[to]]
  // Engineering and Review are joined by the bend, at its far right.
  const isRound = p[1] !== q[1]
  const [mx, my] = isRound ? [610, (p[1] + q[1]) / 2] : [(p[0] + q[0]) / 2, p[1]]
  const [dx, dy] = isRound ? [0, 9] : [Math.sign(q[0] - p[0]) * 9, 0]
  return { from, to, tail: [mx - dx, my - dy] as Point, tip: [mx + dx, my + dy] as Point }
})
const arrow = ({ tail, tip }: (typeof ARROWS)[number]) => {
  const [wx, wy] = tail[0] === tip[0] ? [15, 0] : [0, 15]
  return `<path class="arrow" transform="${flat(BELT_Z)}" d="M${tail[0] - wx} ${tail[1] - wy}L${tip[0]} ${tip[1]}L${tail[0] + wx} ${tail[1] + wy}"/>`
}

const order = (s: Station) => STATIONS.findIndex(x => x.id === s)

/** The way along the belt between two stations, round the bend where it has to. */
function route(from: Station, to: Station): Point[] {
  if (order(from) > order(to)) return route(to, from).reverse()
  const isRound = order(from) < order('review') && order(to) >= order('review')
  return [GROUND[from], ...(isRound ? BEND : []), GROUND[to]]
}

/** Keyframes that bring a crate from where it stood to where it stands (`end`). */
function slide(name: string, from: Station, to: Station, end: Point): string {
  const points = route(from, to)
  points[points.length - 1] = end
  const legs = points.map((p, i) => {
    const q = points[i - 1]
    return q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0
  })
  const total = legs.reduce((a, b) => a + b, 0) || 1
  const [ex, ey] = iso(...end)
  let gone = 0
  const steps = points.map((p, i) => {
    gone += legs[i] ?? 0
    const [x, y] = iso(...p)
    return `${Math.round((gone / total) * 100)}%{transform:translate(${Math.round(x - ex)}px,${Math.round(y - ey)}px)}`
  })
  return `@keyframes ${name}{${steps.join('')}}`
}

/** Side by side on the belt. Two more stack on top, but not in the queue, which has its rack, nor in front of the truck. */
const CRATES_SHOWN = 3
const SLIDES = 2

/** The office's back wall. */
const WALL_Y = -130
const WALL_HEIGHT = 108
/** Rooftops over the wall, pale: from left to right, each its left side, top and width on screen. */
const TOWN = ([[70, -300, 40], [112, -330, 34], [150, -286, 52], [206, -318, 30], [240, -262, 58], [302, -300, 42], [348, -236, 50], [402, -276, 36], [442, -210, 56], [502, -250, 48]] as const).map(([x, y, w]) => `M${x} ${y}h${w}v400h-${w}z`).join('')
const WINDOWS = [-254, 8, 248]
const SIGN_HEIGHT = 28
const STACKED = 2

/** The crates of a department that are drawn, in drawing order: along the belt, then two on top. */
function standing(id: Station, floor: Floor): { c: Crate; x: number; y: number; z: number }[] {
  const [x, y] = GROUND[id]
  const all = floor.crates.filter(c => c.station === id)
  const shown = all.slice(0, id === 'queue' || id === 'shipped' ? CRATES_SHOWN : CRATES_SHOWN + STACKED)
  const across = Math.min(shown.length, CRATES_SHOWN)
  return shown.map((c, k) => {
    const isUp = k >= CRATES_SHOWN
    return { c, x: x + (isUp ? k - CRATES_SHOWN - 0.5 : k - (across - 1) / 2) * 56, y, z: BELT_Z + (isUp ? 42 : 0) }
  })
}

/** The documents in Product & Design that are drawn, along the belt. The manager asks after the last one. */
function shelved(floor: Floor): { d: Doc; x: number; y: number }[] {
  const [x, y] = GROUND.product
  const shown = docsAt(floor).slice(0, DOCS_SHOWN)
  return shown.map((d, k) => ({ d, x: x + (k - (shown.length - 1) / 2) * 56, y }))
}

/** The scene's size, in the units of its drawing. */
export const SIZE = { width: 4 * COLUMN, height: BOTTOM - TOP }
/** `inside`: what the button shows. Nothing, or a frame round the open box. */
export type Hit = { number: number; title: string; x: number; y: number; width: number; height: number; inside: string }
/** The app takes widths in whole percents only. */
const PERCENT = SIZE.width / 100
/** Where to click for each drawn crate, from the scene's top left; of two that overlap, the later one is in front. */
export const boxesOn = (floor: Floor, opened: number | null = null): Hit[] =>
  STATIONS.flatMap(({ id }) =>
    standing(id, floor).map(({ c, x, y, z }) => {
      const [sx, sy] = iso(x, y, z)
      const isOpen = c.number === opened
      const width = isOpen ? 10 * PERCENT : 7 * PERCENT
      const left = Math.round((sx - LEFT - width / 2) / PERCENT) * PERCENT
      const top = sy - TOP - 68
      // Its outline, put exactly round the crate although the button stands on a whole percent.
      const frame = `<path transform="translate(${n1(sx - LEFT - left)} 68)" d="M0-65L40-42V0L0 23-40 0V-42z" fill="#e8590c" fill-opacity=".18" stroke="#e8590c" stroke-width="5" stroke-linejoin="round"/>`
      return { number: c.number, title: c.title, x: n1(left), y: n1(top), width, height: isOpen ? 94 : 86, inside: isOpen ? frame : '' }
    }),
  )

const TAPE = `<rect class="tape" transform="${flat(42)}" x="-5" y="-23" width="10" height="46"/>`

function crate(c: Crate, x: number, y: number, z: number): string {
  const tone = c.station === 'ci' ? 'bad' : c.station === 'shipped' ? 'done' : 'wood'
  const move = c.from ? ` style="animation:move${c.number} 3s ease-in-out both"` : ''
  return (
    `<g${move}><g transform="translate(${at(x, y, z)})">${part(`crate-${tone}`, block(tone, -23, -23, 0, 46, 46, 42) + TAPE)}` +
    `<text class="no${c.number > 999 ? ' long' : ''}" transform="${wall(-23, 23, 42)}" x="23" y="28">#${c.number}</text></g></g>`
  )
}

/** An app's screen in outline, 17 by 28: a picture, a line of text and a button. */
const PHONE = `<rect class="monitor" width="17" height="28" rx="3"/><rect class="page" x="2" y="3" width="13" height="22"/><rect class="n3" x="4" y="5" width="9" height="7"/><path class="print" d="M4 15h9"/><rect class="design" x="4" y="19" width="9" height="4"/>`

/** An intent, a design or a spec: a sheet of paper standing on the belt, its kind on its heading. A design shows a screen. */
function paper(kind: Doc['kind'], x: number, y: number): string {
  const lines = kind === 'design' ? 'M27 26h11M27 33h8M27 40h11' : [24, 31, 38, 45].map((v, i) => `M7 ${v}h${[30, 26, 30, 17][i]}`).join('')
  const screen = kind === 'design' ? `<g transform="translate(6 21)">${PHONE}</g>` : ''
  const sheet = part(`doc-${kind}`, `${block('sheets', -22, -5, 0, 44, 9, 54)}<g transform="${wall(-22, 4, 54)}"><path class="page" d="M1 1H34L43 10V53H1z"/><path class="fold" d="M34 1V10H43z"/><rect class="${kind}" x="5" y="6" width="25" height="11" rx="2"/><path class="print" d="${lines}"/>${screen}</g>`)
  return `<g transform="translate(${at(x, y, BELT_Z)})">${sheet}</g>`
}

// ---- The machines, one kind per department ---------------------------------------

const MACHINE: Record<Station, (x: number, y: number, isOn: boolean, floor: Floor) => string> = {
  // Where ideas start: a board with a sketch of who does what, and notes on it.
  product: (x, y) =>
    block('dark', x + 8, y + 26, 0, 6, 12, 8) +
    block('dark', x + 96, y + 26, 0, 6, 12, 8) +
    block('whiteboard', x, y + 28, 6, 110, 7, 68) +
    `<g transform="${wall(x, y + 35, 74)}"><circle class="persona" cx="22" cy="22" r="6"/><path class="persona" d="M11 42q0-11 11-11t11 11"/><path class="string" d="M42 30H62M56 25l6 5-6 5"/>` +
    [[70, 10, 'n1'], [88, 10, 'n2'], [70, 28, 'n3'], [88, 28, 'n1'], [70, 46, 'n2']].map(([u, v, c]) => `<rect class="${c}" x="${u}" y="${v}" width="14" height="13"/>`).join('') +
    `</g>`,
  // A rack holding the tickets that don't fit on the belt.
  queue: (x, y, _, floor) => {
    const waiting = floor.crates.filter(c => c.station === 'queue').length - CRATES_SHOWN
    const boxes = (from: number, z: number) =>
      [0, 1, 2].map(k => (from + k < waiting ? block('wood', x + 6 + k * 34, y + 10, z, 26, 26, 22) : '')).join('')
    const posts = (py: number) => [0, 100].map(k => block('steel', x + k, py, 0, 6, 6, 76)).join('')
    const isWaiting = floor.crates.some(c => c.station === 'queue')
    return (
      posts(y) + block('steel', x, y, 8, 106, 44, 5) + boxes(0, 13) + block('steel', x, y, 42, 106, 44, 5) + boxes(3, 47) + posts(y + 38) +
      `<circle class="clock" ${spot(x + 64, WALL_Y, 88)} r="13"/><path class="hand" d="M${at(x + 64, WALL_Y, 88)}l5 3"/>` +
      `<path class="hand${isWaiting ? ' ticking-clock' : ''}" d="M${at(x + 64, WALL_Y, 88)}v-9"/>` +
      shadow(x + 122, y + 26, 44, 34) + block('leg', x + 124, y + 28, 0, 38, 28, 5) +
      block('kraft', x + 127, y + 31, 5, 16, 22, 14) + block('kraft', x + 145, y + 31, 5, 14, 22, 20) + block('kraft', x + 128, y + 33, 19, 14, 16, 10)
    )
  },
  // A wall-sized blueprint.
  plan: (x, y, isOn) =>
    block('dark', x + 8, y + 26, 0, 6, 12, 10) +
    block('dark', x + 96, y + 26, 0, 6, 12, 10) +
    block('blue', x, y + 28, 8, 110, 8, 66) +
    `<path class="plot${isOn ? ' drawing' : ''}" transform="${wall(x, y + 36, 74)}" pathLength="100" d="M10 54V12h36v18h22V12h32v42zM46 30v24M68 30v24"/>` +
    `<g transform="${wall(x, y + 36, 74)}"><path class="string" d="M20 20L56 42 88 22"/>` +
    [[14, 14, 'n1'], [50, 37, 'n2'], [82, 16, 'n3'], [26, 42, 'n3']].map(([u, v, c]) => `<rect class="${c}" x="${u}" y="${v}" width="12" height="12"/>`).join('') +
    `</g>` +
    shadow(x + 122, y + 22, 28, 28) + block('dark', x + 124, y + 24, 0, 24, 24, 20) +
    [[127, 27, 34], [137, 30, 42], [130, 38, 28]].map(([u, v, h]) => block('sheets', x + (u as number), y + (v as number), 20, 6, 6, h as number)).join(''),
  // A desk with two screens, dark while nobody codes, and the coffee machine that keeps it going.
  build: (x, y, isOn) =>
    shadow(x - 4, y + 4, 76, 46) +
    block('desk', x, y + 6, 0, 68, 40, 26) +
    [4, 36].map(k => block('dark', x + k + 10, y + 16, 26, 8, 5, 8) + block('dark', x + k, y + 15, 32, 29, 5, 24) +
      `<g transform="${wall(x + k, y + 20, 56)}"><rect class="monitor${isOn ? ' on' : ''}" x="2.5" y="2.5" width="24" height="18"/>${isOn ? '<path class="c1" stroke-width="2" d="M5 7h9"/><path class="c2" stroke-width="2" d="M8 11h14"/><path class="c3" stroke-width="2" d="M8 15h8"/>' : ''}</g>`).join('') +
    block('dark', x + 76, y + 22, 0, 32, 30, 22) +
    block('steel', x + 76, y + 22, 22, 32, 12, 40) +
    block('steel', x + 76, y + 34, 48, 32, 18, 14) +
    `<circle class="led${isOn ? ' ok busy' : ''}" ${spot(x + 84, y + 52, 55)} r="3"/>` +
    (isOn ? `<path class="drip" d="M${at(x + 94, y + 43, 47)}v12"/>` : '') +
    mug(x + 94, y + 43, 22),
  // A big screen with the diff being checked, and a tray with a sheaf for every open PR.
  review: (x, y, isOn, floor) => {
    const pulls = Math.min(countAt('review', floor), 7)
    const lines: [string, number, number][] = [['add', 40, 3], ['del', 28, 0], ['add', 46, 6], ['ctx', 34, 0], ['add', 30, 3]]
    return (
      block('dark', x + 46, y + 26, 0, 16, 14, 30) +
      block('dark', x, y + 26, 28, 110, 10, 66) +
      `<g transform="${wall(x, y + 36, 94)}"><rect class="screen" x="6" y="6" width="98" height="54" rx="3"/>` +
      lines
        .map(([kind, width, indent], k) => {
          const v = 14 + k * 10
          const sign = kind === 'add' ? `<path class="tick${isOn ? ' ticking' : ''}" style="animation-delay:${n1(k * 0.5)}s" d="M12 ${v}l3.5 3.5 6-7"/>` : ''
          return `<rect class="${kind}-row" x="26" y="${v - 4}" width="74" height="8"/><path class="${kind}" d="M${30 + indent} ${v}h${width}"/>${sign}`
        })
        .join('') +
      `</g>` +
      shadow(x + 120, y + 20, 36, 32) + block('leg', x + 122, y + 22, 0, 30, 28, 22) +
      Array.from({ length: pulls }, (_, k) => block('sheets', x + 125 + (k % 2) * 2, y + 25 + (k % 3), 22 + k * 5, 22, 20, 3)).join('')
    )
  },
  // Test racks: their lights go red when a ticket's checks fail.
  ci: (x, y, isOn, floor) => {
    const isRed = floor.crates.some(c => c.station === 'ci')
    const tone = isRed ? 'fail' : 'ok'
    const racks = [0, 38, 76]
      .map(
        (k, i) =>
          block('dark', x + k, y + 6, 0, 32, 34, 82) +
          `<g transform="${wall(x + k, y + 40, 82)}">` +
          [12, 26, 40, 54]
            .map((v, j) => `<path class="slot" d="M5 ${v}h14"/><circle class="led ${tone}${isOn ? ' busy' : ''}" style="animation-delay:${((i * 3 + j * 5) % 7) * 0.13}s" cx="26" cy="${v}" r="2.6"/>`)
            .join('') +
          `</g>`,
      )
      .join('')
    return (
      `<path class="cable" transform="${flat(1)}" d="M${x + 20} ${y + 44}v18h46M${x + 56} ${y + 44}v11h34M${x + 96} ${y + 44}v24"/>` +
      racks +
      `<g transform="matrix(.866 -.5 0 1 ${at(x + 108, y + 40, 82)})"><circle class="fan" cx="17" cy="20" r="11"/><path class="blades${isOn ? ' spin' : ''}" d="M17 11V29M8 20H26"/>` +
      `<path class="slot" d="M7 44h20M7 52h20M7 60h20"/></g>` +
      // Its light turns only while a ticket's checks are failing.
      block('dark', x + 46, y + 15, 82, 14, 14, 4) +
      `<path class="beacon${isRed ? ' alarm' : ''}" d="M${at(x + 53, y + 22, 86)}m-7 0v-6a7 7 0 0 1 14 0v6a7 3.5 0 0 1-14 0z"/>` +
      (isRed ? `<circle class="glare" ${spot(x + 53, y + 22, 93)} r="17"/>` : '')
    )
  },
  // A trolley with what went out, the finish flag once something did, and the printer.
  shipped: (x, y, _, floor) =>
    shadow(x - 2, y + 4, 100, 46) +
    [[12, 12], [80, 12], [12, 44], [80, 44]].map(([u, v]) => `<circle class="wheel" ${spot(x + (u as number), y + (v as number), 5)} r="5"/>`).join('') +
    block('steel', x + 2, y + 8, 10, 90, 38, 4) +
    (countAt('shipped', floor) > 0
      ? `<g class="parcels">${([[10, 28, 18], [42, 24, 26], [70, 18, 14]] as const).slice(0, countAt('shipped', floor)).map(([u, a, c]) => block('kraft', x + u, y + 12, 14, a, 28, c)).join('')}</g>`
      : '') +
    (floor.shipped > 0
      ? block('steel', x + 1, y + 8, 14, 4, 4, 84) +
        `<g transform="${wall(x + 5, y + 12, 98)}"><g class="flagcloth"><rect class="cloth" width="35" height="21"/><path class="checks" d="M0 0h8.75v7H0zM17.5 0h8.75v7H17.5zM8.75 7h8.75v7H8.75zM26.25 7H35v7H26.25zM0 14h8.75v7H0zM17.5 14h8.75v7H17.5z"/></g></g>`
      : '') +
    shadow(x + 112, y + 6, 46, 46) +
    block('printer', x + 114, y + 8, 0, 40, 38, 40) +
    block('dark', x + 114, y + 8, 40, 40, 38, 5) +
    `<g transform="${wall(x + 114, y + 46, 40)}"><rect class="slotbox" x="5" y="8" width="30" height="7"/><path class="paper" d="M9 11h22v11h-22z"/><circle class="led" cx="35" cy="4" r="2"/></g>`,
}

/** Paper falling where a ticket has just shipped: once, as its crate arrives. */
function confetti(x: number, y: number): string {
  const [cx, cy] = iso(x, y, BELT_Z + 60).map(n1) as Point
  return Array.from({ length: 18 }, (_, i) => {
    const angle = (i * 137.5 * Math.PI) / 180
    const reach = 26 + (i % 5) * 9
    return `<rect class="confetti n${(i % 3) + 1}" style="--x:${Math.round(Math.cos(angle) * reach)}px;--y:${Math.round(Math.sin(angle) * reach * 0.5)}px;animation-delay:${n1(2.7 + (i % 4) * 0.12)}s" x="${cx}" y="${cy}" width="5" height="7"/>`
  }).join('')
}

function spot(x: number, y: number, z: number): string {
  const [cx, cy] = iso(x, y, z)
  return `cx="${n1(cx)}" cy="${n1(cy)}"`
}

/** The length of a sign's words in its own units. */
const wordsWide = (text: string) => [...text].reduce((sum, c) => sum + (/[iljrt·. ]/.test(c) ? 6.5 : /[mwMWR]/.test(c) ? 15 : 11.5), 0)

/** A nameplate, standing on the floor or hung at a height. */
function plate(x: number, y: number, z: number, width: number, text: string, isPicked: boolean, lamp: string): string {
  return (
    block(isPicked ? 'plate picked' : 'plate', x, y, z, width, 6, SIGN_HEIGHT) +
    `<text class="name" transform="${wall(x, y + 6, z + SIGN_HEIGHT)}" x="${width / 2 - (lamp ? 7 : 0)}" y="21">${esc(text)}</text>` +
    (lamp ? `<circle class="lamp ${lamp}" ${spot(x + width - 11, y + 6, z + SIGN_HEIGHT / 2)} r="5"/>` : '')
  )
}

/** The part of the screen a block takes up, between the heights z and top. */
function bounds(x: number, y: number, dx: number, dy: number, z: number, top: number): Rect {
  return [iso(x, y + dy)[0], iso(x, y)[1] - top, iso(x + dx, y)[0], iso(x + dx, y + dy)[1] - z]
}

export type Sign = { place: Place; text: string; lamp: string; x: number; y: number; z: number; width: number }
/**
 * Where each department's sign is. The back row has them on the wall, over its machines: in front
 * they would stand behind the machines of the front row. The front row has them on the floor.
 */
export function signsOf(floor: Floor): Sign[] {
  const signs = STATIONS.map(({ id, label }): Sign => {
    const [x, y] = GROUND[id]
    const here = floor.workers.filter(w => stationOf(w, floor) === id)
    const lamp = here.some(w => w.state === 'waiting') ? 'stop' : here.length > 0 ? 'on' : ''
    const count = countAt(id, floor)
    const text = count > 0 ? `${label} · ${count}` : label
    const width = Math.max(90, Math.round(wordsWide(text)) + (lamp ? 38 : 24))
    if (y > 0) return { place: id, text, lamp, x: x + 12, y: y + 134, z: 0, width }
    // Over the middle of its boxes as seen on screen; the wall's visible part ends right of Engineering.
    const middle = id === 'product' ? x - 66 : x - 100
    // The first one hangs furthest up: any further left and it would leave the picture.
    const first = 2 * (TOP + 4 + 76 + SIGN_HEIGHT) - WALL_Y
    return { place: id, text, lamp, x: Math.max(first, Math.min(middle - width / 2, 500 - width)), y: WALL_Y, z: 76, width }
  })
  const resting = floor.workers.filter(w => stationOf(w, floor) === null).length
  return [...signs, { place: 'rest', text: resting > 0 ? `Lounge · ${resting}` : 'Lounge', lamp: '', x: 300, y: 604, z: 0, width: 176 }]
}

/** The part of the screen a sign takes up. */
export const signBox = ({ x, y, z, width }: Sign): Rect => bounds(x, y, width, 6, z, z + SIGN_HEIGHT)
/** The same in slices: a sign hangs at a slant, so there is room under its far end. */
export const signSlices = ({ x, y, z, width }: Sign): Rect[] => Array.from({ length: 6 }, (_, i) => bounds(x + (i * width) / 6, y, width / 6, 6, z, z + SIGN_HEIGHT))
/** The part of the scene that is drawn. */
export const VIEW: Rect = [LEFT, TOP, LEFT + SIZE.width, BOTTOM]

/** A platform: its shadow, its floor and, for a department, the carpet. The one shape is shared and takes each colour. */
function pad(x: number, y: number, dx: number, dy: number, isPicked: boolean, tint = ''): string {
  const shape = `pad${dx}`
  part(shape, `<rect transform="${flat(0)}" width="${dx}" height="${dy}" rx="14"/>`)
  const layer = (z: number, cls: string) => `<use href="#${shape}" class="${cls}" transform="translate(${at(x, y, z)})"/>`
  return layer(0, 'pad under') + layer(5, `pad${isPicked ? ' picked' : ''}`) + (tint ? layer(5, `tint ${tint}`) : '')
}

// ---- The workers ---------------------------------------------------------------
// A blocky Claude creature standing at (0,0), looking to the lower right at its work.

type Job = 'plan' | 'build' | 'review' | 'ci' | 'carry' | 'wait' | 'sleep'

const EYES = part(
  'eyes',
  `<g class="eyes">${[-13, 7].map(y => poly('eye', [at(15, y + 7, 32), at(15, y, 32), at(15, y, 22), at(15, y + 7, 22)])).join('')}</g>`,
)

const LEGS = part('legs', [
  [-13, -18],
  [5, -18],
  [-13, 9],
  [5, 9],
]
  .map(([x, y]) => block('clay', x as number, y as number, 0, 8, 9, 10))
  .join(''))
const BODY = part('body', block('clay', -15, -20, 9, 30, 40, 30))
const HAT = part('hat', block('hat', -17, -22, 39, 36, 44, 4) + block('hat', -11, -15, 43, 22, 30, 9))
const FAR_ARM = block('clay', -5, -28, 20, 10, 8, 9)
const NEAR_ARM = block('clay', -5, 20, 20, 10, 8, 9)

/** A hand that swings about the shoulder, drawn over the body. */
const hand = (cls: string, tool: string) => `<g class="${cls}">${block('clay', 4, 20, 18, 16, 8, 9)}${tool}</g>`

const GLASSES = `<path class="specs" d="M${at(16, 16, 33)}L${at(16, 4, 33)}L${at(16, 4, 20)}L${at(16, 16, 20)}zM${at(16, -4, 33)}L${at(16, -16, 33)}L${at(16, -16, 20)}L${at(16, -4, 20)}zM${at(16, 4, 29)}L${at(16, -4, 29)}"/>`

/** The lines on the screen: where each starts, how long it is and its colour. */
const CODE: [number, number, number, string][] = [
  [7, 8, 11, 'c1'],
  [10, 13, 18, 'c2'],
  [10, 18, 9, 'c3'],
  [21, 18, 10, 'c2'],
  [7, 23, 7, 'c1'],
]

/** A mug of coffee standing at (x,y,z), steaming. */
function mug(x: number, y: number, z: number): string {
  const [cx, cy] = iso(x, y, z).map(n1) as Point
  return (
    `<g transform="translate(${cx} ${cy})"><path class="steam" d="M-3-17q-4-4 0-8t0-8"/><path class="steam late" d="M3-17q-4-4 0-8t0-8"/>` +
    `<path class="mug-ear" d="M6-9.5q6 0 5 4t-6 3"/><path class="mug" d="M-7-12V-2q0 4 7 4t7-4V-12z"/>` +
    `<ellipse class="mug" cx="0" cy="-12" rx="7" ry="3.6"/><ellipse class="coffee" cx="0" cy="-12" rx="5.2" ry="2.4"/></g>`
  )
}

/** A desk with a screen on it. */
const DESK = () => part('desk', block('desk', 30, -24, 0, 44, 50, 14) + block('dark', 50, -19, 14, 8, 5, 6) + block('dark', 34, -20, 19, 40, 5, 32))
const DESK_SCREEN = `<g transform="${wall(34, -15, 51)}"><rect class="screen" x="3" y="3" width="34" height="26" rx="2"/>`

/** What the creature works on, in front of it. */
const WORK: Record<Job, string> = {
  plan:
    part('table', block('leg', 32, -20, 0, 40, 42, 18)) +
    `<rect class="sheet" transform="${flat(18)}" x="35" y="-17" width="34" height="36"/>` +
    `<path class="plot drawing" transform="${flat(18)}" pathLength="100" d="M40-10h24V12h-11V1h-13z"/>` +
    `<path class="ruler" transform="${flat(18)}" d="M36 17H66"/>` +
    [[64, -14], [68, -12], [66, -9]].map(([x, y], i) => `<path class="pencil p${i}" d="M${at(x as number, y as number, 18)}l${i - 1}-15"/>`).join('') +
    `<path class="cup" d="M${at(66, -12, 18)}m-6-7v7q0 3 6 3t6-3v-7z"/>` +
    // An idea, every few seconds.
    `<g class="idea"><path class="rays" d="M36-104v-6M50-99l4-4M56-86h6M22-99l-4-4M16-86h-6"/><circle class="bulb" cx="36" cy="-87" r="11"/><path class="bulbfoot" d="M32-75h8M33-71h6"/></g>` +
    `<path class="scrap" d="M${at(-46, 2, 0)}l5-4 5 3-1 5-6 1zM${at(-34, 24, 0)}l4-4 5 2 1 5-6 2z"/>` +
    hand('sketch', `<path class="pencil" d="M${at(18, 24, 24)}L${at(42, 6, 20)}"/>`),
  // Writes code at a desk, and stops now and then for a sip of coffee.
  build:
    DESK() +
    DESK_SCREEN +
    CODE.map(([x, y, width, cls], i) => `<path class="code ${cls}" style="animation-delay:${n1(i * 0.45)}s" d="M${x} ${y}h${width}"/>`).join('') +
    `</g>` +
    `<path class="keys" transform="${flat(14)}" d="M38-10V10M43-10V10M48-10V10"/>` +
    `<g class="typing far">${block('clay', 15, -12, 14, 22, 8, 7)}</g>` +
    `<g class="sip-arm"><g class="typing">${block('clay', 4, 20, 15, 24, 8, 7)}</g></g>` +
    `<g class="sip">${mug(46, 19, 14)}</g>`,
  review:
    part('table', block('leg', 32, -20, 0, 40, 42, 18)) +
    `<rect class="paper" transform="${flat(18)}" x="37" y="-17" width="30" height="36"/>` +
    `<path class="print" transform="${flat(18)}" d="M42-10h20M42-2h14M42 6h19M42 13h10"/>` +
    block('sheets', 34, -36, 0, 24, 13, 13) +
    // It passes: a tick lands on the page after each look over it.
    `<path class="pass" transform="${flat(18)}" pathLength="100" d="M43 1l5 7 11-15"/>` +
    hand('look', `<path class="handle" d="M${at(18, 24, 22)}l14 -3"/><circle class="lens" cx="${n1(iso(18, 24, 22)[0] + 26)}" cy="${n1(iso(18, 24, 22)[1] - 6)}" r="12"/>`),
  ci:
    block('bad', -58, 4, 0, 24, 12, 11) +
    `<path class="toolbar" d="M${at(-52, 10, 11)}v-6L${at(-40, 10, 17)}v6"/>` +
    block('dark', 36, -20, 0, 26, 42, 32) +
    `<g transform="${wall(36, 22, 32)}"><rect class="screen" x="3" y="6" width="20" height="12"/><rect class="bar" x="5" y="10" width="16" height="4"/></g>` +
    [[40, -14, 'b1'], [40, -6, 'b2'], [56, -14, 'b3']].map(([x, y, c]) => `<circle class="${c}" ${spot(x as number, y as number, 32)} r="2.6"/>`).join('') +
    `<circle class="dial" ${spot(49, 2, 40)} r="10"/><path class="needle" d="M${at(49, 2, 40)}v-8"/>` +
    hand('lever', `<path class="handle" d="M${at(22, 24, 22)}v-20"/><circle class="knob" cx="${n1(iso(22, 24, 22)[0])}" cy="${n1(iso(22, 24, 22)[1] - 21)}" r="5"/>`),
  carry: '',
  wait: '',
  sleep: '',
}

/** Everything about a creature but its letter: the same for all who do that job. */
function body(job: Job): string {
  if (job === 'sleep') {
    // On its mat: legs tucked in, eyes shut, hat off.
    const lids = [-13, 6].map(y => poly('eye', [at(15, y + 9, 13), at(15, y, 13), at(15, y, 10), at(15, y + 9, 10)])).join('')
    return (
      `<rect class="mat" transform="${flat(0)}" x="-25" y="-28" width="52" height="56" rx="6"/>` +
      `<g class="breathe">${part('asleep', block('clay', -15, -20, 0, 30, 40, 26) + block('blanket', -18, -23, 0, 14, 46, 28) + `<path class="hem" transform="${flat(28)}" d="M-7-23V23M-12-23V23"/>`)}${lids}` +
      `<path class="nightcap" d="M-9-33q3-20 20-17 8 2 9 10-6-5-10-1l-1 6q-9 6-18 2z"/><circle class="pom" cx="20" cy="-39" r="4"/></g>` +
      `<text class="zzz" x="30" y="-40">z</text><text class="zzz late" x="40" y="-52">z</text>`
    )
  }
  if (job === 'wait') {
    const up = block('clay', -5, -28, 32, 10, 8, 24)
    const up2 = block('clay', -5, 20, 32, 10, 8, 24)
    return (
      `${shadow(-16, -20, 34, 42)}<g class="hop">${LEGS}${up}${BODY}${EYES}${HAT}${up2}` +
      `<g class="call"><circle cx="0" cy="-88" r="17"/><text x="0" y="-79">!</text></g></g>`
    )
  }
  if (job === 'carry') {
    const arms = [-28, 20].map(y => block('clay', -5, y, 34, 10, 8, 20)).join('')
    return `${shadow(-16, -20, 34, 42)}<g class="pace">${LEGS}${BODY}${EYES}${arms}${block('wood', -17, -22, 54, 34, 44, 24)}</g>`
  }
  return `${shadow(-16, -20, 34, 42)}<g class="bob">${LEGS}${FAR_ARM}${BODY}${EYES}${job === 'review' ? GLASSES : ''}${HAT}</g>${WORK[job]}`
}

/** Where a creature's letter hangs. One that carries a box walks with it. */
const BADGE: Record<Job, Point> = { plan: [0, -72], build: [0, -72], review: [0, -72], ci: [0, -72], carry: [0, -96], wait: [34, -30], sleep: [-26, -30] }
const JOBS = Object.keys(BADGE) as Job[]
const BODIES = Object.fromEntries(JOBS.map(job => [job, part(`at-${job}`, body(job))])) as Record<Job, string>

function creature(job: Job, letter: string): string {
  const [x, y] = BADGE[job]
  const flag = `<circle class="flag" cx="${x}" cy="${y}" r="11"/><text class="letter" x="${x}" y="${y + 5}">${letter}</text>`
  return BODIES[job] + (job === 'carry' ? `<g class="pace">${flag}</g>` : flag)
}

function jobOf(w: Worker, station: Station | null): Job {
  if (w.state === 'waiting') return 'wait'
  if (w.state !== 'busy') return 'sleep'
  if (station === 'plan' || station === 'build' || station === 'review' || station === 'ci') return station
  return 'carry'
}

/** Up to three share a department, smaller the more they are. */
const TEAM: { scale: number; xs: number[] }[] = [
  { scale: 1, xs: [-24] },
  { scale: 0.78, xs: [-48, 24] },
  { scale: 0.6, xs: [-56, -4, 48] },
]
/** Places in the lounge, in the order they fill. The first have open space above, for the bubble of one that waits. */
const REST_SPOTS = [2, 3, 5, 6, 7, 0, 1, 4].map(k => 186 + k * 62)

/** A pane of glass between two departments, along y. */
const glassWall = (x: number, y: number, dy: number) =>
  `<path class="glass-wall" d="M${at(x, y)}L${at(x, y, 62)}L${at(x, y + dy, 62)}L${at(x, y + dy)}zM${at(x, y + dy / 2)}L${at(x, y + dy / 2, 62)}"/>`

/** A lamp on a stand, with the light it throws on the floor. */
const floorLamp = (x: number, y: number) =>
  `<ellipse class="pool" ${spot(x, y, 0)} rx="66" ry="36"/><path class="pole" d="M${at(x, y)}V${n1(iso(x, y, 74)[1])}"/><ellipse class="foot" ${spot(x, y, 0)} rx="9" ry="4.5"/>` +
  `<path class="lampshade" d="M${at(x, y, 72)}m-13 0l5-20h16l5 20q-13 6-26 0z"/>`

/** A window in the back wall. */
const pane = (x: number) =>
  `<g transform="${wall(x, WALL_Y, 100)}"><rect class="window" width="70" height="58"/><path class="frame" d="M35 0V58"/></g>`

const chair = (isFacing: boolean) =>
  part(isFacing ? 'chair-in' : 'chair-out', `<path class="pole" d="M0 0v-10"/>${isFacing ? block('seat', -9, -9, 10, 4, 18, 26) : ''}${block('seat', -9, -9, 10, 18, 18, 4)}${isFacing ? '' : block('seat', 6, -9, 10, 4, 18, 26)}`)

/** The meeting room, in the corner past the bend. */
const MEETING: Point = [752, 300]
const meetingRoom = () => {
  const [x, y] = MEETING
  return (
    `<rect class="carpet" transform="${flat(0)}" x="${x - 66}" y="${y - 96}" width="132" height="192" rx="12"/>` +
    `<g transform="translate(${at(x - 38, y - 44)})">${chair(true)}</g>` +
    STAFF.slice(0, 1).map(staff).join('') +
    shadow(x - 24, y - 64, 54, 100) +
    block('meeting-table', x - 22, y - 62, 18, 46, 94, 5) +
    block('dark', x - 8, y - 34, 23, 14, 18, 2) +
    `<rect class="paper" transform="${flat(23)}" x="${x - 10}" y="${y + 4}" width="14" height="18"/>` +
    STAFF.slice(1, 2).map(staff).join('') +
    `<g transform="translate(${at(x + 40, y + 12)})">${chair(false)}</g>`
  )
}

// ---- The people that are no sessions -------------------------------------------
// The same blocky body in another colour: a manager with a tie and a clipboard, and staff in
// aprons. No hard hat, no letter: those belong to the sessions.

const front = (cls: string, points: [number, number][]) => poly(cls, points.map(([y, z]) => at(15, y, z)))
const BOSS = part(
  'boss',
  shadow(-16, -20, 34, 42) +
    `<g class="stroll">${LEGS}${FAR_ARM}${BODY}${poly('shirt', [at(-15, 20, 20), at(15, 20, 20), at(15, 20, 9), at(-15, 20, 9)])}${front('shirt', [[20, 20], [-20, 20], [-20, 9], [20, 9]])}` +
    `<g transform="${wall(-4, 31, 38)}"><rect class="clipboard" width="22" height="26" rx="2"/><rect class="paper" x="3" y="5" width="16" height="18"/><path class="print" d="M5 10h11M5 15h8M5 20h10"/><path class="clip" d="M7 2h8"/></g>${block('clay', -2, 24, 16, 14, 8, 8)}${block('hair', -15, -20, 39, 30, 40, 3)}${poly('hair', [at(-15, 20, 39), at(6, 20, 39), at(2, 20, 34), at(-15, 20, 30)])}</g>`,
)
/** What is seen of him only while he comes towards us. */
const BOSS_FACE = part('boss-face', `<g class="stroll">${EYES}${front('tie', [[4, 20], [-4, 20], [-2, 17], [-5, 11], [0, 8], [5, 11], [2, 17]])}</g>`)
const STAFF_BODY = part(
  'staff',
  shadow(-16, -20, 34, 42) +
    `<g class="stroll">${LEGS}${FAR_ARM}${BODY}${EYES}${front('apron', [[14, 20], [-14, 20], [-14, 7], [14, 7]])}<path class="strap" d="M${at(-15, 20, 17)}L${at(15, 20, 17)}"/></g>`,
)
const WATERING = `<g class="pour">${block('clay', 4, 20, 18, 16, 8, 9)}<path class="spout" d="M${at(26, 24, 24)}l11 5"/>${block('can', 16, 18, 19, 12, 12, 11)}</g>`

/** Two who meet at the table, too far from the manager's stops for their bubbles to touch his, one who looks after the plants, and the designer. */
export const STAFF: { x: number; y: number; isMirrored?: boolean; isWatering?: boolean; isDesigning?: boolean }[] = [
  { x: 704, y: 318 },
  { x: 794, y: 262, isMirrored: true },
  { x: -206, y: -78, isWatering: true },
  { x: -192, y: 58, isDesigning: true },
]
const CREW_SCALE = 0.95
const crew = (x: number, y: number, look: string, isMirrored = false, cls = 'crew') =>
  `<g class="${cls}" transform="translate(${at(x, y)})scale(${isMirrored ? -CREW_SCALE : CREW_SCALE} ${CREW_SCALE})">${look}</g>`
/** At a desk in a beret. The screen shows a mockup while a design is in the works, and is dark otherwise. */
const designer = (s: (typeof STAFF)[number], isInTheWorks: boolean) =>
  crew(
    s.x,
    s.y,
    STAFF_BODY +
      part('beret', block('nightcap', -17, -22, 39, 34, 44, 5)) +
      DESK() +
      DESK_SCREEN +
      (isInTheWorks ? `<g class="mock"><g transform="translate(5 5)scale(.78)">${PHONE}</g><g transform="translate(21 5)scale(.78)">${PHONE}</g></g>` : '') +
      `</g><g class="${isInTheWorks ? 'typing' : 'resting'}">${block('clay', 4, 20, 15, 24, 8, 7)}</g>`,
  )
const staff = (s: (typeof STAFF)[number]) => crew(s.x, s.y, STAFF_BODY + (s.isWatering ? WATERING : ''), s.isMirrored)

// ---- Who stands where ----------------------------------------------------------

type Actor = { w: Worker; letter: string; job: Job; station: Station | null; x: number; y: number; scale: number }
/** The sessions that are drawn: up to three at a department, and those without a ticket in the lounge. */
function castOf(floor: Floor): Actor[] {
  const all = floor.workers.map((w, i) => ({ w, letter: badge(i), station: stationOf(w, floor) }))
  const atWork = STATIONS.flatMap(({ id }) => {
    const here = all.filter(a => a.station === id)
    const team = TEAM[Math.min(here.length, TEAM.length) - 1]
    const [x, y] = GROUND[id]
    return here.slice(0, TEAM.length).map((a, k) => ({ ...a, job: jobOf(a.w, id), x: x + (team?.xs[k] ?? 0), y: y + 64, scale: team?.scale ?? 1 }))
  })
  const off = all.filter(a => a.station === null).slice(0, REST_SPOTS.length)
  return [...atWork, ...off.map((a, k) => ({ ...a, job: jobOf(a.w, null), x: REST_SPOTS[k] ?? 0, y: 506, scale: 0.9 }))]
}
const actor = (a: Actor) => `<g transform="translate(${at(a.x, a.y, 5)})scale(${a.scale})">${creature(a.job, a.letter)}</g>`

/** What a bubble must not cover on a session: its letter, and the "!" of one that waits, wherever they move. */
export function marksOf(floor: Floor): { what: string; box: Rect }[] {
  return castOf(floor).flatMap(({ job, letter, x, y, scale }) => {
    const [sx, sy] = iso(x, y, 5)
    const round = (cx: number, cy: number, dx: number, dy: number): Rect => [sx + (cx - dx) * scale, sy + (cy - dy) * scale, sx + (cx + dx) * scale, sy + (cy + dy) * scale]
    const [bx, by] = BADGE[job]
    const own = { what: letter, box: job === 'carry' ? round(bx, by, 26, 20) : round(bx, by, 12, 12) }
    return job === 'wait' ? [own, { what: '!', box: round(0, -95, 20, 27) }] : [own]
  })
}

// ---- The manager's round -------------------------------------------------------

/** He walks between the rows, and in front of the front one; from one to the other he leaves on the left. */
export const LANES = [{ y: 114, exit: -330 }, { y: 350, exit: -98 }] as const
type Lane = 0 | 1
/** Where he stops: beside whoever works there, clear of the machines in front of him. */
const STAND: Record<Place, [lane: Lane, x: number]> = {
  product: [0, -212],
  queue: [0, -158],
  plan: [0, 128],
  build: [0, 498],
  shipped: [1, 78],
  ci: [1, 152],
  review: [1, 374],
  rest: [1, 40],
}
/** Where he stands when there is no work. */
const IDLE: [lane: Lane, x: number] = [1, 410]
/** Seconds a line shows, and steps a second. */
export const SAY = 3.2
const SPEED = 95

export type Talk = { at: number; text: string; rows: string[]; box: Rect; tip: Point; isRound: boolean }
export type Round = { seconds: number; path: { at: number; lane: Lane; x: number }[]; talks: Talk[] }

/** A line in one row, or two when it is long. */
function rowsOf(text: string): string[] {
  if (wordsWide(text) <= 200) return [text]
  const cuts = [...text.matchAll(/ /g)].map(m => m.index)
  const widest = (i: number) => Math.max(wordsWide(text.slice(0, i)), wordsWide(text.slice(i)))
  const cut = cuts.reduce((a, b) => (widest(b) < widest(a) ? b : a), cuts[0] ?? text.length)
  return [text.slice(0, cut), text.slice(cut + 1)]
}

const meets = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
const TAIL = 60
/** A bubble's tail: where it leaves the lower edge, and how far it reaches towards who speaks. */
export function tailOf(box: Rect, tip: Point): { from: number; dx: number; dy: number } {
  const from = Math.min(Math.max(tip[0], box[0] + 18), box[2] - 18)
  const [dx, dy] = [tip[0] - from, tip[1] - box[3]]
  const reach = Math.min(1, TAIL / Math.hypot(dx, dy))
  return { from, dx: dx * reach, dy: Math.max(dy * reach, 8) }
}
/** The part of the screen a tail takes up, in slices that narrow to its point. */
export function tailSlices(box: Rect, tip: Point): Rect[] {
  const { from, dx, dy } = tailOf(box, tip)
  return [0, 1, 2, 3].map(i => {
    const [x, half] = [from + (dx * (i + 0.5)) / 4, 7 - i * 1.6]
    return [x - half, box[3] + (dy * i) / 4, x + half, box[3] + (dy * (i + 1)) / 4]
  })
}
/** Ways to shift a bubble from right above who speaks, the nearest first. */
const SHIFTS: Point[] = Array.from({ length: 21 }, (_, i) => (i - 10) * 24)
  .flatMap(dx => Array.from({ length: 16 }, (_, k): Point => [dx, k * 12]))
  .sort((a, b) => Math.hypot(a[0] * 0.7, a[1]) - Math.hypot(b[0] * 0.7, b[1]))

/**
 * The place for a bubble above `tip`. It covers nothing in `never`, and nothing in `rather` if that can be had. Its tail
 * arrives at who speaks and crosses nothing in `never` and no box's number. Without such a place the line is not said.
 */
function placeFor(rows: string[], tip: Point, never: Rect[], rather: Rect[], numbers: Rect[]): Rect | null {
  const width = Math.max(...rows.map(wordsWide)) + 26
  const height = rows.length * 24 + 12
  const arrives = (box: Rect) => {
    const { from, dx, dy } = tailOf(box, tip)
    return Math.hypot(tip[0] - from - dx, tip[1] - box[3] - dy) <= 12 && !tailSlices(box, tip).some(t => [...never, ...numbers].some(o => meets(t, o)))
  }
  const fits = (avoid: Rect[]) => {
    for (const [dx, up] of SHIFTS) {
      const [cx, bottom] = [tip[0] + dx, tip[1] - 10 - up]
      const box: Rect = [cx - width / 2, bottom - height, cx + width / 2, bottom]
      const isInside = box[0] >= LEFT + 4 && box[2] <= LEFT + SIZE.width - 4 && box[1] >= TOP + 4
      if (isInside && !avoid.some(o => meets(box, o)) && arrives(box)) return box
    }
    return null
  }
  return fits([...never, ...rather]) ?? fits(never)
}

export function roundOf(floor: Floor): Round {
  const cast = castOf(floor)
  const stops = stopsOf(floor)
  const chats = chatOf(floor)
  // The way: stand and talk, walk to the next stop, and in the end back to the first.
  let t = 0
  const path: Round['path'] = []
  const spoken: { at: number; stop: number; line: number }[] = []
  const first = stops[0] ? STAND[stops[0].place] : IDLE
  let [lane, x] = first
  const step = (toLane: Lane, toX: number) => {
    if (toLane === lane) t += Math.abs(toX - x) / SPEED
    ;[lane, x] = [toLane, toX]
    path.push({ at: t, lane, x })
  }
  step(lane, x)
  stops.forEach((s, i) => {
    t += 0.6
    s.lines.forEach((_, line) => {
      spoken.push({ at: t, stop: i, line })
      t += SAY + 0.2
    })
    t += 0.4
    step(lane, x)
    const next = stops[i + 1]
    const [toLane, toX] = next ? STAND[next.place] : first
    if (toLane !== lane) {
      step(lane, LANES[lane].exit)
      t += 0.8
      step(toLane, LANES[toLane].exit)
    }
    step(toLane, toX)
  })
  // The staff have their say in the same time, spread evenly; so all of it repeats together.
  const chat = (n: number) => n * (SAY + 0.2)
  const least = chats.length * 11
  if (t < least) t = least
  const seconds = Math.ceil(t * 10) / 10
  path.push({ at: seconds, lane, x })

  const never = [...signsOf(floor).flatMap(signSlices), ...marksOf(floor).map(m => m.box)]
  const stacks = STATIONS.flatMap(({ id }) => standing(id, floor))
  const numbers = stacks.map(({ x, y, z }): Rect => {
    const [sx, sy] = iso(x, y, z)
    return [sx - 40, sy - 26, sx + 2, sy + 10]
  })
  const papers = shelved(floor).map(({ x, y }): Rect => bounds(x - 22, y - 5, 44, 9, BELT_Z, BELT_Z + 54))
  const crewHeads = STAFF.map(({ x, y }): Rect => [iso(x, y)[0] - 30, iso(x, y)[1] - 50, iso(x, y)[0] + 30, iso(x, y)[1]])
  const heads = cast.map(({ x, y, scale }): Rect => {
    const [sx, sy] = iso(x, y, 5)
    return [sx - 32 * scale, sy - 60 * scale, sx + 32 * scale, sy]
  })
  const headOf = (px: number, py: number): Point => [iso(px, py)[0], iso(px, py)[1] - 48]
  const talks: Talk[] = []
  const say = (at: number, text: string, tip: Point, rather: Rect[], isRound: boolean) => {
    const rows = rowsOf(text)
    const box = placeFor(rows, tip, never, rather, numbers)
    if (box) talks.push({ at: Math.round(at * 10) / 10, text, rows, box, tip, isRound })
  }
  chats.forEach((c, i) => {
    const from = ((i + 0.5) * seconds) / chats.length - chat(c.lines.length) / 2
    c.lines.forEach((text, line) => {
      const who = STAFF[line % 2]
      if (who) say(from + chat(line), text, headOf(who.x, who.y), numbers, false)
    })
  })
  for (const { at: when, stop, line } of spoken) {
    const s = stops[stop]
    const text = s?.lines[line]
    if (!s || text === undefined) continue
    const [onLane, sx] = STAND[s.place]
    const boss = headOf(sx, LANES[onLane].y)
    const own: Rect = [boss[0] - 30, boss[1], boss[0] + 30, boss[1] + 60]
    say(when, text, line % 2 === 0 ? boss : tipOf(s, floor, cast), [...numbers, ...papers, ...heads, ...crewHeads, own], true)
  }
  return { seconds, path, talks }
}

/** Where an answer comes from: the session that works there, or the box or the document itself. */
function tipOf(s: Stop, floor: Floor, cast: Actor[]): Point {
  const who = cast.find(a => a.w.id === s.worker)
  if (who) {
    const [sx, sy] = iso(who.x, who.y, 5)
    return [sx, sy - (who.job === 'wait' ? 122 : who.job === 'sleep' ? 44 : 84) * who.scale]
  }
  if (s.place === 'rest') return iso(...LOUNGE_MIDDLE, 60)
  const [x, y] = GROUND[s.place]
  const boxes = standing(s.place, floor)
  // Intake answers for all its boxes, so from the middle one.
  const box = s.place === 'queue' ? boxes[Math.floor(boxes.length / 2)] : boxes.find(b => b.c.number === s.ticket)
  if (box) return iso(box.x, box.y, box.z + 48)
  return iso(s.place === 'product' ? (shelved(floor).at(-1)?.x ?? x) : x, y, BELT_Z + 44)
}
const LOUNGE_MIDDLE: Point = [396, 506]

/** A bubble with its tail towards who speaks. */
function balloon({ at: when, rows, box, tip }: Talk, seconds: number): string {
  const [x0, y0, x1, y1] = box.map(Math.round) as Rect
  const { from, dx, dy } = tailOf([x0, y0, x1, y1], tip)
  const w = x1 - x0 - 16
  const h = y1 - y0 - 16
  const tail = `H${Math.round(from + 7)}l${n1(dx - 7)} ${n1(dy)}L${Math.round(from - 7)} ${y1}`
  return (
    `<g class="talk" style="animation-delay:${n1(when - seconds)}s"><path class="balloon" d="M${x0 + 8} ${y0}h${w}q8 0 8 8v${h}q0 8-8 8${tail}H${x0 + 8}q-8 0-8-8v-${h}q0-8 8-8z"/>` +
    rows.map((row, i) => `<text class="said" x="${Math.round((x0 + x1) / 2)}" y="${y0 + 25 + i * 24}">${esc(row)}</text>`).join('') +
    `</g>`
  )
}

/** Keyframes for one row's manager: where he is there, and out of the picture while he is in the other. */
function strides(name: string, lane: Lane, { path, seconds }: Round): { base: number; css: string } {
  const own = path.filter(p => p.lane === lane)
  const isFirst = path[0]?.lane === lane
  const base = isFirst ? (path[0]?.x ?? 0) : LANES[lane].exit
  // Where he stands still, one place holds for several moments.
  const frames = own.map((p, i) => {
    const d = p.x - base
    const isStill = own[i + 1]?.x === p.x
    return `${n1((100 * p.at) / seconds)}%${isStill ? ',' : `{transform:translate(${Math.round(d * COS)}px,${Math.round(d / 2)}px)}`}`
  })
  return { base, css: own.length > 1 ? `@keyframes ${name}{${frames.join('')}}` : '' }
}

/** Keyframes that hide his face while he walks away from us, up and to the left. */
function facing({ path, seconds }: Round): string {
  const turns = path.map((p, i) => ({ at: p.at, isAway: (path[i + 1]?.lane === p.lane && (path[i + 1]?.x ?? p.x) < p.x) }))
  const kept = turns.filter((t, i) => i === 0 || t.isAway !== turns[i - 1]?.isAway)
  return kept.length > 1 ? `@keyframes face{${kept.map(t => `${n1((100 * t.at) / seconds)}%{opacity:${t.isAway ? 0 : 1}}`).join('')}}` : ''
}

const plant = (x: number, y: number) =>
  block('leg', x, y, 5, 13, 13, 12) +
  `<path class="leaves" d="M${at(x + 6, y + 6, 17)}q-14-6-15-20 12 2 15 16 0-18 7-25 8 10-1 25 6-13 17-13-3 15-18 17z"/>`

/** The lounge's furniture, along its edges and out of the sleepers' way: where it stands and how it looks. */
const BACK_WALL: [number, number, () => string][] = [
  [136, 458, () => plant(130, 452)],
  [
    244,
    460,
    // A water cooler.
    () =>
      block('sheets', 236, 452, 5, 16, 16, 24) +
      `<path class="water" d="M${at(244, 460, 29)}m-8 0v-13q0-5 8-5t8 5v13q-8 5-16 0z"/><circle class="bubble" ${spot(244, 460, 33)} r="1.8"/>`,
  ],
  [
    373,
    457,
    // A shelf of books.
    () =>
      block('leg', 340, 450, 5, 66, 14, 34) +
      `<g transform="${wall(340, 464, 39)}"><path class="shelf" d="M3 17H63"/>` +
      ([['n1', 5, 5, 11], ['n2', 11, 4, 12], ['b1', 17, 6, 10], ['n3', 23, 4, 12], ['b2', 34, 5, 11], ['n1', 40, 6, 10], ['n2', 7, 20, 11], ['b1', 25, 21, 10], ['n3', 31, 20, 11], ['b2', 37, 21, 10], ['n1', 52, 20, 11]] as const)
        .map(([c, u, v, h]) => `<rect class="${c}" x="${u}" y="${v}" width="5" height="${h}"/>`)
        .join('') +
      `</g>`,
  ],
  [560, 462, () => floorLamp(560, 462)],
  [646, 458, () => plant(640, 452)],
]
/** A rug with a low table: two mugs and the biscuits. */
const coffeeTable = () =>
  `<ellipse class="rug" transform="${flat(5)}" cx="560" cy="558" rx="66" ry="26"/>` +
  block('leg', 530, 546, 5, 60, 24, 12) +
  mug(544, 556, 17) +
  mug(572, 562, 17) +
  `<ellipse class="plateware" ${spot(558, 554, 17)} rx="8" ry="4"/><circle class="biscuit" ${spot(556, 554, 18)} r="2.4"/><circle class="biscuit" ${spot(561, 555, 18)} r="2.4"/>`

// ---- The scene -----------------------------------------------------------------

/** Every style of the drawing; `stylesFor` picks the ones a tile needs. */
export const STYLE = `
.floor{fill:#e6e5e0}.grid{stroke:#d9d7d0}.window{fill:#cfe7f4;stroke:#fff;stroke-width:4}.frame{fill:none;stroke:#fff;stroke-width:4}.arrow{fill:none;stroke:#fff;stroke-opacity:.75;stroke-width:6;stroke-linecap:round;stroke-linejoin:round}
.tint{fill-opacity:.16}.carpet-product{fill:#ffc93c}.carpet-queue{fill:#c99a63}.carpet-plan{fill:#3d7fb8}.carpet-build{fill:#3a9d8f}.carpet-review{fill:#7d6bb5}.carpet-ci{fill:#d2573c}.carpet-shipped{fill:#5c9a4f}
.glass-wall{fill:#bfe3f2;fill-opacity:.32;stroke:#8fa6b1;stroke-width:3;stroke-linejoin:round}.pole{stroke:#59676f;stroke-width:4}.foot{fill:#59676f}.lampshade{fill:#ffe2a0;stroke:#d9b05a}.pool{fill:#ffe9b0;fill-opacity:.22}.carpet{fill:#c9d3d8}.seat{fill:#4f7f9b}.meeting-table{fill:#c99a63}.desk{fill:#c99a63}.whiteboard,.printer{fill:#fbf8ee}.slotbox{fill:#39434a}.wheel{fill:#39434a}.monitor{fill:#3a454c}.monitor.on{fill:#16232b}.outside{fill:#eef2f4}.town{fill:#e1e8ec}.wall{fill:#e9e4d8}.pad{fill:#f1f3ee}.under{fill:#b9c3b8}.deck{fill:#e2c9a3}.deckline{stroke:#cfb286}
.sl{fill:#000;fill-opacity:.13}.sr{fill:#000;fill-opacity:.3}.shade{fill:#000;fill-opacity:.16}
.side{fill:none;stroke:#39444c;stroke-width:58}.top{fill:none;stroke:#59676f;stroke-width:58}.tread{fill:none;stroke:#83929a;stroke-width:52;stroke-dasharray:4 20}
.wood{fill:#e0ab6c}.bad{fill:#e0593f}.done{fill:#86b36c}.steel{fill:#aebac0}.dark{fill:#596872}.blue{fill:#3d7fb8}
.clay{fill:currentColor}svg{color:#d97757}.crew{color:#a7b7c1}.suit{color:#6b8397}.hair{fill:#4a4038}.shirt{fill:#fdfcf8}.tie{fill:#c2412d}.clipboard{fill:#8a5a34}.clip{stroke:#39434a;stroke-width:4}.apron{fill:#3f8f6b}.strap{stroke:#3f8f6b;stroke-width:3}.can{fill:#4f7f9b}.spout{stroke:#4f7f9b;stroke-width:4;stroke-linecap:round}.hat{fill:#f6c235}.leg{fill:#a87848}.plate{fill:#3f5c70}.plate.picked{fill:#c2410c}
.tape{fill:#fff;fill-opacity:.35}.screen{fill:#16232b}.line{stroke:#8fb0c0;stroke-width:4}
.slot{stroke:#8fa0a9;stroke-width:3}.led{fill:#74828a}.led.ok.busy{fill:#6fe07d}.led.fail{fill:#ff5b45}
.pad.picked{stroke:#e8590c;stroke-width:6}.lamp.on{fill:#7be088}.lamp.stop{fill:#ffa94d}
.eye{fill:#1f1a17}.sheet{fill:#3d7fb8}.paper{fill:#fffdf6}.print{stroke:#8b979c;stroke-width:2.5}.mat{fill:#8fb4c9}
.plot,.tick,.handle,.pencil,.needle{fill:none;stroke-linecap:round;stroke-linejoin:round}
.plot{stroke:#fff;stroke-width:3}.tick{stroke:#6fe07d;stroke-width:4}
.handle{stroke:#7a5230;stroke-width:5}.pencil{stroke:#f6c235;stroke-width:5}.lens{fill:#cdeaf6;fill-opacity:.55;stroke:#39434a;stroke-width:4}
.dial{fill:#fffdf6;stroke:#39434a;stroke-width:2}.needle{stroke:#d2573c;stroke-width:3}
.code{stroke-width:2.6}.c1{stroke:#e58fb1}.c2{stroke:#8fd3f0}.c3{stroke:#f3c969}.keys{stroke:#f1ece2;stroke-width:3.4}.mug{fill:#fdfcf8;stroke:#39434a;stroke-width:1}.mug-ear{fill:none;stroke:#39434a;stroke-width:3}.coffee{fill:#5b3420}.steam{fill:none;stroke:#9fb0b7;stroke-width:2.2;stroke-linecap:round}.drip{stroke:#5b3420;stroke-width:2}
.knob{fill:#d2573c}.zzz{fill:#4d6472}
.clock{fill:#fffdf6;stroke:#39434a;stroke-width:3}.hand{stroke:#39434a;stroke-width:2.4;stroke-linecap:round}.kraft{fill:#c99a63}.sheets{fill:#fbf8ee}.n1{fill:#ffd84d}.n2{fill:#ff9fb2}.n3{fill:#8fe0c0}.string{fill:none;stroke:#ff7a6b;stroke-width:1.6}
.add{stroke:#7fe08c;stroke-width:3}.del{stroke:#ff8f7f;stroke-width:3}.ctx{stroke:#8fb0c0;stroke-width:3}.add-row{fill:#2f7a44;fill-opacity:.45}.del-row{fill:#9a3328;fill-opacity:.5}.ctx-row{fill:none}
.cable{fill:none;stroke:#e8590c;stroke-width:4;stroke-linejoin:round}.fan{fill:#39434a;stroke:#8fa0a9;stroke-width:2}.blades{stroke:#c5d0d5;stroke-width:4;stroke-linecap:round}.beacon{fill:#8a949a}.beacon.alarm{fill:#ff4a33}.glare{fill:#ff4a33;fill-opacity:.35}
.cloth{fill:#fff}.checks{fill:#22292e}
.ruler{stroke:#f3c969;stroke-width:4}.pencil.p0{stroke:#e0593f;stroke-width:2.6}.pencil.p1{stroke:#f6c235;stroke-width:2.6}.pencil.p2{stroke:#6fa45e;stroke-width:2.6}.cup{fill:#8fb4c9;stroke:#39434a;stroke-width:1}.bulb{fill:#ffe066;stroke:#39434a;stroke-width:2}.rays{stroke:#ffc021;stroke-width:3;stroke-linecap:round}.bulbfoot{stroke:#39434a;stroke-width:3;stroke-linecap:round}.scrap{fill:#fffdf6;stroke:#9aa6a0}
.pass{fill:none;stroke:#2f9e44;stroke-width:6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:100}.specs{fill:#cdeaf6;fill-opacity:.35;stroke:#1f1a17;stroke-width:2.4;stroke-linejoin:round}.toolbar{fill:none;stroke:#39434a;stroke-width:3}.bar{fill:#ff8f7f}.b1{fill:#ff6b57}.b2{fill:#ffd65c}.b3{fill:#6fe07d}
.blanket{fill:#5b8fb0}.hem{stroke:#fff;stroke-opacity:.6;stroke-width:3}.nightcap{fill:#7d6bb5}.pom{fill:#fff}.leaves{fill:#5c9a4f}.water{fill:#a9dcf2;fill-opacity:.85;stroke:#6fa9c4}.bubble{fill:#fff}.shelf{stroke:#6b4a33;stroke-width:3}.rug{fill:#c96f5a}.plateware{fill:#fff;stroke:#9aa6a0}.biscuit{fill:#b9793c}
.page{fill:#fffdf6}.fold{fill:#d9d3c0}.intent{fill:#ffc93c}.design{fill:#e0719a}.spec{fill:#3d7fb8}.persona{fill:none;stroke:#39434a;stroke-width:3;stroke-linecap:round}
.leaving{opacity:0;animation:leaving 5s ease-in-out both}@keyframes leaving{0%{opacity:1;transform:none}85%{opacity:1;transform:translate(198px,114px)}to{opacity:0;transform:translate(220px,127px)}}
.flag{fill:#fff;stroke:#39434a;stroke-width:2}.letter{fill:#1c2529}.call circle{fill:#e8590c}.call text,.name{fill:#fff}.no{fill:#2a1c0b}
.balloon{fill:#fffefa;stroke:#39434a;stroke-width:2;stroke-linejoin:round}.said{fill:#1c2529}
text{font-family:system-ui,sans-serif;font-weight:700;text-anchor:middle}
.name{font-size:20px}.no{font-size:19px}.no.long{font-size:14px}.letter{font-size:14px}.said{font-size:20px;font-weight:600}.call text{font-size:26px}.zzz{font-size:18px}
@media(prefers-color-scheme:dark){.floor{fill:#20262a}.grid{stroke:#293136}.window{fill:#2b4257;stroke:#56646c}.frame{stroke:#56646c}.arrow{stroke-opacity:.5}.pool{fill-opacity:.1}.carpet{fill:#36444c}.meeting-table,.desk{fill:#a87f50}.outside{fill:#14191c}.town{fill:#1b2226}.wall{fill:#3a444a}.pad{fill:#2d383e}.under{fill:#12181b}.deck{fill:#57452f}.deckline{stroke:#46371f}.shade{fill-opacity:.35}.plate{fill:#4d6f87}.plate.picked{fill:#d9480f}.mat{fill:#3f6076}.zzz{fill:#b8c9d3}.blanket{fill:#44708c}.rug{fill:#8c4a3b}.kraft{fill:#a87f50}}
.run{animation:run 1.1s linear infinite}@keyframes run{from{stroke-dashoffset:var(--from)}to{stroke-dashoffset:var(--to)}}
.bob{animation:bob .5s ease-in-out infinite alternate}@keyframes bob{to{transform:translateY(-2px)}}
.stroll{animation:bob .6s ease-in-out infinite alternate}.pour{transform-origin:12px -20px;animation:pour 3.4s ease-in-out infinite alternate}@keyframes pour{0%,30%{transform:none}70%,to{transform:rotate(14deg)}}
.talk{opacity:0}
.hop{animation:hop .42s cubic-bezier(.3,0,.6,1) infinite alternate}@keyframes hop{to{transform:translateY(-14px)}}
.pace{animation:pace 2.6s ease-in-out infinite alternate}@keyframes pace{from{transform:translate(-14px,-8px)}to{transform:translate(14px,8px)}}
.breathe{animation:breathe 1.9s ease-in-out infinite alternate}@keyframes breathe{to{transform:scaleY(.93)}}
.eyes{transform-box:fill-box;transform-origin:center;animation:blink 3.8s linear infinite}@keyframes blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
.typing{animation:typing .17s ease-in-out infinite alternate}.typing.far{animation-delay:-.1s;animation-duration:.21s}@keyframes typing{to{transform:translateY(-3px)}}
.code{stroke-dasharray:20;animation:code 5.4s linear infinite backwards}@keyframes code{from{stroke-dashoffset:20}9%,88%{stroke-dashoffset:0}92%,to{stroke-dashoffset:20}}
.sip{animation:sip 9s ease-in-out infinite}@keyframes sip{0%,66%,92%,100%{transform:none}73%,86%{transform:translate(-11px,-23px) rotate(-14deg)}}
.sip-arm{animation:sip-arm 9s ease-in-out infinite}@keyframes sip-arm{0%,66%,92%,100%{transform:none}73%,86%{transform:translate(-6px,-14px)}}
.steam{animation:steam 2.6s ease-out infinite}.steam.late{animation-delay:1.1s}@keyframes steam{from{opacity:0;transform:translateY(4px)}35%{opacity:.9}to{opacity:0;transform:translateY(-7px)}}
.ticking-clock{transform-box:fill-box;transform-origin:50% 100%;animation:clock 12s steps(12) infinite}@keyframes clock{to{transform:rotate(360deg)}}
.idea{animation:idea 7s ease-out infinite}@keyframes idea{0%,58%,100%{opacity:0;transform:translateY(8px)}64%,90%{opacity:1;transform:none}}
.pass{animation:pass 3.8s linear infinite}@keyframes pass{0%,52%{stroke-dashoffset:100;opacity:1}66%,90%{stroke-dashoffset:0;opacity:1}to{stroke-dashoffset:0;opacity:0}}
.spin{transform-box:fill-box;transform-origin:center;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(180deg)}}
.alarm{animation:alarm .8s steps(2) infinite}@keyframes alarm{to{fill:#8c2a1e}}.glare{transform-box:fill-box;transform-origin:center;animation:glare .8s ease-out infinite}@keyframes glare{from{opacity:.9;transform:scale(.5)}to{opacity:0;transform:scale(1.5)}}
.bar{transform-box:fill-box;transform-origin:0 50%;animation:bar 3.2s ease-in infinite}@keyframes bar{from{transform:scaleX(.05)}70%,to{transform:scaleX(1)}}
.flagcloth{animation:cloth 1.6s ease-in-out infinite alternate}@keyframes cloth{from{transform:skewY(-3deg)}to{transform:skewY(5deg)}}
.confetti{opacity:0;transform-box:fill-box;transform-origin:center;animation:confetti 2.2s cubic-bezier(.2,.6,.4,1) 1 both}@keyframes confetti{0%{opacity:0;transform:none}8%{opacity:1}30%{transform:translate(calc(var(--x)*.8),calc(var(--y) - 46px)) rotate(120deg)}85%{opacity:1}to{opacity:0;transform:translate(var(--x),calc(var(--y) + 30px)) rotate(400deg)}}
.bubble{animation:bubble 3.4s ease-in infinite}@keyframes bubble{0%,60%{opacity:0;transform:none}65%{opacity:1}to{opacity:0;transform:translateY(-11px)}}
.drip{animation:drip 1.4s linear infinite}@keyframes drip{0%,35%{opacity:0}45%,85%{opacity:1}to{opacity:0}}
.drawing{stroke-dasharray:100;animation:drawing 4s linear infinite}@keyframes drawing{from{stroke-dashoffset:100}75%,to{stroke-dashoffset:0}}
.sketch{animation:sketch .7s ease-in-out infinite alternate}@keyframes sketch{from{transform:translate(-2px,-4px)}to{transform:translate(12px,5px)}}
.look{animation:look 1.9s ease-in-out infinite alternate}@keyframes look{from{transform:translate(0,-8px)}to{transform:translate(17px,4px)}}
.lever{transform-origin:0 2px;animation:lever .9s ease-in-out infinite alternate}@keyframes lever{from{transform:rotate(-10deg)}to{transform:rotate(16deg)}}
.needle{transform-box:fill-box;transform-origin:50% 100%;animation:needle .9s ease-in-out infinite alternate}@keyframes needle{from{transform:rotate(-70deg)}to{transform:rotate(70deg)}}
.call{transform-box:fill-box;transform-origin:center;animation:call .5s ease-in-out infinite alternate}@keyframes call{from{transform:scale(.88)}to{transform:scale(1.15)}}
.zzz{animation:zzz 2.4s ease-out infinite}.zzz.late{animation-delay:.8s}@keyframes zzz{from{opacity:0;transform:translateY(8px)}40%{opacity:1}to{opacity:0;transform:translateY(-12px)}}
.ticking{stroke-dasharray:30;animation:ticking 3.2s linear infinite}@keyframes ticking{from{stroke-dashoffset:30}20%,85%{stroke-dashoffset:0}to{stroke-dashoffset:30}}
.led.busy{animation:led .9s steps(2) infinite}@keyframes led{to{opacity:.25}}
`

/** The stylesheet as separate rules; those inside a media query keep it around them. */
const RULES: { media: string; head: string; rule: string }[] = [...STYLE.matchAll(/\s*(@media[^{]+)\{((?:[^{}]+\{[^{}]*\})+)\}|([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].flatMap(m => {
  const one = (media: string, text: string) => ({ media, head: (text.split('{')[0] ?? '').trim(), rule: text.trim() })
  if (m[1]) return [...(m[2] ?? '').matchAll(/[^{}]+\{[^{}]*\}/g)].map(r => one(m[1] ?? '', r[0]))
  return [one('', m[0])]
})

/** The part of the stylesheet a drawing uses. A chat row holds 262144 characters, and eight tiles share it. */
export function stylesFor(body: string): string {
  const used = new Set([...body.matchAll(/class="([^"]*)"/g)].flatMap(m => (m[1] ?? '').split(' ')))
  const isUsed = (head: string) => head.split(',').some(one => [...one.matchAll(/\.([\w-]+)/g)].every(m => used.has(m[1] ?? '')))
  const kept = RULES.filter(r => !r.head.startsWith('@keyframes') && isUsed(r.head))
  const text = kept.map(r => r.rule).join('')
  const frames = RULES.filter(r => r.head.startsWith('@keyframes') && new RegExp(`animation:${r.head.slice(11)}\\b`).test(text))
  const dark = kept.filter(r => r.media !== '').map(r => r.rule).join('')
  const media = RULES.find(r => r.media !== '')?.media ?? ''
  return [...kept.filter(r => r.media === ''), ...frames].map(r => r.rule).join('') + (dark ? `${media}{${dark}}` : '')
}

export function describe(floor: Floor): string {
  const waiting = floor.workers.filter(w => w.state === 'waiting').length
  const busy = floor.workers.filter(w => w.state === 'busy').length
  return `Factory floor for ${floor.project}: ${docsAt(floor).length} documents in Product & Design, ${toGo(floor)} tickets on the belt, ${floor.shipped} shipped, ${busy} sessions working, ${waiting} waiting for you.`
}

/** The sessions with no crate in hand: asleep, or busy with something that has no ticket. */
export const resting = (floor: Floor) => floor.workers.filter(w => stationOf(w, floor) === null)

export const countAt = (id: Station, floor: Floor) =>
  id === 'product' ? docsAt(floor).length : floor.crates.filter(c => c.station === id && (id !== 'shipped' || c.isMerged)).length + (id === 'shipped' ? floor.shipped : 0)

/** Keyframes made for this floor, by name. */
type Move = { name: string; css: string }

function scene(floor: Floor, picked: Place | null): { pieces: Piece[]; moves: Move[] } {
  const pieces: Piece[] = []
  const moves: Move[] = []
  const everywhere = (svg: string) => pieces.push({ svg, box: null })
  /** Something standing around (x,y): `reach` to each side on screen, `up` above and `down` below it. */
  const around = (svg: string, x: number, y: number, reach: number, up: number, down: number) => {
    const [sx, sy] = iso(x, y)
    pieces.push({ svg, box: [sx - reach, sy - up, sx + reach, sy + down] })
  }
  const isRunning = floor.workers.some(w => w.state === 'busy')
  // Only so many slide at once: nobody can follow more, and each is drawn in every tile it may cross.
  const sliding = new Set(floor.crates.filter(c => c.from).slice(0, SLIDES).map(c => c.number))
  const cast = castOf(floor)
  const round = roundOf(floor)
  const talkEnd = n1((100 * SAY) / round.seconds)
  const fade = n1(25 / round.seconds)
  moves.push({ name: 'talk', css: `.talk{animation:talk ${round.seconds}s linear infinite}@keyframes talk{0%{opacity:0}${fade}%,${n1(talkEnd - fade)}%{opacity:1}${talkEnd}%,to{opacity:0}}` })
  const face = facing(round)
  if (face) moves.push({ name: 'face', css: `.face{animation:face ${round.seconds}s steps(1) infinite}${face}` })
  /** The manager in one of the two rows. */
  const boss = (lane: Lane) => {
    const { base, css } = strides(`walk${lane}`, lane, round)
    const xs = round.path.filter(p => p.lane === lane).map(p => p.x)
    if (xs.length === 0) return
    if (css) moves.push({ name: `walk${lane}`, css })
    const [from, to] = [Math.max(Math.min(...xs), lane === 0 ? -300 : -60), Math.max(...xs)]
    pieces.push({
      svg: `<g${css ? ` style="animation:walk${lane} ${round.seconds}s linear infinite"` : ''}>${crew(base, LANES[lane].y, `${BOSS}<g class="face">${BOSS_FACE}</g>`, false, 'suit')}</g>`,
      box: Array.from({ length: Math.ceil((to - from) / 60) + 1 }, (_, i) => bounds(Math.min(from + i * 60, to) - 24, LANES[lane].y - 24, 48, 58, -4, 58)),
    })
  }

  const grid = Array.from({ length: 11 }, (_, i) => -500 + i * 127)
  everywhere(
    `<path class="grid" transform="${flat(0)}" stroke-width="1.5" d="${grid.map(v => `M${v}-600V1100M-700 ${v + 119}H900`).join('')}"/>`,
  )
  pieces.push({ svg: poly('outside', [at(-700, WALL_Y), at(900, WALL_Y), at(900, WALL_Y, 900), at(-700, WALL_Y, 900)]) + `<path class="town" d="${TOWN}"/>` + block('wall', -700, WALL_Y - 8, 0, 1400, 8, WALL_HEIGHT), box: [0, 1, 2, 3].map((c): Rect => [LEFT + c * COLUMN, TOP, LEFT + (c + 1) * COLUMN, TOP + 170 + (c + 1) * COLUMN * 0.58]) })
  for (const x of WINDOWS) pieces.push({ svg: pane(x), box: bounds(x - 3, WALL_Y, 76, 0, 38, 104) })
  const signs = signsOf(floor)
  const hang = (s: Sign) => pieces.push({ svg: plate(s.x, s.y, s.z, s.width, s.text, picked === s.place, s.lamp), box: signBox(s) })
  for (const s of signs) if (s.z > 0) hang(s)

  for (const { id } of STATIONS) {
    const [x, y] = GROUND[id]
    pieces.push({ svg: pad(x - 112, y - 122, 226, 246, picked === id, `carpet-${id}`), box: [0, 1, 2, 3].map(k => bounds(x - 116 + k * 58, y - 126, 60, 254, 0, 9)) })
  }

  for (const row of [0, 1]) {
    const ids = STATIONS.map(s => s.id).filter(id => GROUND[id][1] === row * GRID).sort((a, b) => GROUND[a][0] - GROUND[b][0])
    for (const id of ids) {
      const [x, y] = GROUND[id]
      const isOn = cast.some(({ w, station }) => station === id && w.state === 'busy')
      around(MACHINE[id](x - 86, y - 112, isOn, floor), x, y - 85, 112, 165, 70)
      if (id !== ids.at(-1)) pieces.push({ svg: glassWall(x + GRID / 2, y - 120, 84), box: bounds(x + GRID / 2, y - 120, 0, 84, 0, 62) })
    }
    if (row === 0) {
      for (const s of STAFF.filter(s => s.isWatering)) around(staff(s), s.x, s.y, 50, 70, 30)
      around(plant(-160, -84), -154, -78, 30, 60, 20)
    }
    const run = RUNS[row]
    if (run) pieces.push({ svg: belt(run, isRunning), box: beltBox(row) })
    for (const a of ARROWS) if (row === (a.tail[1] > 0 && a.tail[0] < 600 ? 1 : 0)) around(arrow(a), ...a.tip, 26, 46, 6)
    if (row === 0) {
      const [x, y] = GROUND.product
      for (const { d, x: px } of shelved(floor)) around(paper(d.kind, px, y), px, y, 30, 100, 20)
      // One whose planning PR was just merged goes on to Intake, where its tickets will come in.
      const [sx, sy] = iso(x, y)
      for (const d of (floor.docs ?? []).filter(d => d.isLeaving).slice(0, 1)) {
        pieces.push({ svg: `<g class="leaving">${paper(d.kind, x, y)}</g>`, box: [sx - 30, sy - 100, sx + COLUMN + 30, sy + 150] })
      }
    }
    for (const id of ids) {
      // The newest shipped ticket stands furthest along, next to the truck.
      standing(id, floor).forEach(({ c, x: cx, y, z }) => {
        if (c.from && sliding.has(c.number)) {
          moves.push({ name: `move${c.number}`, css: slide(`move${c.number}`, c.from, id, [cx, y]) })
          everywhere(crate(c, cx, y, z))
          if (id === 'shipped') around(confetti(cx, y), cx, y, 80, 150, 60)
        } else around(crate({ ...c, from: null }, cx, y, z), cx, y, 45, 135, 30)
      })
    }
    for (const a of cast) {
      if (a.station !== null && ids.includes(a.station)) around(actor(a), a.x, a.y, 84 * a.scale + 6, 125 * a.scale, 50 * a.scale)
    }
    if (row === 0) {
      const isInTheWorks = docsAt(floor).some(d => d.kind === 'design')
      for (const s of STAFF.filter(s => s.isDesigning)) around(designer(s, isInTheWorks), s.x, s.y, 82, 80, 47)
    }
    boss(row === 0 ? 0 : 1)
    for (const s of signs) if (s.z === 0 && s.place !== 'rest' && ids.includes(s.place)) hang(s)
  }

  around(floorLamp(818, 206), 818, 206, 70, 100, 40)
  around(plant(700, 214), 706, 220, 30, 60, 20)
  pieces.push({ svg: meetingRoom(), box: bounds(MEETING[0] - 66, MEETING[1] - 96, 132, 192, 0, 60) })

  // The lounge.
  const deck = Array.from({ length: 9 }, (_, i) => `M${150 + i * 60} 448V592`).join('')
  pieces.push({
    svg:
      pad(116, 440, 560, 160, picked === 'rest') +
      `<rect class="deck" transform="${flat(5)}" x="124" y="448" width="544" height="144" rx="8"/><path class="deckline" transform="${flat(5)}" stroke-width="2" d="${deck}"/>`,
    box: Array.from({ length: 8 }, (_, i) => bounds(112 + i * 71, 436, 71, 168, 0, 9)),
  })
  for (const [x, y, look] of BACK_WALL) around(look(), x, y, 66, 96, 40)
  for (const a of cast) if (a.station === null) around(actor(a), a.x, a.y, 56, 120, 34)
  around(coffeeTable(), 560, 558, 84, 60, 50)
  for (const s of signs) if (s.place === 'rest') hang(s)
  for (const t of round.talks) pieces.push({ svg: balloon(t, round.seconds), box: [t.box[0] - TAIL, t.box[1] - 2, t.box[2] + TAIL, t.box[3] + TAIL] })
  return { pieces, moves }
}

/** A short mark of a drawing: put in each tile, it makes all of them start over together. */
function mark(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export type Drawing = Tile & { source: string }

export function drawFloor(floor: Floor, picked: Place | null): Drawing[] {
  const { pieces, moves } = scene(floor, picked)
  const rev = mark(moves.map(m => m.css).join('') + pieces.map(p => p.svg).join(''))
  return TILES.map(tile => {
    const [x0, y0, x1, y1] = [LEFT + tile.column * COLUMN, tile.top, LEFT + (tile.column + 1) * COLUMN, tile.bottom]
    const touches = (box: Rect) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0
    const isMany = (box: Rect | Rect[]): box is Rect[] => Array.isArray(box[0])
    const inside = pieces.filter(({ box }) => box === null || (isMany(box) ? box.some(touches) : touches(box)))
    const pictures = inside.map(p => p.svg).join('')
    const drawing =
      partsOf(pictures) +
      `<rect class="floor" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>${pictures}`
    // Twice the tile's size in pixels: an image is never drawn larger than it says it is.
    const source =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${(x1 - x0) * 2}" height="${(y1 - y0) * 2}" id="${rev}">` +
      `<style>${stylesFor(drawing)}${moves.filter(m => drawing.includes(`animation:${m.name} `) || drawing.includes(`class="${m.name}"`)).map(m => m.css).join('')}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>` +
      // A minus sign parts two numbers by itself.
      `${drawing.replace(/ d="[^"]+"/g, d => d.replace(/ -/g, '-'))}</svg>`
    return { ...tile, source }
  })
}
