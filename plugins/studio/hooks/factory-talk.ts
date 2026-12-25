// Where the manager walks and what is said in the office. Pure: rules over the floor, so
// every line is a fact the factory has already read, and no Claude is asked for one.
// The manager and the staff are not sessions. They ask; a session answers for its own
// ticket, and a box that has no session answers for itself.
import type { Crate, Doc, Floor, Place, Station, Worker } from '../types'

import { DOCS_SHOWN, STATIONS, badge, docsAt, stationOf, toGo } from './factory-logic'

/** Two or three short lines, taking turns: the first one's, the other's, the first one's. */
type Exchange = { lines: string[] }
/** `worker` or `ticket`: who answers. With neither it is a document. */
export type Stop = Exchange & { place: Place; ticket: number | null; worker: string | null }

/** The loop: along the back row, out at the left, and along the front row. */
const LOOP: Place[] = ['product', 'queue', 'plan', 'build', 'shipped', 'ci', 'review']

/** What a note on a ticket or a document comes to, in a few words; for one that isn't known here, just where it is. */
function inShort(note: string, place: Station): string {
  if (note.endsWith('checks failing')) return 'Checks are failing.'
  if (note.endsWith('checks running')) return 'Checks are running.'
  if (note.endsWith('checks not started')) return "Checks haven't started."
  if (note.endsWith('waits for your merge')) return 'Checks pass. The boss can merge.'
  if (note.endsWith('issue still open')) return 'Merged. My issue is still open.'
  if (note === 'not started') return 'Not started yet.'
  if (note === 'plan written, code changed') return 'Code written, no PR yet.'
  if (note === 'plan written, no code yet') return 'Plan written, no code yet.'
  if (note === 'branch made, no plan yet') return 'No plan yet.'
  if (note === 'spec written, no planning PR yet') return 'Spec written, no PR yet.'
  if (note === 'mockup made, waits for your OK') return 'Mockup made. The boss can look.'
  if (note === 'design written, no spec yet') return 'Design written, no spec yet.'
  if (note === 'intent written, no spec yet') return 'Intent written, no spec yet.'
  return `In ${STATIONS.find(s => s.id === place)?.label}.`
}

/** What a session at work on a ticket can truly say about it. */
function atWork(c: Crate): string {
  if (c.note === 'plan written, no code yet') return 'Reading the plan first.'
  if (c.note === 'plan written, code changed') return 'Plan done, code under way.'
  return inShort(c.note, c.station)
}

const waitsFor = (w: Worker) => (/permission/.test(w.waitingFor ?? '') ? 'Waiting for a yes from the boss.' : 'Waiting for the boss.')

function aboutTicket(c: Crate, floor: Floor): Stop {
  const people = floor.workers.filter(w => w.ticket === c.number && stationOf(w, floor) !== null)
  const w = people.find(x => x.state === 'waiting') ?? people[0]
  const stop = { place: c.station, ticket: c.number, worker: w?.id ?? null }
  const ask = `How's #${c.number}?`
  if (w) return { ...stop, lines: [ask, w.state === 'waiting' ? waitsFor(w) : atWork(c)] }
  const isLeft = floor.isSessionsRead && (c.station === 'plan' || c.station === 'build')
  return { ...stop, lines: [ask, inShort(c.note, c.station), ...(isLeft ? ['No session on it now.'] : [])] }
}

function aboutDocument(d: Doc): Stop {
  const ask = d.slug.length <= 14 ? `How's ${d.slug}?` : `How's this ${d.kind}?`
  return { place: 'product', ticket: null, worker: null, lines: [ask, inShort(d.note, 'product')] }
}

/** The stop at a department, or null when it holds no work. */
function stopAt(place: Place, floor: Floor): Stop | null {
  if (place === 'product') {
    const last = docsAt(floor).slice(0, DOCS_SHOWN).at(-1)
    return last ? aboutDocument(last) : null
  }
  const here = floor.crates.filter(c => c.station === place && (place !== 'shipped' || c.isMerged))
  const has = (state: Worker['state']) => here.find(c => floor.workers.some(w => w.ticket === c.number && w.state === state))
  const c = has('waiting') ?? has('busy') ?? here[0]
  if (place === 'shipped' && !c) {
    const today = floor.crates.find(x => x.isToday)
    return today ? { place, ticket: today.number, worker: null, lines: ["What's new here?", `#${today.number} shipped today!`] } : null
  }
  if (!c) return null
  if (place === 'queue' && here.length > 1) return { place, ticket: c.number, worker: null, lines: ["What's in today?", `${here.length} tickets, none started.`] }
  return aboutTicket(c, floor)
}

/** The manager's round: first each session that needs the owner, then every other department that holds work. */
export function stopsOf(floor: Floor): Stop[] {
  const needy = floor.workers.filter(w => w.state === 'waiting')
  const off = needy.find(w => stationOf(w, floor) === null)
  const lounge: Stop[] = off ? [{ place: 'rest', ticket: null, worker: off.id, lines: [`What do you need, ${badge(floor.workers.indexOf(off))}?`, waitsFor(off)] }] : []
  const all = LOOP.flatMap(place => stopAt(place, floor) ?? [])
  const isNeedy = (s: Stop) => needy.some(w => w.id === s.worker)
  return [...all.filter(isNeedy), ...lounge, ...all.filter(s => !isNeedy(s))]
}

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''))
const FACTS = 3

/** What two of the staff say when they meet: facts, and a word about coffee once there are three exchanges of those. */
export function chatOf(floor: Floor): Exchange[] {
  if (floor.github !== 'read') return []
  const today = floor.crates.find(c => c.isToday)
  const needy = floor.workers.flatMap((w, i) => (w.state === 'waiting' ? [badge(i)] : []))
  const red = floor.crates.filter(c => c.station === 'ci')
  const ready = floor.crates.find(c => c.note.endsWith('waits for your merge'))
  const left = toGo(floor)
  const facts = [
    ...(today ? [[`#${today.number} shipped today!`, `That makes ${floor.shipped}.`]] : []),
    ...(needy.length > 0 && needy.length < 4 ? [['Who needs the boss?', `${listed(needy)} ${needy.length > 1 ? 'do' : 'does'}.`]] : []),
    ...(left > 0 || floor.shipped > 0 ? [['How many to go?', left === 0 ? 'None. All shipped.' : left === 1 ? 'One ticket.' : `${left} tickets.`]] : []),
    ...(red.length > 0 ? [['Is QA happy?', red.length > 1 ? `No, ${red.length} tickets are red.` : `No, #${red[0]?.number} is red.`]] : []),
    ...(ready ? [['Anything to merge?', `Yes, #${ready.number}.`]] : []),
  ].slice(0, FACTS)
  const isEnough = facts.length + stopsOf(floor).length >= 3
  return [...facts, ...(isEnough ? [['Coffee?', 'Always.']] : [])].map(lines => ({ lines }))
}
