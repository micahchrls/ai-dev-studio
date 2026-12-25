import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { ARROWS, GROUND, LANES, SAY, SIZE, STAFF, STYLE, TILES, VIEW, boxesOn, countAt, describe as describeFloor, drawFloor, marksOf, roundOf, signBox, signSlices, signsOf, tailOf, tailSlices } from './factory-draw'
import { chatOf, stopsOf } from './factory-talk'
import { factoryTree } from './factory-view'
import {
  STATIONS,
  advance,
  buildFloor,
  clockTime,
  floorText,
  isAbout,
  parseMerged,
  parseNotes,
  parseSession,
  parseTicketPrs,
  parseTickets,
  parseWorktrees,
  reportsOn,
  stationOf,
  ticketBranch,
  ticketOf,
  toGo,
  workedOn,
} from './factory-logic'
import type { Preview } from '../types'
import type { Floor, Notes, SessionRecord, Ticket, TicketBranch } from './factory-logic'

// The kit has it; the plugin's own types don't.
declare const console: { log(text: string): void }

// PrepLog as it stood on 2026-12-23, midday.
const DIR = '/w/projects/prep-log'
const ticket = (number: number, isOpen: boolean, closedAt = ''): Ticket => ({
  number,
  title: `Ticket ${number}`,
  isOpen,
  isDone: !isOpen,
  closedAt,
  url: `https://github.com/me/prep-log/issues/${number}`,
})
const session = (id: string, over: Partial<SessionRecord> = {}): SessionRecord => ({
  pid: 1,
  id,
  name: id,
  hostId: null,
  cwd: DIR,
  state: 'idle',
  waitingFor: null,
  ...over,
})
const pull = (number: number, branch: string, checks: 'pass' | 'fail') => ({
  number,
  branch,
  checks,
  url: `https://github.com/me/prep-log/pull/${number}`,
})
/** The redesign session's own notes that day, shortened. */
const redesign: Notes = {
  size: 100,
  step: 'Merge forward and run all checks',
  done: 2,
  steps: 4,
  doing: 'Run the test suite',
  tickets: [
    { number: 48, from: '2026-12-23T03:50:00Z', to: '2026-12-23T03:53:00Z' },
    { number: 49, from: '2026-12-23T03:53:00Z', to: '2026-12-23T04:40:00Z' },
  ],
  reports: [
    { at: '2026-12-23T04:38:00Z', ticket: 49, text: 'Issues #48 to #52 are built in five stacked PRs, #53 to #57.' },
    { at: '2026-12-23T04:44:00Z', ticket: 49, text: 'The warning now has a heading.' },
  ],
}
const prepLog: Parameters<typeof buildFloor>[0] = {
  project: 'prep-log',
  isOnGithub: true,
  github: {
    tickets: [
      ...[52, 51, 50, 49, 48].map(n => ticket(n, true)),
      ticket(46, false, '2026-12-23T02:40:00Z'),
      ticket(42, false, '2026-12-22T16:10:00Z'),
      ticket(41, false, '2026-12-22T15:50:00Z'),
      ticket(40, false, '2026-12-22T15:30:00Z'),
    ],
    prs: [pull(53, '48-show-fast-loss-on-today', 'pass')],
  },
  branches: [
    { ticket: 48, hasPlan: true, isCodeChanged: true },
    { ticket: 49, hasPlan: true, isCodeChanged: true },
  ],
  worktrees: [
    { path: DIR, branch: '49-green-colours-larger-controls' },
    { path: `${DIR}/.claude/worktrees/safer-rules-911d7f`, branch: '42-leave-14-days-between-check-ins' },
  ],
  sessions: [
    session('planning'),
    session('redesign', { state: 'waiting', waitingFor: 'permission prompt' }),
    session('safety', { cwd: `${DIR}/.claude/worktrees/safer-rules-911d7f` }),
    session('journal', { cwd: '/w', state: 'busy' }),
    session('lookalike', { cwd: '/w/projects/prep-log-2', state: 'busy' }),
  ],
  viewerId: null,
  notes: new Map([['redesign', redesign]]),
}
const tickets = prepLog.github?.tickets ?? []
const at = (floor: ReturnType<typeof buildFloor>) => Object.fromEntries(floor.crates.map(c => [c.number, c.station]))

describe('buildFloor', () => {
  test("PrepLog's tickets stand where its branches and PRs put them", () => {
    const floor = buildFloor(prepLog)
    expect(at(floor)).toEqual({ 48: 'review', 49: 'build', 50: 'queue', 51: 'queue', 52: 'queue', 46: 'shipped', 42: 'shipped', 41: 'shipped', 40: 'shipped' })
    expect(floor.shipped).toBe(4)
  })

  test('a branch is Plan until it has both a plan and code; a red PR is at CI', () => {
    const only = (hasPlan: boolean, isCodeChanged: boolean) =>
      at(buildFloor({ ...prepLog, branches: [{ ticket: 49, hasPlan, isCodeChanged }] }))[49]
    expect([only(false, false), only(true, false), only(false, true), only(true, true)]).toEqual(['plan', 'plan', 'plan', 'build'])
    const red = { tickets, prs: [pull(53, '48-x', 'fail')] }
    expect(at(buildFloor({ ...prepLog, github: red }))[48]).toBe('ci')
  })

  test('an open ticket whose PR is merged is at Release until its branch has something new', () => {
    // #58 on 2026-12-23: two branches, both merged on GitHub, and the issue waits for the owner's own steps.
    const online = (over: Partial<TicketBranch>[], prs = [] as ReturnType<typeof pull>[]) =>
      buildFloor({
        ...prepLog,
        github: { tickets: [...tickets, ticket(58, true)], prs, merged: [{ number: 62, branch: '58-start', head: 'a1', url: 'https://github.com/me/p/pull/62' }] },
        branches: over.map(o => ({ ticket: 58, hasPlan: true, isCodeChanged: false, ...o })),
      })
    const crate = (f: Floor) => f.crates.find(c => c.number === 58)
    expect(crate(online([{}, {}]))).toMatchObject({ station: 'shipped', note: 'PR #62 merged, issue still open', pr: { number: 62 } })
    // The branch may be gone from this machine.
    expect(crate(online([]))?.station).toBe('shipped')
    expect(crate(online([{}, { isNew: true, isCodeChanged: true }]))?.station).toBe('build')
    // An open PR says more than one merged earlier.
    expect(crate(online([{}], [pull(70, '58-next', 'pass')]))?.station).toBe('review')
  })

  test('a merged ticket is counted on the Release sign, and is still to go until its issue is closed', () => {
    const merged = [{ number: 53, branch: '48-x', head: 'a1', url: '' }]
    const floor = buildFloor({ ...prepLog, github: { tickets, prs: [], merged }, branches: [] })
    expect([floor.shipped, countAt('shipped', floor), toGo(floor)]).toEqual([4, 5, 5])
    expect(floorText(floor)).toContain('#48 (merged, issue still open)')
  })

  test('only sessions in the project work here, those needing you first', () => {
    const floor = buildFloor(prepLog)
    expect(floor.workers.map(w => [w.name, w.ticket])).toEqual([
      ['redesign', 49],
      ['planning', 49],
      ['safety', null],
    ])
  })

  test('the session showing the view is kept even at the studio root', () => {
    expect(buildFloor({ ...prepLog, viewerId: 'journal' }).workers.map(w => w.name)).toContain('journal')
  })

  test('what could not be read is said, not shown as empty', () => {
    const floor = buildFloor({ ...prepLog, github: null, sessions: null })
    expect(floorText(floor)).toBe(
      "prep-log: GitHub couldn't be read, so no tickets\nClaude Code's session records couldn't be read, so no workers.",
    )
    // A project that was never put there is another matter than one that can't be reached.
    expect(floorText(buildFloor({ ...prepLog, isOnGithub: false, github: null, sessions: [] }))).toBe(
      'prep-log: not on GitHub yet, so it has no tickets\nNo sessions are open on this project.',
    )
  })
})

describe('Product, where intents and specs are written', () => {
  const spec = (over: Partial<ReturnType<typeof pull>> = {}) => ({ ...pull(80, 'spec/photos', 'pass'), ...over })
  const withDocs = (work: string[], base: string[] = [], prs: ReturnType<typeof pull>[] = [], merged: { number: number; branch: string; head: string; url: string }[] = []) =>
    buildFloor({ ...prepLog, github: { tickets, prs, merged }, intents: { base, work } })
  const notes = (f: Floor) => (f.docs ?? []).map(d => `${d.slug}: ${d.note}`)

  test('an intent without a merged spec is there, and so is an open planning PR', () => {
    expect(notes(withDocs(['intent/photos/intent.md', 'intent/mvp/intent.md', 'intent/mvp/spec.md', 'intent/48-show/plan.md'], ['intent/mvp/intent.md', 'intent/mvp/spec.md']))).toEqual(['photos: intent written, no spec yet'])
    expect(notes(withDocs(['intent/photos/intent.md', 'intent/photos/spec.md']))).toEqual(['photos: spec written, no planning PR yet'])
    expect(notes(withDocs([], [], [spec()]))).toEqual(['photos: planning PR #80: checks pass, waits for your merge'])
    // An older main on this machine does not know the merge yet; GitHub does.
    expect(notes(withDocs(['intent/photos/intent.md'], [], [], [{ number: 80, branch: 'spec/photos', head: 'a', url: '' }]))).toEqual([])
  })

  test('a design is one more step of the same document, until its spec is written', () => {
    const files = ['intent/photos/intent.md', 'intent/photos/design.md', 'intent/photos/mockup.html']
    expect(notes(withDocs(files))).toEqual(['photos: design written, no spec yet'])
    expect(notes(withDocs([...files, 'intent/photos/spec.md']))).toEqual(['photos: spec written, no planning PR yet'])
    expect(notes(withDocs(['intent/photos/intent.md', 'intent/photos/mockup.html']))).toEqual(['photos: mockup made, waits for your OK'])
    // A small change's design belongs to its ticket, which has a box of its own.
    expect(notes(withDocs(['intent/48-show/design.md', 'intent/48-show/plan.md']))).toEqual([])
  })

  const picture = (work: string[]) => drawFloor(buildFloor({ ...prepLog, github: { tickets: [], prs: [] }, intents: { base: [], work } }), null).map(t => t.source).join('')
  const mocked = ['intent/photos/intent.md', 'intent/photos/mockup.html']

  test('a design has a sheet of its own, with a phone on it, from the mockup until the spec', () => {
    for (const [work, kind] of [
      [['intent/photos/intent.md'], 'intent'],
      [mocked, 'design'],
      [[...mocked, 'intent/photos/design.md'], 'design'],
      [[...mocked, 'intent/photos/design.md', 'intent/photos/spec.md'], 'spec'],
    ] as const) {
      const drawn = picture([...work])
      expect(['intent', 'design', 'spec'].filter(k => drawn.includes(`id="doc-${k}"`))).toEqual([kind])
    }
  })

  test("the designer's screen shows a mockup only while one is in the works", () => {
    expect([picture(['intent/photos/intent.md']).includes('class="mock"'), picture(mocked).includes('class="mock"')]).toEqual([false, true])
    // The desk itself is always there, and whoever sits at it is no session.
    expect(STAFF.filter(s => s.isDesigning).length).toBe(1)
    expect(floorText(buildFloor({ ...prepLog, sessions: [], intents: { base: [], work: mocked } }))).toContain('No sessions are open')
  })

  test('its sign and the text count documents, and tickets never stand there', () => {
    const floor = withDocs(['intent/photos/intent.md'], [], [{ ...spec(), number: 81, branch: 'spec/export' }])
    expect(countAt('product', floor)).toBe(2)
    expect(floorText(floor)).toContain('Product & Design: export (planning PR #81: checks pass, waits for your merge), photos (intent written, no spec yet)')
    expect(drawFloor(floor, null).map(t => t.source).join('')).toContain('Product &amp; Design · 2')
    expect(toGo(floor)).toBe(toGo(withDocs([])))
  })

  test('a document does not look like the box of a ticket', () => {
    // No tickets here, so nothing else is on the belt.
    const drawn = (work: string[]) => drawFloor(buildFloor({ ...prepLog, github: { tickets: [], prs: [] }, intents: { base: [], work } }), null).map(t => t.source).join('')
    const [none, some] = [drawn([]), drawn(['intent/photos/intent.md'])]
    expect([none.includes('class="page"'), some.includes('class="page"')]).toEqual([false, true])
    // A box shows its ticket's number; a sheet of paper has none.
    expect(some).not.toContain('class="no"')
  })

  test('when its planning PR merges it leaves on the belt, once; a PR closed without merging just goes', () => {
    const open = withDocs(['intent/photos/intent.md'], [], [spec()])
    const merged = withDocs(['intent/photos/intent.md'], ['intent/photos/spec.md'])
    const after = advance(open, merged)
    expect(after.docs?.map(d => [d.slug, d.isLeaving])).toEqual([['photos', true]])
    expect(countAt('product', after)).toBe(0)
    expect(floorText(after)).not.toContain('Product')
    expect(drawFloor(after, null).filter(t => t.source.includes('class="leaving"')).map(t => t.key).sort()).toEqual(expect.arrayContaining(['product', 'queue']))
    // The same floor again is left alone; the next change takes it away.
    expect(advance(after, merged)).toBe(after)
    expect(advance(after, { ...merged, shipped: 9 }).docs).toEqual([])
    expect(advance(open, withDocs([])).docs).toEqual([])
  })
})

