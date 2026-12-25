import { describe, expect, test } from 'claude-code/testing'

import type { Crate, Floor, Worker } from '../types'
import { toGo } from './factory-logic'
import { chatOf, stopsOf } from './factory-talk'

const crate = (number: number, station: Crate['station'], note: string, over: Partial<Crate> = {}): Crate => ({ number, title: '', station, from: null, note, url: '', pr: null, ...over })
const worker = (id: string, state: Worker['state'], ticket: number | null, over: Partial<Worker> = {}): Worker => ({ id, name: id, state, waitingFor: null, hostId: null, notes: null, ticket, ...over })
const floor = (over: Partial<Floor> = {}): Floor => ({ project: 'p', crates: [], docs: [], shipped: 0, workers: [], github: 'read', isSessionsRead: true, ...over })

const PASS = 'PR #70: checks pass, waits for your merge'
/** One ticket in every department, and a document in Product. */
const full = (workers: Worker[] = []) =>
  floor({
    shipped: 9,
    docs: [{ slug: 'export', kind: 'intent', note: 'intent written, no spec yet', pr: null }],
    crates: [
      crate(1, 'queue', 'not started'),
      crate(2, 'plan', 'plan written, no code yet'),
      crate(3, 'build', 'plan written, code changed'),
      crate(4, 'review', PASS),
      crate(5, 'ci', 'PR #71: checks failing'),
      crate(6, 'shipped', 'PR #72 merged, issue still open', { isMerged: true }),
      crate(7, 'shipped', 'shipped'),
    ],
    workers,
  })

describe('where the manager goes', () => {
  test('to each department that holds work, in the order of the loop, and nowhere else', () => {
    expect(stopsOf(full()).map(s => s.place)).toEqual(['product', 'queue', 'plan', 'build', 'shipped', 'ci', 'review'])
    expect(stopsOf(floor({ shipped: 9, crates: [crate(3, 'build', 'x'), crate(7, 'shipped', 'shipped')] })).map(s => s.place)).toEqual(['build'])
    expect(stopsOf(floor({ shipped: 9 }))).toEqual([])
  })

  test('first to a session that needs the owner, the lounge included', () => {
    expect(stopsOf(full([worker('a', 'busy', 2), worker('b', 'waiting', 5)])).map(s => s.place)[0]).toBe('ci')
    const stops = stopsOf(full([worker('a', 'idle', null), worker('b', 'waiting', null, { waitingFor: 'permission prompt' })]))
    expect(stops.map(s => s.place).slice(0, 2)).toEqual(['rest', 'product'])
    expect(stops[0]).toEqual({ place: 'rest', ticket: null, worker: 'b', lines: ['What do you need, B?', 'Waiting for a yes from the boss.'] })
  })

  test('what a session does from minute to minute changes neither the way nor the words', () => {
    const notes = (step: string) => ({ size: 1, step, done: 1, steps: 3, doing: step, tickets: [], reports: [] })
    const seen = (step: string) => full([worker('a', 'busy', 2, { notes: notes(step) })])
    expect(stopsOf(seen('one'))).toEqual(stopsOf(seen('two')))
    expect(chatOf(seen('one'))).toEqual(chatOf(seen('two')))
  })
})