test('every department has its sign with its count, in the order work flows', () => {
  expect(STATIONS.map(s => s.label)).toEqual(['Product & Design', 'Intake', 'Planning', 'Engineering', 'Review', 'QA', 'Release'])
  const drawn = drawFloor(crowdedFloor(), null).map(t => t.source).join('')
  for (const sign of ['Product &amp; Design · 3', 'Intake · 12', 'Planning · 5', 'Engineering · 5', 'Review · 5', 'QA · 5', 'Release · 99', 'Lounge · 8']) expect([sign, drawn.includes(`>${sign}</text>`)]).toEqual([sign, true])
  for (const old of ['Queue', 'Plan ', 'Build', 'CI', 'Shipped', 'Break room']) expect([old, drawn.includes(`>${old.trim()} ·`)]).toEqual([old, false])
})

test('signs stay in the picture and clear of each other, however much there is to count', () => {
  const floor = crowdedFloor()
  const many = { ...floor, shipped: 2345, docs: Array.from({ length: 12 }, (_, i) => ({ slug: `s${i}`, kind: 'intent' as const, note: '', pr: null })), crates: floor.crates.flatMap(c => Array.from({ length: 25 }, (_, i) => ({ ...c, number: c.number * 100 + i }))) }
  for (const f of [floor, many, { ...floor, crates: [], workers: [] }]) {
    const signs = signsOf(f).map(s => ({ text: s.text, box: signBox(s) }))
    expect(signs).toHaveLength(8)
    for (const { text, box } of signs) {
      expect([text, box[0] >= VIEW[0], box[1] >= VIEW[1], box[2] <= VIEW[2], box[3] <= VIEW[3]]).toEqual([text, true, true, true, true])
      for (const other of signs) if (other.text !== text) expect([text, other.text, box[0] < other.box[2] && other.box[0] < box[2] && box[1] < other.box[3] && other.box[1] < box[3] && Math.abs(box[0] - other.box[0]) < 60]).toEqual([text, other.text, false])
    }
  }
})

describe('an office', () => {
  const drawn = (f: Floor) => drawFloor(f, null).map(t => t.source).join('')

  test('has desks, glass walls, a meeting table, a whiteboard, a printer, plants and lamps, and nothing from outdoors', () => {
    const office = drawn(crowdedFloor())
    for (const thing of ['desk', 'glass-wall', 'meeting-table', 'whiteboard', 'printer', 'leaves', 'lampshade', 'window']) expect([thing, office.includes(`class="${thing}"`)]).toEqual([thing, true])
    for (const thing of ['cone', 'road', 'brick', 'smoke', 'tyre']) expect([thing, office.includes(`class="${thing}`)]).toEqual([thing, false])
  })

  test('arrows on the belt lead from each department to the next', () => {
    expect(ARROWS.map(a => [a.from, a.to])).toEqual([['product', 'queue'], ['queue', 'plan'], ['plan', 'build'], ['build', 'review'], ['review', 'ci'], ['ci', 'shipped']])
    const far = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1])
    for (const { from, to, tail, tip } of ARROWS) {
      expect([from, far(tip, GROUND[to]) < far(tail, GROUND[to]), far(tail, GROUND[from]) < far(tip, GROUND[from])]).toEqual([from, true, true])
    }
    expect([...new Set([...drawn(crowdedFloor()).matchAll(/class="arrow"[^>]*d="([^"]+)"/g)].map(m => m[1]))]).toHaveLength(ARROWS.length)
  })

  test('the screens in Engineering are off, and the parcels are not there, while there is nothing to show', () => {
    const asleep = { ...crowdedFloor(), workers: crowdedFloor().workers.map(w => ({ ...w, state: 'idle' as const })) }
    expect([drawn(crowdedFloor()).includes('class="monitor on"'), drawn(asleep).includes('class="monitor on"')]).toEqual([true, false])
    expect([drawn(asleep).includes('class="parcels"'), drawn({ ...asleep, shipped: 0, crates: [] }).includes('class="parcels"')]).toEqual([true, false])
  })
})

test('a ticket is shipped today only on the day its issue was closed', () => {
  const day = (d: number, hour = 12) => new Date(2026, 11, d, hour)
  const floorOn = (now: Date) => buildFloor({ ...prepLog, now, github: { prs: [], tickets: [ticket(46, false, day(23, 1).toISOString()), ticket(42, false, day(22, 23).toISOString())] } })
  const today = (f: Floor) => f.crates.filter(c => c.isToday).map(c => c.number)
  expect([22, 23, 24].map(d => today(floorOn(day(d))))).toEqual([[42], [46], []])
  // Past midnight the floor is a new one, so the picture stops saying it.
  expect(today(advance(floorOn(day(23)), floorOn(day(24))))).toEqual([])
})

describe('the manager and the staff', () => {
  const drawn = (f: Floor) => drawFloor(f, null).map(t => t.source).join('')
  const crowd = crowdedFloor()
  const asleep = { ...crowd, workers: crowd.workers.map(w => ({ ...w, state: 'idle' as const, waitingFor: null })) }
  /** The parts a drawing holds, by name. */
  const partOf = (source: string, id: string) => new RegExp(`<g id="${id}">(.*?)</g>(?=<g id=|</defs>)`).exec(source)?.[1] ?? ''

  test('wear what no session wears, and no hard hat, letter or name', () => {
    const office = drawn(crowd)
    for (const thing of ['tie', 'clipboard', 'apron']) expect([thing, office.includes(`class="${thing}"`)]).toEqual([thing, true])
    for (const who of ['boss', 'staff']) {
      const look = partOf(office, who)
      expect(look.length > 100).toBe(true)
      expect(look).not.toMatch(/hat|letter|flag|<text/)
    }
    for (const job of ['plan', 'build', 'review', 'ci', 'wait', 'sleep']) expect(partOf(office, `at-${job}`)).not.toMatch(/class="(tie|clipboard|apron)"/)
    // With every session asleep nobody has a hard hat on.
    expect(drawn(asleep)).not.toContain('href="#hat"')
  })

  test('are never counted: letters, lamps, signs and texts are those of the sessions', () => {
    const none = { ...crowd, workers: [] }
    expect(drawn(none)).toContain('class="tie"')
    expect(drawn(none)).not.toMatch(/class="(letter|flag|lamp [^"]*|call)"/)
    expect(signsOf(none).find(s => s.place === 'rest')?.text).toBe('Lounge')
    expect(floorText(crowd) + describeFloor(crowd)).not.toMatch(/manager|staff/i)
  })

  test('nothing suggests work on a ticket while every session sleeps', () => {
    const office = drawn(asleep)
    for (const sign of ['tread run', 'monitor on', 'typing', 'sketch', 'class="look"', 'lever', 'lamp on', 'lamp stop', 'drip', 'led ok busy']) expect([sign, office.includes(sign)]).toEqual([sign, false])
  })

  test('at most five staff, none of them at a department where sessions work', () => {
    expect(STAFF.length <= 5).toBe(true)
    for (const s of STAFF) for (const id of ['plan', 'build', 'review', 'ci'] as const) expect(Math.hypot(s.x - GROUND[id][0], s.y - GROUND[id][1]) > 150).toBe(true)
  })

  test('the manager walks from stop to stop, and stands still where he talks', () => {
    const { seconds, path, talks } = roundOf(crowd)
    expect([path[0]?.at, path.at(-1)?.at]).toEqual([0, seconds])
    expect(path.at(-1)).toMatchObject({ lane: path[0]?.lane, x: path[0]?.x })
    for (const [i, p] of path.entries()) {
      const next = path[i + 1]
      if (!next) continue
      expect(next.at >= p.at).toBe(true)
      // From one row to the other he leaves the picture on the left and comes back there.
      if (next.lane !== p.lane) for (const q of [p, next]) expect((q.x - LANES[q.lane].y) * 0.866 < VIEW[0] - 30).toBe(true)
    }
    for (const t of talks.filter(t => t.isRound)) {
      const [from, to] = [path.filter(p => p.at <= t.at + 0.01).at(-1), path.find(p => p.at >= t.at + SAY - 0.01)]
      expect([t.text, from?.x, from?.lane]).toEqual([t.text, to?.x, to?.lane])
    }
  })

  test('the same work gives the same picture, so he is not sent back to the start', () => {
    const notes = (step: string) => ({ size: step.length, step, done: 1, steps: 3, doing: step, tickets: [], reports: [] })
    const seen = (step: string) => drawn({ ...crowd, workers: crowd.workers.map(w => ({ ...w, notes: notes(step) })) })
    expect(seen('one')).toBe(seen('another step'))
  })

  test('with no work he stands in the picture, in silence', () => {
    const empty = { ...crowd, crates: [], docs: [], workers: [], shipped: 0 }
    expect(roundOf(empty).talks).toEqual([])
    expect(drawn(empty)).not.toContain('class="talk"')
    expect(drawn(empty)).toContain('class="tie"')
  })
})

test('every note the factory writes has its own answer', () => {
  const branches: TicketBranch[][] = [[], [{ ticket: 1, hasPlan: false, isCodeChanged: false }], [{ ticket: 1, hasPlan: true, isCodeChanged: false }], [{ ticket: 1, hasPlan: true, isCodeChanged: true }]]
  const prs = (['fail', 'pass', 'pending', 'none'] as const).map(checks => ({ ...pull(70, '1-one', 'pass'), checks }))
  const base = { ...prepLog, sessions: [], branches: [] }
  const one = [ticket(1, true)]
  const floors = [
    ...branches.map(b => buildFloor({ ...base, branches: b, github: { tickets: one, prs: [] } })),
    ...prs.map(p => buildFloor({ ...base, github: { tickets: one, prs: [p] } })),
    buildFloor({ ...base, github: { tickets: one, prs: [], merged: [{ number: 70, branch: '1-one', head: 'a', url: '' }] } }),
    ...prs.map(p => buildFloor({ ...base, github: { tickets: [], prs: [{ ...p, branch: 'spec/export' }] } })),
    ...[['intent/x/intent.md'], ['intent/x/intent.md', 'intent/x/spec.md']].map(work => buildFloor({ ...base, github: { tickets: [], prs: [] }, intents: { base: [], work } })),
  ]
  const answers = floors.map(f => stopsOf(f)[0]?.lines[1])
  expect(answers).toHaveLength(15)
  for (const a of answers) expect(a).not.toMatch(/^In /)
  // Nine for tickets, four for planning PRs with the same checks, two for documents without one.
  expect(new Set(answers).size).toBe(11)
})

describe('speech bubbles', () => {
  const crowd = crowdedFloor()
  const meets = (a: readonly number[], b: readonly number[]) => a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!
  const lounge = (n: number, wait: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: 's', state: i < wait ? ('waiting' as const) : ('idle' as const), waitingFor: 'permission prompt', hostId: null, notes: null, ticket: null }))
  const floors: [string, Floor][] = [
    ['crowded', crowd],
    ['prep-log', buildFloor(prepLog)],
    ['no sessions', { ...crowd, workers: [] }],
    ...[1, 2, 3].flatMap(n => ['planning PR #80: checks pass, waits for your merge', 'intent written, no spec yet', 'spec written, no planning PR yet'].map((note): [string, Floor] => [`${n} documents, ${note}`, { ...crowd, docs: (crowd.docs ?? []).slice(0, n).map(d => ({ ...d, note })) }])),
    ['one of each', { ...crowd, crates: crowd.crates.filter((c, i, all) => all.findIndex(x => x.station === c.station) === i) }],
    ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => [n, 8].map((all): [string, Floor] => [`${n} of ${all} in the lounge wait`, { ...crowd, workers: lounge(all, n) }])),
    ...(['plan', 'build', 'review', 'ci'] as const).flatMap(id => [1, 2, 3].map((n): [string, Floor] => {
      const here = crowd.crates.filter(c => c.station === id)
      return [`${n} at ${id}, one waiting`, { ...crowd, workers: Array.from({ length: n }, (_, i) => ({ id: `w${i}`, name: 'w', state: i === 0 ? ('waiting' as const) : ('busy' as const), waitingFor: null, hostId: null, notes: null, ticket: here[i]?.number ?? null })) }]
    })),
    // Few tickets and short signs: here a tail that heeds no sign would cross one.
    ...(['plan', 'build', 'review', 'ci', 'shipped'] as const).map((id): [string, Floor] => {
      const crates = crowd.crates.filter((c, i, all) => all.findIndex(x => x.station === c.station) === i)
      const ticket = crates.find(c => c.station === id)?.number ?? null
      return [`three work at ${id}, one ticket each`, { ...crowd, shipped: 0, crates, workers: [0, 1, 2].map(i => ({ id: `w${i}`, name: 'w', state: 'busy', waitingFor: null, hostId: null, notes: null, ticket })) }]
    }),
  ]

  test('none lies over a sign, a letter or the "!" of a waiting session, and all are inside the picture', () => {
    for (const [name, f] of floors) {
      const keep = [...signsOf(f).flatMap(s => signSlices(s).map(box => ({ what: s.text, box }))), ...marksOf(f).map(m => ({ what: m.what, box: m.box }))]
      const { talks } = roundOf(f)
      expect([name, talks.length > 0]).toEqual([name, true])
      for (const t of talks) {
        // The bubble and its tail.
        for (const part of [t.box, ...tailSlices(t.box, t.tip)]) expect([name, t.text, keep.filter(k => meets(part, k.box)).map(k => k.what)]).toEqual([name, t.text, []])
        expect([name, t.text, t.box[0] >= VIEW[0] && t.box[1] >= VIEW[1] && t.box[2] <= VIEW[2] && t.box[3] <= VIEW[3]]).toEqual([name, t.text, true])
      }
    }
  })

  test('an answer does not hide the manager who asked', () => {
    for (const [name, f] of floors) {
      const { path, talks } = roundOf(f)
      const hidden = talks.filter(t => {
        const at = path.filter(p => p.at <= t.at + 0.01).at(-1)
        if (!t.isRound || !at) return false
        const [x, y] = [at.x, LANES[at.lane].y]
        const face = [(x - y) * 0.866 - 26, (x + y) / 2 - 44, (x - y) * 0.866 + 26, (x + y) / 2 - 6]
        return meets(t.box, face)
      })
      expect([name, hidden.map(t => t.text)]).toEqual([name, []])
    }
  })

  test('its tail arrives at who speaks, so nobody seems to say what another does', () => {
    for (const [name, f] of floors) {
      const short = roundOf(f).talks.filter(t => {
        const { from, dx, dy } = tailOf(t.box, t.tip)
        return Math.hypot(t.tip[0] - from - dx, t.tip[1] - t.box[3] - dy) > 12
      })
      expect([name, short.map(t => t.text)]).toEqual([name, []])
    }
  })

  test('every line that was chosen finds a place', () => {
    for (const [name, f] of floors) {
      const said = roundOf(f).talks.map(t => t.text)
      const lost = [...stopsOf(f), ...chatOf(f)].flatMap(x => x.lines).filter(line => {
        const i = said.indexOf(line)
        if (i >= 0) said.splice(i, 1)
        return i < 0
      })
      expect([name, lost, said]).toEqual([name, [], []])
    }
  })

  test('at most two at once, and the two never touch', () => {
    for (const [name, f] of floors) {
      const { seconds, talks } = roundOf(f)
      for (const t of talks) expect([name, t.at >= 0 && t.at + SAY <= seconds]).toEqual([name, true])
      for (const t of talks) {
        const same = talks.filter(o => o.at < t.at + SAY && t.at < o.at + SAY)
        // The most show at a moment when one has just begun.
        expect([name, t.text, talks.filter(o => o.at <= t.at && t.at < o.at + SAY).length <= 2]).toEqual([name, t.text, true])
        for (const o of same) if (o !== t) expect([name, t.text, o.text, meets(t.box, o.box)]).toEqual([name, t.text, o.text, false])
      }
    }
  })

  test('are read in a chat 500 pixels wide, and gone with reduced motion', () => {
    const size = Number(/\.said\{[^}]*font-size:(\d+)px/.exec(STYLE)?.[1])
    expect(size * (500 / SIZE.width) >= 11).toBe(true)
    // Shown only by their animation: without it they stay out of sight.
    expect(STYLE).toMatch(/\.talk\{opacity:0/)
    // Each shows for as long as it takes to read it, once in a round.
    const css = drawFloor(crowd, null).map(t => t.source).join('')
    const { seconds } = roundOf(crowd)
    expect(css).toContain(`.talk{animation:talk ${seconds}s`)
    expect(SAY >= 3).toBe(true)
  })
})

describe('advance', () => {
  test('an unchanged floor is the same object, so its animation is not restarted', () => {
    const first = buildFloor(prepLog)
    expect(advance(first, buildFloor(prepLog))).toBe(first)
  })

  test('a crate that changed station remembers where it came from, once', () => {
    const first = buildFloor({ ...prepLog, github: { tickets, prs: [] } })
    const moved = advance(first, buildFloor(prepLog))
    expect(moved.crates.find(c => c.number === 48)?.from).toBe('build')
    expect(moved.crates.find(c => c.number === 49)?.from).toBe(null)
    expect(advance(moved, buildFloor(prepLog))).toBe(moved)
  })
})

describe('the story of a ticket', () => {
  const floor = buildFloor(prepLog)

  test('who worked on it, and when', () => {
    expect(workedOn(48, floor).map(s => [s.worker.name, s.from, s.to])).toEqual([['redesign', '2026-12-23T03:50:00Z', '2026-12-23T03:53:00Z']])
    expect(workedOn(52, floor)).toEqual([])
  })

  test('a report is about the tickets it names, a range included, or was written on', () => {
    const said = (text: string, ticket: number | null = null) => ({ at: '', ticket, text })
    expect(isAbout(said('Issues #48 to #52 are built.'), 50)).toBe(true)
    expect(isAbout(said('Tickets #40, #41 and #42.'), 41)).toBe(true)
    expect(isAbout(said('Issue #148 is open.'), 48)).toBe(false)
    expect(isAbout(said('All done.', 48), 48)).toBe(true)
    expect(isAbout(said('All done.'), 48)).toBe(false)
  })

  test("each session's latest report on them, in its own words", () => {
    expect(reportsOn([50, 51], floor).map(r => r.text)).toEqual(['Issues #48 to #52 are built in five stacked PRs, #53 to #57.'])
    expect(reportsOn([49, 50], floor).map(r => r.text)).toEqual(['The warning now has a heading.'])
  })

  test('times read as today or with their day', () => {
    const now = new Date(2026, 11, 23, 13, 0)
    expect(clockTime(new Date(2026, 11, 23, 9, 5).toISOString(), now)).toBe('09:05')
    expect(clockTime(new Date(2026, 11, 22, 20, 53).toISOString(), now)).toBe('22 Dec, 20:53')
    expect(clockTime('soon', now)).toBe('')
  })
})