describe('what is said is true', () => {
  const at = (f: Floor, place: string) => stopsOf(f).find(s => s.place === place)?.lines
  const only = (c: Crate, workers: Worker[] = []) => stopsOf(floor({ crates: [c], workers }))[0]

  test('a session that works on the ticket answers for it', () => {
    const says = (c: Crate) => only(c, [worker('a', 'busy', c.number)])
    expect(says(crate(2, 'plan', 'plan written, no code yet'))).toEqual({ place: 'plan', ticket: 2, worker: 'a', lines: ["How's #2?", 'Reading the plan first.'] })
    expect(says(crate(2, 'plan', 'branch made, no plan yet'))?.lines[1]).toBe('No plan yet.')
    expect(says(crate(3, 'build', 'plan written, code changed'))?.lines[1]).toBe('Plan done, code under way.')
    expect(says(crate(4, 'review', PASS))?.lines[1]).toBe('Checks pass. The boss can merge.')
    expect(says(crate(4, 'review', 'PR #70: checks running'))?.lines[1]).toBe('Checks are running.')
    expect(says(crate(4, 'review', 'PR #70: checks not started'))?.lines[1]).toBe("Checks haven't started.")
    expect(says(crate(5, 'ci', 'PR #70: checks failing'))?.lines[1]).toBe('Checks are failing.')
  })

  test('one that waits says for what', () => {
    const says = (waitingFor: string | null) => only(crate(3, 'build', 'plan written, code changed'), [worker('a', 'waiting', 3, { waitingFor })])?.lines
    expect(says('permission prompt')).toEqual(["How's #3?", 'Waiting for a yes from the boss.'])
    expect(says('question')).toEqual(["How's #3?", 'Waiting for the boss.'])
  })

  test('with nobody on it the box answers, and no line claims that somebody works', () => {
    const asleep = full([worker('a', 'idle', 2), worker('b', 'idle', 3)])
    expect(stopsOf(asleep).map(s => s.worker)).toEqual([null, null, null, null, null, null, null])
    expect(at(asleep, 'plan')).toEqual(["How's #2?", 'Plan written, no code yet.', 'No session on it now.'])
    expect(at(asleep, 'build')).toEqual(["How's #3?", 'Code written, no PR yet.', 'No session on it now.'])
    expect(at(asleep, 'queue')).toEqual(["How's #1?", 'Not started yet.'])
    expect(at(asleep, 'review')).toEqual(["How's #4?", 'Checks pass. The boss can merge.'])
    const all = [...stopsOf(asleep), ...chatOf(asleep)].flatMap(s => s.lines).join(' ')
    expect(all).not.toMatch(/under way|reading|waiting for/i)
    // Nothing is known about sessions, so nothing is said about them.
    expect(at({ ...asleep, isSessionsRead: false }, 'plan')).toEqual(["How's #2?", 'Plan written, no code yet.'])
  })

  test('something finished says that it is', () => {
    expect(at(full(), 'shipped')).toEqual(["How's #6?", 'Merged. My issue is still open.'])
    const today = floor({ shipped: 28, crates: [crate(60, 'shipped', 'shipped', { isToday: true }), crate(52, 'shipped', 'shipped')] })
    expect(at(today, 'shipped')).toEqual(["What's new here?", '#60 shipped today!'])
    expect(chatOf(today)[0]?.lines).toEqual(['#60 shipped today!', 'That makes 28.'])
    expect(stopsOf(floor({ shipped: 28, crates: [crate(52, 'shipped', 'shipped')] }))).toEqual([])
  })

  test('Product and Intake', () => {
    const doc = (slug: string, note: string) => stopsOf(floor({ docs: [{ slug, kind: 'spec', note, pr: null }] }))[0]?.lines
    expect(doc('export', 'planning PR #80: checks pass, waits for your merge')).toEqual(["How's export?", 'Checks pass. The boss can merge.'])
    expect(doc('export', 'spec written, no planning PR yet')).toEqual(["How's export?", 'Spec written, no PR yet.'])
    expect(doc('a-very-long-name-for-one', 'intent written, no spec yet')).toEqual(["How's this spec?", 'Intent written, no spec yet.'])
    expect(at(floor({ crates: [crate(1, 'queue', 'not started'), crate(2, 'queue', 'not started')] }), 'queue')).toEqual(["What's in today?", '2 tickets, none started.'])
  })

  test('Product says when a design is waiting for its spec', () => {
    const lines = stopsOf(floor({ docs: [{ slug: 'export', kind: 'intent', note: 'design written, no spec yet', pr: null }] }))[0]?.lines
    expect(lines).toEqual(["How's export?", 'Design written, no spec yet.'])
    const mocked = stopsOf(floor({ docs: [{ slug: 'export', kind: 'design', note: 'mockup made, waits for your OK', pr: null }] }))[0]?.lines
    expect(mocked).toEqual(["How's export?", 'Mockup made. The boss can look.'])
  })

  test('a note the rules do not know is not guessed at: the box says where it is', () => {
    expect(only(crate(2, 'plan', 'something new'))?.lines.slice(0, 2)).toEqual(["How's #2?", 'In Planning.'])
    expect(only(crate(5, 'ci', 'something new'), [worker('a', 'busy', 5)])?.lines).toEqual(["How's #5?", 'In QA.'])
    expect(stopsOf(floor({ docs: [{ slug: 'export', kind: 'spec', note: 'something new', pr: null }] }))[0]?.lines[1]).toBe('In Product & Design.')
  })

  test('every line is short enough to read at a glance', () => {
    for (const x of [...stopsOf(full()), ...chatOf(full())]) for (const line of x.lines) expect([line, line.length > 1 && line.length <= 34]).toEqual([line, true])
  })
})

describe('what the staff talk about', () => {
  test('facts from the same floor, with the same numbers as the line above it', () => {
    const f = full([worker('a', 'waiting', 2), worker('b', 'busy', 3), worker('c', 'waiting', 5)])
    const lines = chatOf(f).map(x => x.lines)
    expect(lines).toContainEqual(['Who needs the boss?', 'A and C do.'])
    expect(lines).toContainEqual(['How many to go?', `${toGo(f)} tickets.`])
    expect(lines.length <= 4).toBe(true)
  })

  test('small talk is at most one exchange in four', () => {
    const share = (f: Floor) => {
      const all = [...stopsOf(f), ...chatOf(f)]
      return [all.length, all.filter(x => x.lines[0] === 'Coffee?').length] as const
    }
    for (const f of [full(), full([worker('a', 'waiting', 2)]), floor(), floor({ shipped: 3 }), floor({ crates: [crate(1, 'queue', 'not started')] }), floor({ github: 'none' })]) {
      const [all, small] = share(f)
      expect(small * 4 <= all).toBe(true)
    }
    expect(share(full())[1]).toBe(1)
    // Tickets unknown: nothing is said about them.
    expect(chatOf(floor({ github: 'failed' }))).toEqual([])
  })
})