describe('drawFloor', () => {
  const draw = (over: Partial<typeof prepLog> = {}, picked: Parameters<typeof drawFloor>[1] = null) => drawFloor(buildFloor({ ...prepLog, ...over }), picked)
  const whole = (tiles: ReturnType<typeof draw>) => tiles.map(t => t.source).join('')

  test('the tiles cover the scene exactly: no gap, no overlap, nothing left out', () => {
    const views = draw().map(t => /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(t.source)?.slice(1).map(Number) ?? [])
    for (const column of [0, 1, 2, 3]) {
      const here = views.filter(v => v[0] === -350 + column * 225).sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0))
      let y = -368
      for (const [, top = 0, width, height = 0] of here) {
        expect([top, width]).toEqual([y, 225])
        y = top + height
      }
      expect(y).toBe(598)
    }
    expect(new Set(TILES.map(t => t.place))).toEqual(new Set(['product', 'queue', 'plan', 'build', 'review', 'ci', 'shipped', 'rest']))
  })

  test('every box in the picture has its own place to click, and its number is inside it', () => {
    const many = Array.from({ length: 30 }, (_, i) => ticket(i + 1, true))
    const floor = buildFloor({ ...prepLog, github: { tickets: [...many, ...tickets.filter(t => t.isDone)], prs: many.slice(0, 5).map(t => pull(t.number + 100, `${t.number}-x`, 'pass')) }, branches: many.slice(5, 20).map(t => ({ ticket: t.number, hasPlan: true, isCodeChanged: t.number % 2 === 0 })) })
    const boxes = boxesOn(floor)
    // Where the picture puts each crate; its number is painted on its left face.
    const drawn = new Map([...whole(drawFloor(floor, null)).matchAll(/<g transform="translate\((\S+) (\S+)\)">(?:(?!<g ).)*?class="no[^>]*>#(\d+)</g)].map(m => [Number(m[3]), [Number(m[1]) + 350 - 20, Number(m[2]) - TILES[0]!.top - 10] as const]))
    expect(drawn.size > 15).toBe(true)
    expect(new Set(boxes.map(b => b.number))).toEqual(new Set(drawn.keys()))
    for (const [number, [cx, cy]] of drawn) {
      // Of boxes that overlap, the later one gets the click.
      const hit = boxes.filter(b => cx > b.x && cx < b.x + b.width && cy > b.y && cy < b.y + b.height).at(-1)
      expect([number, hit?.number]).toEqual([number, number])
    }
  })

  test('all tiles change together, so their animations stay in step across the joins', () => {
    const marks = (tiles: ReturnType<typeof draw>) => new Set(tiles.map(t => / id="(\w+)"/.exec(t.source)?.[1]))
    expect(marks(draw()).size).toBe(1)
    expect(marks(draw({}, 'build'))).not.toEqual(marks(draw()))
    expect(draw()).toEqual(draw())
  })

  test('what a session writes does not restart the animation', () => {
    const later = new Map([['redesign', { ...redesign, step: 'Update the PR', done: 3 }]])
    expect(draw({ notes: later })).toEqual(draw())
  })

  test('a moved crate starts its slide at the old station and ends in place, in every tile it crosses', () => {
    const before = buildFloor({ ...prepLog, github: { tickets, prs: [] } })
    const tiles = drawFloor(advance(before, buildFloor(prepLog)), null)
    // Review is one grid step to the left of Build and one down.
    for (const t of tiles) {
      expect(t.source).toContain('@keyframes move48{0%{transform:translate(220px,-127px)}')
      expect(t.source).toContain('100%{transform:translate(0px,0px)}}')
      expect(t.source).toContain('move48 3s')
    }
    expect(whole(tiles)).not.toContain('@keyframes move49')
  })

  test('the belt runs only while a session works', () => {
    expect(whole(draw())).not.toContain('class="tread run"')
    expect(whole(draw({ sessions: [session('redesign', { state: 'busy' })] }))).toContain('class="tread run"')
  })

  test('each worker does the job of its station', () => {
    const work = { bob: 'work', pace: 'carry', hop: 'wait', breathe: 'sleep' } as const
    const jobs = (over: Partial<typeof prepLog>, state: SessionRecord['state']) => {
      const tiles = draw({ sessions: [session('one', { state })], ...over })
      return [...new Set(tiles.flatMap(t => [...t.source.matchAll(/<g class="(bob|pace|hop|breathe)"/g)].map(m => `${work[m[1] as keyof typeof work]}`)))]
    }
    const tool = (over: Partial<typeof prepLog>) =>
      ['sketch', 'typing', 'look', 'lever'].filter(c => whole(draw({ sessions: [session('one', { state: 'busy' })], ...over })).includes(`<g class="${c}"`))
    const pr = (checks: 'pass' | 'fail') => ({ github: { tickets, prs: [pull(54, '49-green', checks)] } })
    expect(jobs({ branches: [] }, 'busy')).toEqual(['carry'])
    expect(tool({ branches: [{ ticket: 49, hasPlan: true, isCodeChanged: false }] })).toEqual(['sketch'])
    expect(tool({})).toEqual(['typing'])
    expect(tool(pr('pass'))).toEqual(['look'])
    expect(tool(pr('fail'))).toEqual(['lever'])
    expect(jobs({}, 'waiting')).toEqual(['wait'])
    expect(jobs({}, 'idle')).toEqual(['sleep'])
  })

  test('a full station stacks two more crates; the queue keeps them on its rack', () => {
    const many = Array.from({ length: 6 }, (_, i) => ticket(i + 1, true))
    const crates = (branches: typeof prepLog.branches, place: string) =>
      [...(draw({ github: { tickets: many, prs: [] }, branches }).find(t => t.key === place)?.source ?? '').matchAll(/class="no"[^>]*>#(\d+)</g)].map(m => Number(m[1]))
    expect(crates(many.map(t => ({ ticket: t.number, hasPlan: true, isCodeChanged: true })), 'build')).toEqual([1, 2, 3, 4, 5])
    expect(crates([], 'queue')).toEqual([1, 2, 3])
  })

  test('building is coding with a coffee: a screen of code, typing hands, and a mug it sips from', () => {
    const at = (state: SessionRecord['state']) => whole(draw({ sessions: [session('one', { state })] }))
    for (const part of ['class="code c1"', 'class="typing far"', 'class="sip"', 'class="steam"']) expect(at('busy')).toContain(part)
    // Only while someone is really building.
    expect(at('idle')).not.toContain('class="typing')
    expect(at('idle')).not.toContain('class="sip"')
  })

  test("each station's details follow what is really there", () => {
    const has = (over: Partial<typeof prepLog>, part: string) => whole(draw(over)).includes(part)
    const only = (...numbers: number[]) => ({ tickets: numbers.map(n => ticket(n, true)), prs: [] })
    const red = { github: { tickets, prs: [pull(54, '49-green', 'fail')] } }
    // The clock runs while tickets wait, and the alarm while checks fail.
    expect([has({}, 'ticking-clock'), has({ github: only(49) }, 'ticking-clock')]).toEqual([true, false])
    expect([has(red, 'beacon alarm'), has({}, 'beacon alarm')]).toEqual([true, false])
    // The flag is out once something has shipped.
    expect([has({}, 'flagcloth'), has({ github: only(49) }, 'flagcloth')]).toEqual([true, false])
    // Ideas, glasses and the approving tick belong to a session at work there.
    const busy = { sessions: [session('one', { state: 'busy' as const })] }
    const reviewing = { ...busy, github: { tickets, prs: [pull(54, '49-green', 'pass')] } }
    expect([has({ ...busy, branches: [] }, 'class="idea"'), has({ ...busy, branches: [{ ticket: 49, hasPlan: true, isCodeChanged: false }] }, 'class="idea"')]).toEqual([false, true])
    expect([has(reviewing, 'class="specs"'), has(reviewing, 'class="pass"'), has({}, 'class="specs"')]).toEqual([true, true, false])
  })

  test('confetti falls when a ticket ships, and only then', () => {
    const shipped = { tickets: tickets.map(t => (t.number === 48 ? { ...t, isOpen: false, isDone: true, closedAt: '2026-12-23T05:09:00Z' } : t)), prs: [] }
    const before = buildFloor(prepLog)
    const after = advance(before, buildFloor({ ...prepLog, github: shipped }))
    expect(whole(drawFloor(after, null))).toContain('class="confetti')
    expect(whole(drawFloor(before, null))).not.toContain('class="confetti')
    // A ticket that moved elsewhere is no reason to celebrate.
    const reviewed = advance(buildFloor({ ...prepLog, github: { tickets, prs: [] } }), before)
    expect(whole(drawFloor(reviewed, null))).not.toContain('class="confetti')
  })

  test('a tile carries every style and shared part it uses, and none it does not', () => {
    // Every station staffed, so that every kind of picture is in it.
    const spots = [50, 49, 48, 51].map(n => ({ path: `/w/t${n}`, branch: `${n}-x` }))
    const floor = buildFloor({
      ...prepLog,
      github: { tickets, prs: [pull(1, '48-x', 'pass'), pull(2, '51-x', 'fail')] },
      branches: [{ ticket: 50, hasPlan: true, isCodeChanged: false }, { ticket: 49, hasPlan: true, isCodeChanged: true }],
      worktrees: [...prepLog.worktrees, ...spots],
      sessions: [...spots.map(t => session(t.path, { cwd: t.path, state: 'busy' })), session('asleep'), session('stuck', { state: 'waiting' })],
    })
    expect(floor.workers.map(w => stationOf(w, floor)).sort()).toEqual(['build', 'build', 'ci', null, 'plan', 'review'])
    const tiles = drawFloor(floor, 'build')
    for (const { source } of tiles) {
      const style = /<style>([^]*?)<\/style>/.exec(source)?.[1] ?? ''
      const drawn = source.replace(/<style>[^]*?<\/style>/, '')
      const used = new Set([...drawn.matchAll(/class="([^"]*)"/g)].flatMap(m => (m[1] ?? '').split(' ')))
      for (const name of used) {
        // Rules of its own; one like `.led.ok.busy` is only needed where all three meet.
        const rule = new RegExp(`(?:^|[},])\\.${name}(?=[{,])`)
        if (rule.test(STYLE.replace(/\s*\n/g, ''))) expect([name, rule.test(style)]).toEqual([name, true])
      }
      for (const m of style.matchAll(/(?:^|\})\.([\w-]+)\{/g)) expect([m[1], used.has(m[1] ?? '')]).toEqual([m[1], true])
      for (const m of style.matchAll(/animation:([\w-]+)/g)) if (m[1] !== 'none') expect(style).toContain(`@keyframes ${m[1]}{`)
      for (const m of drawn.matchAll(/href="#([\w-]+)"/g)) expect(drawn).toContain(`<g id="${m[1]}">`)
    }
  })

  test('tickets that do not fit on the belt are still counted on the sign', () => {
    const many = Array.from({ length: 9 }, (_, i) => ticket(i + 1, true))
    expect(whole(draw({ github: { tickets: many, prs: [] }, branches: [] }))).toContain('Intake · 9')
  })

  test('every tile stays under the 131072 characters an Svg may have, and all of them under the app’s 262144 for a chat row', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...ticket(i + 1, true), title: 'x'.repeat(256) }))
    const branches = many.slice(0, 40).map(t => ({ ticket: t.number, hasPlan: true, isCodeChanged: t.number % 2 === 0 }))
    const sessions = Array.from({ length: 26 }, (_, i) => session(`s${i}`, { state: i % 3 ? 'busy' : 'waiting' }))
    const sizes = draw({ github: { tickets: many, prs: [] }, branches, sessions }, 'build').map(t => t.source.length)
    expect(Math.max(...sizes) < 131072).toBe(true)
    expect(sizes.reduce((a, b) => a + b, 0) < 262144).toBe(true)
  })
})

/** Every station full of boxes and sessions, the lounge too, and everything on the move at once. */
function crowdedFloor(): Floor {
  const before = { queue: null, plan: 'queue', build: 'plan', review: 'build', ci: 'review', shipped: 'review' } as const
  const notes = {
    queue: 'not started', plan: 'plan written, no code yet', build: 'plan written, code changed',
    review: 'PR #1500: checks pass, waits for your merge', ci: 'PR #1501: checks failing', shipped: 'PR #1502 merged, issue still open',
  }
  const doc = (slug: string, isLeaving = false) => ({ slug, kind: 'spec' as const, note: 'planning PR #80: checks pass, waits for your merge', pr: { number: 80, url: '' }, isLeaving })
  const stations = Object.keys(before) as (keyof typeof before)[]
  const crates = stations.flatMap((station, i) =>
    Array.from({ length: station === 'queue' ? 12 : 5 }, (_, k) => ({
      number: 1000 + i * 20 + k, title: 'A ticket with a title of ordinary length, as people write', station, from: before[station], note: notes[station], url: `https://github.com/me/prep-log/issues/${k}`, pr: null,
    })),
  )
  const worker = (id: string, state: 'busy' | 'waiting' | 'idle', on: number | null) => ({
    id, name: `Session ${id} with a name as long as they get`, state, waitingFor: 'permission prompt', hostId: 'local_ab-7', notes: redesign, ticket: on,
  })
  return {
    project: 'prep-log', shipped: 99, github: 'read', isSessionsRead: true, crates,
    docs: [doc('photo-export'), doc('offline'), doc('sharing'), doc('merged', true)],
    workers: [
      ...stations.flatMap(s => crates.filter(c => c.station === s).slice(0, 3).map((c, k) => worker(`${s}${k}`, k === 0 ? 'waiting' : 'busy', c.number))),
      ...Array.from({ length: 8 }, (_, k) => worker(`rest${k}`, k % 3 ? 'idle' : 'busy', null)),
    ],
  }
}

test('the most crowded floor stays under 235000 characters of pictures', () => {
  // As full as it gets: with every way to fill it, the fullest counts.
  const crowd = crowdedFloor()
  const ways: Floor[] = [crowd, { ...crowd, workers: crowd.workers.map(w => ({ ...w, state: w.state === 'waiting' ? 'busy' : w.state })) }, { ...crowd, workers: crowd.workers.map(w => ({ ...w, state: 'waiting' })) }, { ...crowd, workers: crowd.workers.slice(-8) }]
  const all = ways.map(f => drawFloor(f, 'build').map(t => t.source))
  const tiles = all.reduce((a, b) => (b.join('').length > a.join('').length ? b : a))
  const sizes = tiles.map(source => source.length)
  const total = sizes.reduce((a, b) => a + b, 0)
  console.log(`most crowded floor: ${total} characters of pictures, the largest ${Math.max(...sizes)}`)
  expect(total < 235_000).toBe(true)
  expect(Math.max(...sizes) < 131_072).toBe(true)
  // The app counts the whole row as JSON, its quotes escaped. What is under the scene needs its room too.
  expect(JSON.stringify(tiles).length < 262_144 - 12_000).toBe(true)
})

/** The row as JSON, as the app counts it, with these values where the view reads them from `$.state`. */
async function rowOf(floor: Floor, held: Record<string, unknown>): Promise<string> {
  const ui = { resolve: () => Object.fromEntries(['Box', 'Text', 'Button', 'Link', 'Svg', 'Code', 'Progress'].map(name => [name, name])) }
  const state = { get: async (ref: { key: string }) => ({ value: { shape: ref.key === 'preview' ? 'preview-2' : `${ref.key}-1`, value: held[ref.key] ?? null }, version: 1 }) }
  const engine = { ui, state } as unknown as Parameters<typeof factoryTree>[0]
  return JSON.stringify(await factoryTree(engine, { surface: 'desktop', props: {} } as Parameters<typeof factoryTree>[1], floor, 'chat', 'Phase: Build. Next: test first, build to the plan', () => {}))
}

test('the numbers under the scene start with the work nearest to done, and say how many are left out', async () => {
  const numbers = (row: string) => [...row.matchAll(/"work-(\d+)"/g)].map(m => Number(m[1]))
  const crowded = await rowOf(crowdedFloor(), {})
  // Twelve wait in Intake there; what people work on comes before them.
  expect(numbers(crowded)).toEqual([1080, 1081, 1082, 1083, 1084, 1060, 1061, 1062, 1063, 1064, 1040, 1041])
  // A text is held in pieces: "and ", 20, " more".
  expect(/"and ","?(\d+)"?," more"/.exec(crowded)?.[1]).toBe('20')
  const few = await rowOf(buildFloor({ ...prepLog, branches: [] }), {})
  expect([numbers(few).length > 0, / more"/.test(few)]).toEqual([true, false])
})

test('a box names a resting session only when it worked on the ticket, not for the branch of a checkout it shares', async () => {
  // Both rest in the main checkout, which is on #49's branch.
  const other: Notes = { ...redesign, tickets: [{ number: 52, from: redesign.tickets[0]?.from ?? '', to: redesign.tickets[0]?.to ?? '' }], steps: 7, done: 7 }
  const both = (state: 'idle' | 'busy') =>
    buildFloor({ ...prepLog, sessions: [session('planning', { state, hostId: 'local_1' }), session('redesign', { hostId: 'local_2' })], notes: new Map([['redesign', { ...redesign, steps: 0, done: 0 }], ['planning', other]]) })
  const named = async (state: 'idle' | 'busy') => {
    const row = await rowOf(both(state), { ticket: 49 })
    return [/"Resting"/.test(row), /Open \w · planning/.test(row), row.includes("The session's steps")]
  }
  expect(await named('idle')).toEqual([true, false, false])
  // One that works there now is on it.
  expect(await named('busy')).toEqual([true, true, true])
})

test('the whole row fits in a chat, with the fullest box or any department open', async $ => {
  const path = 'app/Domain/With/A/Rather/Long/Path/ThatPeopleReallyWrite/AndThenSomeFileName.php'
  const full: Preview = {
    ticket: 1040, purpose: 'x'.repeat(280), criteria: { done: 2, total: 9 }, against: 'a-branch-with-a-name-as-long-as-people-write', more: 75, hidden: [path, path, path],
    files: Array.from({ length: 8 }, () => ({ path, added: 1234, removed: 432, isHidden: false })),
    latest: { path, diff: Array.from({ length: 12 }, () => `+${'y'.repeat(200)}`).join('\n') },
    commits: [1, 2, 3].map(i => ({ id: `abc${i}`, at: '2026-12-23T10:00:00Z', subject: 'feat: a subject as long as people write them, more or less' })),
    checks: Array.from({ length: 12 }, (_, i) => ({ name: `tests / php 8.${i}`, result: 'passed' })),
  }
  const sizeWith = async (box: number | null, place: string | null) => {
    const row = await rowOf(crowdedFloor(), { ticket: box, place, preview: full })
    expect([box, place, row.includes(box ? 'Last commits' : place ? '"Close"' : 'Look inside')]).toEqual([box, place, true])
    return row.length
  }
  const places = [...STATIONS.map(s => s.id), 'rest']
  const sizes = [await sizeWith(1040, null), await sizeWith(null, null), ...(await Promise.all(places.map(p => sizeWith(null, p))))]
  console.log(`the whole row in the fullest case: ${Math.max(...sizes)} of 262144 characters`)
  // The app refuses a row that is larger, and would show nothing at all.
  expect(Math.max(...sizes) < 255_000).toBe(true)
})

describe('parsing', () => {
  // The shape of ~/.claude/sessions/88121.json on that day, ids shortened.
  const record = {
    pid: 88121,
    sessionId: 'd5d8c825-3699',
    cwd: DIR,
    hostSessionId: 'local_03fad168-1374',
    kind: 'interactive',
    name: 'Build the Prep Log redesign (#48–#52)',
    status: 'waiting',
    waitingFor: 'permission prompt',
    updatedAt: 1797998335670,
  }

  test("Claude Code's session record", () => {
    expect(parseSession(JSON.stringify(record))).toEqual({
      pid: 88121,
      id: 'd5d8c825-3699',
      name: 'Build the Prep Log redesign (#48–#52)',
      hostId: 'local_03fad168-1374',
      cwd: DIR,
      state: 'waiting',
      waitingFor: 'permission prompt',
    })
  })

  test('a record in a shape we do not know is unknown or dropped, never guessed', () => {
    expect(parseSession(JSON.stringify({ ...record, status: 'dancing' }))?.state).toBe('unknown')
    expect(parseSession(JSON.stringify({ ...record, cwd: undefined }))).toBe(null)
    expect(parseSession('{"pid": 1, "sess')).toBe(null)
    expect(parseSession('null')).toBe(null)
    // It ends up in a command, so nothing but an id gets through.
    expect(parseSession(JSON.stringify({ ...record, hostSessionId: 'local_1/../?x=1' }))?.hostId).toBe(null)
  })

  test('tickets, PRs and worktrees', () => {
    const issues = [
      { number: 48, title: 'A', state: 'OPEN', stateReason: '', closedAt: null },
      { number: 46, title: 'B', state: 'CLOSED', stateReason: 'COMPLETED', closedAt: '2026-12-23T02:40:00Z' },
      { number: 45, title: 'C', state: 'CLOSED', stateReason: 'NOT_PLANNED', closedAt: '2026-12-23T02:41:00Z' },
    ]
    expect(parseTickets(JSON.stringify(issues)).map(t => [t.number, t.isOpen, t.isDone])).toEqual([
      [48, true, false],
      [46, false, true],
      [45, false, false],
    ])
    const prs = [{ number: 53, headRefName: '48-x', url: 'https://github.com/me/p/pull/53', statusCheckRollup: [{ status: 'IN_PROGRESS', conclusion: '' }] }]
    expect(parseTicketPrs(JSON.stringify(prs))).toEqual([{ number: 53, branch: '48-x', checks: 'pending', url: 'https://github.com/me/p/pull/53' }])
    expect(
      parseWorktrees(`worktree ${DIR}\nHEAD d333b72\nbranch refs/heads/49-green\n\nworktree ${DIR}/x\nHEAD 0c96651\ndetached\n\n`),
    ).toEqual([
      { path: DIR, branch: '49-green' },
      { path: `${DIR}/x`, branch: null },
    ])
  })

  test('merged PRs carry the commit they were merged from', () => {
    const prs = [{ number: 62, headRefName: '58-start', headRefOid: '4356fe3', url: 'https://github.com/me/p/pull/62' }]
    expect(parseMerged(JSON.stringify(prs))).toEqual([{ number: 62, branch: '58-start', head: '4356fe3', url: 'https://github.com/me/p/pull/62' }])
  })

  test('notes come through whole or not at all', () => {
    expect(parseNotes(JSON.stringify({ a: redesign, b: { size: 1 }, c: null })).get('a')).toEqual(redesign)
    expect([...parseNotes(JSON.stringify({ a: redesign, b: { size: 1 }, c: null })).keys()]).toEqual(['a'])
  })

  test("a ticket branch's own plan counts, committed or not, and no other ticket's", () => {
    expect(ticketBranch(49, 'intent/49-green-colours/plan.md\nresources/js/app.tsx\n', '')).toEqual({ ticket: 49, hasPlan: true, isCodeChanged: true })
    expect(ticketBranch(6, '', '?? intent/mvp/plan-6.md\n')).toEqual({ ticket: 6, hasPlan: true, isCodeChanged: false })
    expect(ticketBranch(49, 'intent/48-show/plan.md\nintent/mvp/plan-149.md\n', '').hasPlan).toBe(false)
    expect([ticketOf('48-show'), ticketOf('claude/48-x'), ticketOf(null)]).toEqual([48, null, null])
  })
})

// ---- The pane, against a mocked machine --------------------------------------

const PANE = {
  plugin: 'studio',
  component: 'Pane',
  requestId: 'studio-factory',
  props: { title: 'Factory', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const
/** The row /factory printed in the chat, drawn on screen. */
const ROW = {
  plugin: 'studio',
  component: 'CommandOutput',
  requestId: 'row-1',
  props: { command: 'factory', args: '', text: 'as text', isErrored: false, onScreen: { first: 0, last: 9, of: 10 } },
} as const
const FACTORY = { command: 'factory', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as const

/** A machine the test can change while the pane is open. */
function machine(on: On, shut: string[] = []) {
  mock.store(on, { 'factory-shut': shut })
  const m = { status: 'busy', remote: 'origin\n', github: Promise.resolve(), placements: [] as (string | undefined)[], isOpen: false, reads: 0, prs: '[]', panes: [] as string[], hasScreen: true, root: DIR, tools: [] as string[], opened: [] as string[], notes: [] as string[],
    /** Answers of git and gh by a part of the command, files by path, and what was run. */
    answers: {} as Record<string, string>, files: {} as Record<string, { text: string; at?: number; isLink?: boolean }>, ran: [] as string[] }
  const run = (argv: readonly string[]) => {
    const cmd = argv.join(' ')
    m.ran.push(cmd)
    for (const [part, answer] of Object.entries(m.answers)) if (cmd.includes(part)) return answer
    if (cmd.includes('--state merged')) return '[]'
    if (cmd.includes('--show-toplevel')) return `${m.root}\n`
    if (cmd.includes('--git-common-dir')) return `${DIR}/.git\n`
    if (cmd.endsWith(' remote')) return m.remote
    if (cmd.includes('worktree list')) return `worktree ${DIR}\nHEAD d333b72\nbranch refs/heads/49-green\n`
    if (cmd.includes('main...HEAD')) return 'app/A.php\n'
    if (cmd.includes('branch --show-current')) return '49-green\n'
    if (cmd.includes('ls-files')) return 'intent/49-green/plan.md\n'
    if (cmd.includes('for-each-ref')) return 'main\n49-green\n'
    if (cmd.includes('main...49-green')) return 'intent/49-green/plan.md\napp/A.php\n'
    if (cmd.includes('issue list')) return JSON.stringify([{ number: 49, title: 'Green', state: 'OPEN', url: 'https://github.com/me/p/issues/49' }])
    if (cmd.includes('pr list')) return m.prs
    if (cmd.startsWith('ps ')) return '  7\n'
    if (cmd.includes('session_notes.py')) {
      m.notes.push(argv.slice(4).join(' '))
      return argv.includes('s7:0') ? JSON.stringify({ s7: redesign }) : '{}'
    }
    if (argv[0] === 'open') m.opened.push(argv[1] ?? '')
    return ''
  }
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', (_, e) => {
    m.panes.push(`open ${e.id}`)
    m.placements.push(e.placement)
    if (!m.hasScreen) return { value: { isPlaced: false as const, reason: 'no-surface' as const } }
    if (e.id === 'studio-factory') m.isOpen = true
    return { value: { isPlaced: true as const } }
  })
  on('ui.close', (_, e) => {
    m.panes.push(`close ${e.id}`)
    m.isOpen = false
    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: m.isOpen ? [{ id: 'studio-factory', title: 'Factory', isShown: true, isFocused: false, isPlaced: true }] : [],
  }))
  on('session.root', () => ({ value: m.root }))
  on('tool.register', (_, e) => {
    m.tools.push(e.name)
    return { value: { tool: `mcp__studio__${e.name}` } }
  })
  on('session.id', () => ({ value: 'me' }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  const there = [`${DIR}/.claude/hooks/test_guard.py`, '/w/plugins/studio', '/w/projects', `${DIR}/.git`]
  on('fs.exists', (_, e) => ({ value: there.includes(e.path) }))
  on('fs.list', (_, e) => {
    if (e.path === '/w/projects') {
      return { value: ['prep-log', 'notes'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })) }
    }
    m.reads += 1
    const file = (name: string) => ({ name, kind: 'file' as const, size: 1, mtimeMs: 0, isLink: false })
    return { value: [file('7.json'), file('8.json'), file('7.abc.key')] }
  })
  on('fs.read', (_, e) => {
    if (/\.key$|\.env/.test(e.path)) throw new Error('a key file must never be read')
    const file = m.files[e.path]
    if (file) return { value: file.text }
    const pid = Number(/(\d+)\.json$/.exec(e.path)?.[1])
    return { value: JSON.stringify({ pid, sessionId: `s${pid}`, cwd: DIR, name: `Session ${pid}`, status: m.status, waitingFor: 'permission prompt', hostSessionId: 'local_ab-7' }) }
  })
  on('fs.stat', (_, e) => {
    const file = m.files[e.path]
    return { value: { kind: 'file' as const, size: file?.text.length ?? 1, mtimeMs: file?.at ?? 0, isLink: file?.isLink ?? false } }
  })
  on('process.run', async (_, e) => {
    if (e.argv[0] === 'gh') await m.github
    return { value: { exitCode: 0, stdout: run(e.argv), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return m
}

test('/factory shows the floor on the desktop and in the terminal, without crashed sessions', async ($, on) => {
  mock.clock(on)
  machine(on)
  const out = await $.command.run(FACTORY)
  expect(out.text).toBe('prep-log: 0 shipped, 1 to go\nEngineering: #49\nSession 7: working on #49')

  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svg = await desktop.find({ type: 'Svg' })
  // An interactive Svg is a frame of fixed size: it showed the floor tiny, then cropped. And a
  // button can't hold one.
  expect(svg?.props.isInteractive).toBeUndefined()
  expect(svg?.props.source).toContain('width="450"')
  await desktop.unmount()
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await terminal.find({ key: 'go-build' }))?.text).toBe('▸ Engineering #49 A')
  await terminal.unmount()
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`clicking a station tells its story, and clicking again closes it (${surface})`, async ($, on) => {
    mock.clock(on)
    machine(on)
    await $.command.run(FACTORY)
    const row = await $.ui.mount({ ...ROW, surface })
    const says = async (text: RegExp) => (await row.find({ type: 'Text', text }))?.text
    expect(await says(/^Click a department/)).toBeDefined()
    expect(await says(/^A · Session 7/)).toBe('A · Session 7 on #49. Now: Merge forward and run all checks (step 3 of 4)')

    await row.press({ key: 'go-build' })
    expect(await says(/^Engineering · 1/)).toBe('Engineering · 1')
    expect(await says(/^Now:/)).toBe('Now: Merge forward and run all checks (step 3 of 4)')
    expect(await says(/^Latest action/)).toBe('Latest action: Run the test suite')
    expect(await says(/^#49/)).toBe('#49 Green')
    expect(await says(/^Worked on by/)).toMatch(/^Worked on by Session 7, .*\d\d:53 to .*\d\d:40$/)
    expect(await says(/^The warning/)).toBe('The warning now has a heading.')
    expect((await row.find({ type: 'Link' }))?.props.href).toBe('https://github.com/me/p/issues/49')

    await row.press({ key: 'go-plan' })
    expect(await says(/^No tickets are being planned/)).toBeDefined()
    expect(await says(/^#49/)).toBeUndefined()
    await row.press({ key: 'go-plan' })
    expect(await says(/^Click a department/)).toBeDefined()
    await row.unmount()
  })
}

// ---- What is in a box -----------------------------------------------------------

/** #49 half built: a plan with ticked boxes, committed and uncommitted changes, a PR with checks. */
function halfBuilt(m: ReturnType<typeof machine>) {
  m.prs = JSON.stringify([{ number: 54, headRefName: '49-green', url: 'https://github.com/me/p/pull/54', statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }, { name: 'lint', status: 'IN_PROGRESS', conclusion: '' }] }])
  m.answers = {
    'issue view 49': JSON.stringify({ body: '## Problem\n\nOrange is hard to read.' }),
    'merge-base': 'f0f0f0\n',
    'ls-files --cached --others --exclude-standard -- intent': 'intent/49-green/plan.md\n',
    '--numstat -z --no-renames --no-ext-diff f0f0f0': '40\t2\tresources/css/app.css\0' + '9\t0\tcomposer.lock\0' + Array.from({ length: 9 }, (_, i) => `${i + 1}\t0\tapp/F${i}.php\0`).join(''),
    'status --porcelain -z': ' M composer.lock\0 M resources/css/app.css\0?? notes.txt\0',
    'HEAD -- resources/css/app.css': '@@ -1,2 +1,2 @@\n a\n-old\n+new\n',
    'log -3': 'c1\t2026-12-23T05:00:00Z\tfeat: green buttons\nc2\t2026-12-23T04:00:00Z\ttest: contrast\n',
    'check-ignore': '',
    'show --numstat': '',
  }
  m.files = {
    [`${DIR}/intent/49-green/plan.md`]: { text: '## Acceptance criteria\n- [x] One\n- [x] Two\n- [ ] Three\n' },
    [`${DIR}/composer.lock`]: { text: '', at: 30 },
    [`${DIR}/resources/css/app.css`]: { text: '', at: 20 },
    [`${DIR}/notes.txt`]: { text: 'one\ntwo\n', at: 10 },
  }
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`clicking a box shows the work in it, in the owner's order (${surface})`, async ($, on) => {
    const clock = mock.clock(on)
    const m = machine(on)
    halfBuilt(m)
    await $.command.run(FACTORY)
    const row = await $.ui.mount({ ...ROW, surface })
    // On the desktop the box itself is pressed; a terminal has no picture, so its row is.
    await row.press({ key: surface === 'desktop' ? 'box-49' : 'work-49' })
    await clock.settle()
    const texts = (await row.findAll({ type: 'Text' })).map(t => t.text)
    const order = [/^#49 Green$/, /^Review\. PR #54: checks running$/, /^Orange is hard to read\.$/, /^Now: Merge forward and run all checks \(step 3 of 4\)$/, /^Latest action: Run the test suite$/, /^Changed against main$/, /^resources\/css\/app\.css/, /^Latest change: resources\/css\/app\.css$/, /^composer\.lock changed too/, /^Last commits$/, /green buttons$/, /contrast$/, /^Checks$/, /^ci: passed$/, /^lint: running$/]
    const found = order.map(want => texts.findIndex(t => want.test(t)))
    expect(found.map((i, k) => (i < 0 ? String(order[k]) : ''))).toEqual(order.map(() => ''))
    expect([...found].sort((a, b) => a - b)).toEqual(found)

    // The engine draws a bar's label and figure as text beside it.
    expect(texts).toContain('Acceptance criteria 2 of 3')
    // The eight largest, then how many more: ten changed against main, one hidden, and a new one.
    expect(texts.filter(t => /^(app|resources)\/\S+ /.test(t))).toHaveLength(8)
    expect(texts).toContain('and 4 more')
    const code = await row.find({ type: 'Code' })
    expect([code?.props.format, code?.props.source]).toEqual(['diff', '@@ -1,2 +1,2 @@\n a\n-old\n+new'])
    expect((await row.findAll({ type: 'Link' })).map(l => l.props.href)).toEqual(['https://github.com/me/p/pull/54', 'https://github.com/me/p/issues/49'])
    if (surface === 'desktop') {
      await row.press({ key: 'open-s7' })
      expect(m.opened).toEqual(['claude://claude.ai/epitaxy/local_ab-7'])
    }
    await row.unmount()
  })
}

/** #49's PR builds on #48's branch, which git may or may not know here. */
function stacked(m: ReturnType<typeof machine>, base: string, refs: string[]) {
  halfBuilt(m)
  m.prs = JSON.stringify([{ number: 54, headRefName: '49-green', baseRefName: base, url: 'https://github.com/me/p/pull/54', statusCheckRollup: [] }])
  m.answers = {
    [`refs/heads/${base} refs/remotes/*/${base}`]: refs.map(r => `${r}\n`).join(''),
    ...(refs.length > 0 && { [`merge-base 49-green ${refs.join(' ')}`]: 'b48b48\n' }),
    '--numstat -z --no-renames --no-ext-diff b48b48': '7\t1\tapp/Own.php\0',
    'b48b48..49-green': 'c1\t2026-12-23T05:00:00Z\tfeat: green buttons\n',
    ...m.answers,
  }
}
const boxTexts = async ($: Engine, on: On, set: (m: ReturnType<typeof machine>) => void) => {
  const clock = mock.clock(on)
  set(machine(on))
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'box-49' })
  await clock.settle()
  const texts = (await row.findAll({ type: 'Text' })).map(t => t.text)
  await row.unmount()
  return texts
}

test('a stacked PR shows only its own work: it is compared with the branch it builds on', async ($, on) => {
  const texts = await boxTexts($, on, m => stacked(m, '48-show', ['refs/heads/48-show', 'refs/remotes/origin/48-show']))
  expect(texts).toContain('Changed against 48-show')
  // Its own file and the uncommitted one; none of the eleven that #48 changed.
  expect(texts.filter(t => /^\S+ \+\d+ −\d+$/.test(t))).toEqual(['app/Own.php +7 −1', 'notes.txt +2 −0'])
  expect([texts.some(t => /feat: green buttons$/.test(t)), texts.some(t => /test: contrast$/.test(t))]).toEqual([true, false])
})

test('on main it counts what main holds on GitHub too, so work merged below it is not shown as its own', async ($, on) => {
  const texts = await boxTexts($, on, m => stacked(m, 'main', ['refs/heads/main', 'refs/remotes/origin/main']))
  expect(texts).toContain('Changed against main')
  expect(texts).toContain('app/Own.php +7 −1')
})

test('a base that git does not know here is not named: the box compares with main and says so', async ($, on) => {
  const texts = await boxTexts($, on, m => stacked(m, '48-gone', []))
  expect(texts.filter(t => /^Changed against/.test(t))).toEqual(['Changed against main'])
  expect(texts.some(t => /^resources\/css\/app\.css/.test(t))).toBe(true)
})

test('an open box is looked into again within ten seconds, a closed one not at all', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  halfBuilt(m)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const looks = () => m.ran.filter(cmd => cmd.includes('--numstat') || cmd.includes('issue view')).length
  await clock.advance(20_000)
  expect(looks()).toBe(0)

  await row.press({ key: 'box-49' })
  await clock.settle()
  m.answers['HEAD -- resources/css/app.css'] = '@@ -1,1 +1,1 @@\n-old\n+newer\n'
  await clock.advance(10_000)
  expect((await row.find({ type: 'Code' }))?.props.source).toContain('+newer')

  // The same box again shuts it.
  await row.press({ key: 'box-49' })
  const before = looks()
  await clock.advance(20_000)
  expect([looks() - before, await row.find({ type: 'Code' })]).toEqual([0, undefined])
  await row.unmount()
})

test('a secret that changed last is named, and never read', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  halfBuilt(m)
  Object.assign(m.answers, {
    'status --porcelain -z': '?? api/.env.local\0?? linked.txt\0 M ignored.php\0?? notes.txt\0',
    'check-ignore': 'ignored.php\n',
    'HEAD -- ': '@@ -1,1 +1,1 @@\n-old\n+DB_PASSWORD=hunter2\n',
  })
  Object.assign(m.files, {
    [`${DIR}/api/.env.local`]: { text: 'A=1', at: 90 },
    [`${DIR}/linked.txt`]: { text: 'what the link points to', at: 80, isLink: true },
    [`${DIR}/ignored.php`]: { text: '', at: 70 },
    [`${DIR}/notes.txt`]: { text: 'API_TOKEN=hunter2\n', at: 60 },
  })
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'box-49' })
  await clock.settle()
  const texts = (await row.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts.find(t => t.includes('changed too'))).toBe('api/.env.local, linked.txt, ignored.php changed too. What is in them is not shown.')
  expect((await row.find({ type: 'Code' }))?.props.source).toBe('@@ -0,0 +1,1 @@\n+API_TOKEN=••••••')
  expect(m.ran.filter(cmd => /(show|HEAD) .*-- (api|ignored|linked)/.test(cmd))).toEqual([])
  await row.unmount()
})

test('a box and a department are open one at a time', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  halfBuilt(m)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const has = async (text: RegExp) => (await row.find({ type: 'Text', text })) !== undefined
  await row.press({ key: 'go-review' })
  expect([await has(/ · 1$/), await has(/^Changed against main/)]).toEqual([true, false])
  // Its row there opens the box.
  await row.press({ key: 'work-49' })
  await clock.settle()
  expect([await has(/ · 1$/), await has(/^Changed against main/)]).toEqual([false, true])
  await row.press({ key: 'go-review' })
  expect([await has(/ · 1$/), await has(/^Changed against main/)]).toEqual([true, false])
  await row.unmount()
})

test('a merged ticket shows the work of its PR', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  m.answers = {
    '--state merged': JSON.stringify([{ number: 54, headRefName: '49-green', headRefOid: 'abc', url: 'https://github.com/me/p/pull/54' }]),
    'rev-parse 49-green': 'abc\n',
    'pr view 54': JSON.stringify({ commits: [{ oid: '4356fe3d9b', committedDate: '2026-12-23T07:08:58Z', messageHeadline: 'feat: green' }], files: [{ path: 'app/A.php', additions: 3, deletions: 1 }], statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }] }),
  }
  const out = await $.command.run(FACTORY)
  expect(out.text).toContain('#49 (merged, issue still open)')
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'box-49' })
  await clock.settle()
  const texts = (await row.findAll({ type: 'Text' })).map(t => t.text)
  for (const want of [/PR #54 merged, issue still open$/, /^app\/A\.php \+3 −1$/, /feat: green$/, /^ci: passed$/]) expect([String(want), texts.some(t => want.test(t))]).toEqual([String(want), true])
  await row.unmount()
})

test('Product tells which documents are being written, and links their PR', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.prs = JSON.stringify([{ number: 80, headRefName: 'spec/photos', url: 'https://github.com/me/p/pull/80', statusCheckRollup: [] }])
  m.answers = { 'ls-files --cached --others --exclude-standard -- intent': 'intent/export/intent.md\n' }
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect((await row.find({ type: 'Button', text: /^Product & Design:/ }))?.props.label).toBe('Product & Design: 2 documents, 0 sessions')
  await row.press({ key: 'go-product' })
  const texts = (await row.findAll({ type: 'Text' })).map(t => t.text)
  for (const want of ['Product & Design · 2', 'export', 'Intent written, no spec yet', 'photos', 'Planning PR #80: checks not started']) expect(texts).toContain(want)
  expect((await row.find({ type: 'Link' }))?.props.href).toBe('https://github.com/me/p/pull/80')
  await row.unmount()
})

test('the mockup of a design opens from its document, from the checkout it is in', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.answers = {
    'worktree list --porcelain': `worktree ${DIR}\nHEAD a\nbranch refs/heads/main\n\nworktree ${DIR}-photos\nHEAD b\nbranch refs/heads/spec/photos\n`,
    'ls-files --cached --others --exclude-standard -- intent': 'intent/photos/intent.md\nintent/photos/mockup.html\nintent/export/intent.md\n',
  }
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'go-product' })
  const buttons = (await row.findAll({ type: 'Button' })).map(b => b.props.label).filter(l => l === 'Open the mockup')
  expect(buttons.length).toBe(1)
  await row.press({ key: 'mockup-photos' })
  expect(m.opened).toEqual([`${DIR}-photos/intent/photos/mockup.html`])
  await row.unmount()
})

test('each view of the picture says who is real', async ($, on) => {
  mock.clock(on)
  machine(on)
  await $.command.run(FACTORY)
  const line = 'Lettered minions are real sessions; the manager and staff are not.'
  for (const surface of ['desktop', 'terminal'] as const) {
    const row = await $.ui.mount({ ...ROW, surface })
    expect([surface, (await row.findAll({ type: 'Text' })).filter(t => t.text === line).length]).toEqual([surface, surface === 'desktop' ? 1 : 0])
    await row.unmount()
  }
})

test('a box does not stay open when the factory turns to another project', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  halfBuilt(m)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'box-49' })
  await clock.settle()
  expect(await row.find({ type: 'Text', text: /^Changed against main/ })).toBeDefined()
  m.answers['--git-common-dir'] = '/w/projects/other/.git\n'
  await $.command.run(FACTORY)
  expect(await row.find({ type: 'Text', text: /^Changed against main/ })).toBeUndefined()
  await row.unmount()
})

test('a merged ticket with something new on its branch is back at work', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.answers = {
    '--state merged': JSON.stringify([{ number: 54, headRefName: '49-green', headRefOid: 'abc', url: '' }]),
    'rev-parse 49-green': 'def\n',
    'rev-list --count': '2\n',
  }
  expect((await $.command.run(FACTORY)).text).not.toContain('merged')
  // The same commits, squashed into main under another name.
  m.answers['rev-list --count'] = '0\n'
  expect((await $.command.run(FACTORY)).text).toContain('#49 (merged, issue still open)')
})

test('the break room tells what the resting sessions last reported', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.status = 'idle'
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'go-rest-2' })
  expect((await row.find({ type: 'Text', text: /^Lounge/ }))?.text).toBe('Lounge · 1')
  expect((await row.find({ type: 'Text', text: /^Worked on/ }))?.text).toMatch(/^Worked on #48 to #49, until .*\d\d:40$/)
  expect((await row.find({ type: 'Text', text: /^Reported/ }))?.text).toMatch(/^Reported .*\d\d:44: The warning now has a heading\.$/)
  await row.unmount()
})

test('a session is opened only by pressing its button', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'go-build' })
  expect(m.opened).toEqual([])
  await row.press({ key: 'open-s7' })
  expect(m.opened).toEqual(['claude://claude.ai/epitaxy/local_ab-7'])
  await row.unmount()
})

test("sessions' notes are asked for again only from where they left off", async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await clock.advance(10_000)
  expect(m.notes).toEqual(['s7:0', 's7:100'])
  await row.unmount()
})

test('/factory draws in the chat where it was typed, and stays live there', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const tile = async (key: string) => {
    const label = { build: /^Engineering:/, review: /^Review:/ }[key]
    return (await row.find({ type: 'Button', text: label }))?.props.label
  }
  expect(await tile('build')).toBe('Engineering: 1 ticket, 1 session')
  expect(await row.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined()

  m.status = 'waiting'
  await clock.advance(2_000)
  expect((await row.find({ type: 'Text', text: /^Needs you/ }))?.text).toBe('Needs you: Session 7 (permission prompt)')

  m.prs = JSON.stringify([{ number: 53, headRefName: '49-green', statusCheckRollup: [] }])
  await clock.advance(60_000)
  expect(await tile('review')).toBe('Review: 1 ticket, 1 session')
  // It is in the chat, so no pane was opened for it.
  expect(m.panes).toEqual([])
  await row.unmount()
})

test('the button puts it beside the chat, in front even when it was already open behind', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await row.press({ key: 'beside' })
  await row.press({ key: 'beside' })
  expect(m.panes).toEqual(['open studio-factory', 'close studio-factory', 'open studio-factory'])
  await row.unmount()
})

test('where the app draws nothing in the chat, the pane opens instead', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  await clock.advance(2_000)
  expect(m.panes).toEqual(['open studio-factory'])
})

const SHOW = 'mcp__studio__show_factory'
const START = { cwd: DIR, surface: 'desktop', isInteractive: true } as const

test('every project session opens its factory by itself, small, with nothing else over it', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.session.start(START)
  await clock.settle()
  expect(m.panes).toEqual(['open studio-factory'])
  expect(m.placements).toEqual(['widget'])

  const corner = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'widget' }, surface: 'desktop' })
  expect(await corner.find({ type: 'Svg' })).toBeDefined()
  await corner.unmount()
  // Enlarged, it also says where this session stands in the process.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ type: 'Text', text: /^Phase/ }))?.text).toBe(
    'Phase: Build. Next: Test first, build to the plan; then /code-review and open the PR',
  )
  await pane.unmount()
})

test('after a reload an open factory is left as it is', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  m.isOpen = true
  await $.session.start(START)
  await clock.settle()
  expect(m.panes).toEqual([])
})

// The kit can't close a pane as a person does, so this starts from what that leaves behind.
test('closed in this session it stays closed, until it is asked for again', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on, ['another', 'me'])
  await $.session.start(START)
  await clock.settle()
  expect(m.panes).toEqual([])

  await $.tool.call({ tool: SHOW })
  m.isOpen = false
  m.panes.length = 0
  await $.session.start(START)
  await clock.settle()
  expect(m.panes).toEqual(['open studio-factory'])
})

test('a session outside the studio flow opens nothing', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  m.root = '/w/projects/notes'
  await $.session.start({ ...START, cwd: m.root })
  await clock.settle()
  m.root = '/w'
  await $.session.start({ ...START, cwd: m.root })
  await clock.settle()
  expect(m.panes).toEqual([])
})

test('the small view looks a third as often as the full one', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.session.start(START)
  await clock.settle()
  const corner = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'widget' }, surface: 'desktop' })
  const before = m.reads
  await clock.advance(12_000)
  expect(m.reads - before).toBe(2)
  await corner.unmount()
  const full = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const then = m.reads
  await clock.advance(12_000)
  expect(m.reads - then).toBe(6)
  await full.unmount()
})

test('a project that is not on GitHub says how its tickets would get here', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.remote = ''
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect((await row.find({ type: 'Text', text: /^This project isn't on GitHub/ }))?.text).toBe(
    "This project isn't on GitHub yet, so there are no tickets. Each issue you file there becomes a crate here.",
  )
  await row.unmount()
})

test("another command's output is left alone", async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const row = await $.ui.mount({ ...ROW, props: { ...ROW.props, command: 'cost' }, surface: 'desktop' })
  expect((await row.find({ type: 'Text' }))?.text).toBe('engine')
  await row.unmount()
})

test('nothing is read while the factory is out of sight', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.command.run(FACTORY)
  const row = await $.ui.mount({ ...ROW, surface: 'desktop' })
  await clock.advance(4_000)
  await row.unmount()
  const away = await $.ui.mount({ ...ROW, props: { ...ROW.props, onScreen: null }, surface: 'desktop' })
  const reads = m.reads
  await clock.advance(20_000)
  expect(m.reads).toBe(reads)
  await away.unmount()
})

test('a session in a worktree is named after its project, not the worktree folder', async ($, on) => {
  mock.clock(on)
  const TREE = `${DIR}/.claude/worktrees/safer-rules-911d7f`
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.root', () => ({ value: TREE }))
  on('fs.exists', (_, e) => ({ value: e.path === `${TREE}/.claude/hooks/test_guard.py` }))
  on('fs.read', () => ({ value: '' }))
  on('process.run', (_, e) => {
    const cmd = e.argv.join(' ')
    const stdout = cmd.includes('--show-toplevel') ? `${TREE}\n` : cmd.includes('--git-common-dir') ? `${DIR}/.git\n` : cmd.startsWith('gh ') ? '[]' : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  const out = await $.command.run({ ...FACTORY, command: 'stage' })
  expect(out.text?.startsWith('prep-log · ')).toBe(true)
})

// ---- Asked for in words -------------------------------------------------------

test('Claude is given the tool, and calling it opens the factory in front and keeps it live', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  await $.session.start({ cwd: DIR, surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(m.tools).toEqual(['show_factory'])
  // It is up already, small in the corner: asked for, it comes to the front in full.
  m.panes.length = 0
  m.placements.length = 0

  const { result } = await $.tool.call({ tool: SHOW })
  expect(result).toBe('The factory is open beside the chat.\nprep-log: 0 shipped, 1 to go\nEngineering: #49\nSession 7: working on #49')
  expect(m.panes).toEqual(['close studio-factory', 'open studio-factory'])
  expect(m.placements).toEqual([undefined])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  m.status = 'waiting'
  await clock.advance(2_000)
  expect((await pane.find({ type: 'Text', text: /^Needs you/ }))?.text).toBe('Needs you: Session 7 (permission prompt)')
  await pane.unmount()
})

test('from the studio folder it takes the project by name, in words or typed', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.root = '/w'
  expect((await $.command.run(FACTORY)).text).toBe('Which project? Type /factory <project>. Projects here: prep-log.')
  expect((await $.tool.call({ tool: SHOW, project: 'preplog' })).result).toBe('There is no project called "preplog". Projects here: prep-log.')
  expect((await $.tool.call({ tool: SHOW, project: '../projects/prep-log' })).result).toMatch(/^There is no project called/)
  expect(m.panes).toEqual([])

  expect((await $.command.run({ ...FACTORY, args: ' prep-log ' })).text).toMatch(/^prep-log: 0 shipped/)
  // It is remembered, so the next time needs no name.
  expect((await $.tool.call({ tool: SHOW })).result).toMatch(/^The factory is open beside the chat\./)
})

test("a project's own session shows its own factory and says so when asked for another", async ($, on) => {
  mock.clock(on)
  machine(on)
  const { result } = await $.tool.call({ tool: SHOW, project: 'notes' })
  expect(result).toMatch(/^The factory is open beside the chat\. This session belongs to prep-log, so it shows that project, not notes\./)
})

test('Claude is told when the picture could not be shown', async ($, on) => {
  mock.clock(on)
  const m = machine(on)
  m.hasScreen = false
  expect((await $.tool.call({ tool: SHOW })).result).toMatch(/^The factory could not be shown here \(no-surface\)\. The person can type \/factory\.\nprep-log/)
})

test('/stage typed while the session is still starting waits for the answer', async ($, on) => {
  const clock = mock.clock(on)
  const m = machine(on)
  let answer = () => {}
  m.github = new Promise(resolve => {
    answer = resolve
  })
  await $.session.start(START)
  // The start's own first look is under way, held up by GitHub, when the command comes.
  await clock.settle()
  const typed = $.command.run({ ...FACTORY, command: 'stage' })
  await clock.settle()
  answer()
  expect((await typed).text).toMatch(/^prep-log · 5\. Build/)
  await clock.settle()
})
