// The factory view's rules: which department each ticket and document is in and which
// running sessions work on it. Pure: no `$`. Departments follow the same signals as
// stage-logic.ts, read per ticket branch instead of for one checkout.
import type { Crate, Doc, Floor, Notes, Place, Preview, Station, Worker } from '../types'

import { checksOf, isCodeChanged } from './stage-logic'
import type { Checks } from './stage-logic'

export type { Crate, Doc, Floor, Notes, Place, Station, Worker }

export const STATIONS: { id: Station; label: string }[] = [
  { id: 'product', label: 'Product & Design' },
  { id: 'queue', label: 'Intake' },
  { id: 'plan', label: 'Planning' },
  { id: 'build', label: 'Engineering' },
  { id: 'review', label: 'Review' },
  { id: 'ci', label: 'QA' },
  { id: 'shipped', label: 'Release' },
]

/** Shipped tickets listed; the rest are only counted. */
const RECENT = 6

export type Ticket = { number: number; title: string; isOpen: boolean; isDone: boolean; closedAt: string; url: string }
export type TicketPr = { number: number; branch: string; checks: Checks; url: string }
/** `head` is the branch's last commit when the PR was merged. */
export type MergedPr = { number: number; branch: string; head: string; url: string }
/** By an open PR's number: `checks`, each check by name; `bases`, the branch it builds on. */
export type Github = { tickets: Ticket[]; prs: TicketPr[]; merged?: MergedPr[]; checks?: Map<number, Preview['checks']>; bases?: Map<number, string> }
/** `isNew`: it holds something its merged PR didn't. Read only for a ticket with a merged PR. */
export type TicketBranch = { ticket: number; hasPlan: boolean; isCodeChanged: boolean; isNew?: boolean }
export type Worktree = { path: string; branch: string | null }
export type SessionRecord = {
  pid: number
  id: string
  name: string
  hostId: string | null
  cwd: string
  state: Worker['state']
  waitingFor: string | null
}

/** `48-show-fast-loss` is ticket 48's branch. */
export function ticketOf(branch: string | null): number | null {
  const m = /^(\d+)-/.exec(branch ?? '')
  return m?.[1] ? Number(m[1]) : null
}

/** Paths under intent/ on main, and in every checkout and spec branch; and by feature, where its mockup.html is on this machine. */
export type Intents = { base: string[]; work: string[]; mockups?: Record<string, string> }

/** The mockups in the checkouts, by feature. The one on its own spec branch is the newest. */
export function mockupsIn(checkouts: { path: string; branch: string | null; files: string[] }[]): Record<string, string> {
  const found: Record<string, string> = {}
  for (const { path, branch, files } of checkouts) {
    for (const file of files) {
      const slug = /^intent\/([^/]+)\/mockup\.html$/.exec(file)?.[1]
      if (slug && (!found[slug] || branch === `spec/${slug}`)) found[slug] = `${path}/${file}`
    }
  }
  return found
}

/** A PR's number and how its checks stand, in words. */
function prNote(pr: TicketPr): string {
  const checks = { fail: 'failing', pass: 'pass, waits for your merge', pending: 'running', none: 'not started' }[pr.checks]
  return `PR #${pr.number}: checks ${checks}`
}

/** The features whose spec is merged: on main here, or already on GitHub. */
const mergedSpecs = (github: Github | null, intents: Intents) => [
  ...new Set([
    ...intents.base.flatMap(path => /^intent\/([^/]+)\/spec\.md$/.exec(path)?.[1] ?? []),
    ...(github?.merged ?? []).flatMap(p => /^spec\/(.+)$/.exec(p.branch)?.[1] ?? []),
  ]),
]

/** What is being written: an intent without a merged spec, or an open planning PR. */
function documents(github: Github | null, intents: Intents, merged: string[]): Doc[] {
  const prs = new Map((github?.prs ?? []).flatMap(p => (p.branch.startsWith('spec/') ? [[p.branch.slice(5), p] as const] : [])))
  const written = intents.work.flatMap(path => /^intent\/([^/]+)\/intent\.md$/.exec(path)?.[1] ?? [])
  const slugs = [...new Set([...prs.keys(), ...written.filter(slug => !merged.includes(slug))])].sort()
  return slugs.map((slug): Doc => {
    const pr = prs.get(slug)
    const has = (file: string) => intents.work.includes(`intent/${slug}/${file}`)
    const mockup = intents.mockups?.[slug]
    const doc = { slug, pr: null, ...(mockup ? { mockup } : {}) }
    if (pr) return { ...doc, kind: 'spec', note: `planning ${prNote(pr)}`, pr: { number: pr.number, url: pr.url } }
    if (has('spec.md')) return { ...doc, kind: 'spec', note: 'spec written, no planning PR yet' }
    if (has('design.md')) return { ...doc, kind: 'design', note: 'design written, no spec yet' }
    if (has('mockup.html')) return { ...doc, kind: 'design', note: 'mockup made, waits for your OK' }
    return { ...doc, kind: 'intent', note: 'intent written, no spec yet' }
  })
}

type Spot = Pick<Crate, 'station' | 'note' | 'isMerged'>

function place(ticket: Ticket, pr: TicketPr | undefined, merged: MergedPr | undefined, branches: TicketBranch[]): Spot {
  if (pr) return { station: pr.checks === 'fail' ? 'ci' : 'review', note: prNote(pr) }

  const own = branches.filter(b => b.ticket === ticket.number)
  const branch = own.find(b => b.isNew) ?? own[0]
  if (merged && !branch?.isNew) return { station: 'shipped', note: `PR #${merged.number} merged, issue still open`, isMerged: true }
  if (!branch) return { station: 'queue', note: 'not started' }
  if (branch.hasPlan && branch.isCodeChanged) return { station: 'build', note: 'plan written, code changed' }
  return { station: 'plan', note: branch.hasPlan ? 'plan written, no code yet' : 'branch made, no plan yet' }
}

/** The checkout a session works in. Worktrees sit inside the main one, so the longest match is its own. */
const homeOf = (s: SessionRecord, worktrees: Worktree[]): Worktree | undefined =>
  worktrees
    .filter(w => s.cwd === w.path || s.cwd.startsWith(`${w.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]

/** The sessions on this project, and the one showing the view even when it runs at the studio root. */
export const onProject = (sessions: SessionRecord[], worktrees: Worktree[], viewerId: string | null) =>
  sessions.filter(s => s.id === viewerId || homeOf(s, worktrees) !== undefined)

export function buildFloor(input: {
  project: string
  isOnGithub: boolean
  github: Github | null
  branches: TicketBranch[]
  worktrees: Worktree[]
  /** null when Claude Code's session records couldn't be read. */
  sessions: SessionRecord[] | null
  viewerId: string | null
  notes: Map<string, Notes>
  intents?: Intents
  /** To know what shipped today. */
  now?: Date
}): Floor {
  const { github, worktrees } = input
  const open = (github?.tickets ?? []).filter(t => t.isOpen).sort((a, b) => a.number - b.number)
  const mergedOf = (n: number) => github?.merged?.find(p => ticketOf(p.branch) === n)
  const crates = open.map((t): Crate => {
    const pr = github?.prs.find(p => ticketOf(p.branch) === t.number)
    const merged = mergedOf(t.number)
    const spot = place(t, pr, merged, input.branches)
    const shown = pr ?? (spot.isMerged ? merged : undefined)
    return {
      number: t.number,
      title: t.title,
      from: null,
      url: t.url,
      pr: shown ? { number: shown.number, url: shown.url } : null,
      ...spot,
    }
  })
  const done = (github?.tickets ?? []).filter(t => t.isDone).sort((a, b) => b.closedAt.localeCompare(a.closedAt))
  const today = (input.now ?? new Date()).toDateString()
  for (const t of done.slice(0, RECENT)) {
    const pr = mergedOf(t.number)
    crates.push({
      number: t.number,
      title: t.title,
      station: 'shipped',
      from: null,
      note: 'shipped',
      url: t.url,
      pr: pr ? { number: pr.number, url: pr.url } : null,
      ...(new Date(t.closedAt).toDateString() === today ? { isToday: true } : {}),
    })
  }

  const workers = onProject(input.sessions ?? [], worktrees, input.viewerId).map((s): Worker => {
    const ticket = ticketOf(homeOf(s, worktrees)?.branch ?? null)
    return {
      id: s.id,
      name: s.name,
      hostId: s.hostId,
      state: s.state,
      waitingFor: s.waitingFor,
      ticket: open.some(t => t.number === ticket) ? ticket : null,
      notes: input.notes.get(s.id) ?? null,
    }
  })
  const rank = { waiting: 0, busy: 1, unknown: 2, idle: 3 }
  workers.sort((a, b) => rank[a.state] - rank[b.state] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

  const intents = input.intents ?? { base: [], work: [] }
  const specs = mergedSpecs(github, intents)
  return {
    project: input.project,
    crates,
    docs: documents(github, intents, specs),
    specs,
    shipped: done.length,
    workers,
    github: github !== null ? 'read' : input.isOnGithub ? 'failed' : 'none',
    isSessionsRead: input.sessions !== null,
  }
}

/**
 * The floor to draw next: `prev` itself when nothing changed, so the drawing (and its
 * running animation) is left alone; else `next`, with where each crate came from and the
 * documents whose planning PR was merged since.
 */
export function advance(prev: Floor | null, next: Floor): Floor {
  if (prev === null || prev.project !== next.project) return next
  const here = (f: Floor) => (f.docs ?? []).filter(d => !d.isLeaving)
  const still = (f: Floor) => JSON.stringify({ ...f, docs: here(f), crates: f.crates.map(c => ({ ...c, from: null })) })
  if (still(prev) === still(next)) return prev
  const left = here(prev).filter(d => d.pr && next.specs?.includes(d.slug) && !here(next).some(n => n.slug === d.slug))
  return {
    ...next,
    docs: [...here(next), ...left.map(d => ({ ...d, isLeaving: true }))],
    crates: next.crates.map(c => {
      const before = prev.crates.find(p => p.number === c.number)
      return { ...c, from: before && before.station !== c.station ? before.station : null }
    }),
  }
}

/** A worker stands at its ticket's station while it is working or waiting; otherwise it is off the belt. */
export function stationOf(worker: Worker, floor: Floor): Station | null {
  if (worker.state !== 'busy' && worker.state !== 'waiting') return null
  return floor.crates.find(c => c.number === worker.ticket)?.station ?? null
}

/** The sessions that worked on a ticket, with when; the latest last. */
export function workedOn(ticket: number, floor: Floor): { worker: Worker; from: string; to: string }[] {
  return floor.workers
    .flatMap(worker => {
      const spell = worker.notes?.tickets.find(t => t.number === ticket)
      return spell ? [{ worker, from: spell.from, to: spell.to }] : []
    })
    .sort((a, b) => a.to.localeCompare(b.to))
}

/** Whether a report is about a ticket: it names it (`#51`, or `#48 to #52`), or was written on its branch. */
export function isAbout(report: Notes['reports'][number], ticket: number): boolean {
  if (report.ticket === ticket) return true
  for (const m of report.text.matchAll(/#(\d+)(?:\s*(?:to|through|-|–)\s*#?(\d+))?/g)) {
    const from = Number(m[1])
    if (ticket >= from && ticket <= Number(m[2] ?? m[1])) return true
  }
  return false
}

/** The latest report each session wrote about any of these tickets, newest first. */
export function reportsOn(tickets: number[], floor: Floor): { worker: Worker; at: string; text: string }[] {
  return floor.workers
    .flatMap(worker => {
      const about = worker.notes?.reports.filter(r => tickets.some(t => isAbout(r, t))) ?? []
      const last = about[about.length - 1]
      return last ? [{ worker, at: last.at, text: last.text }] : []
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** `12:38`, or `22 Dec, 20:53` for another day; local time. */
export function clockTime(iso: string, now: Date): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  if (at.toDateString() === now.toDateString()) return time
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][at.getMonth()]
  return `${at.getDate()} ${month}, ${time}`
}

/** A, B, C… ties a drawn worker to its row in the list. */
export const badge = (i: number) => String.fromCharCode(65 + (i % 26))

export function workerLine(w: Worker): string {
  const on = w.ticket === null ? '' : ` on #${w.ticket}`
  if (w.state === 'waiting') return `${w.name}: needs you${on} (${w.waitingFor ?? 'waiting'})`
  if (w.state === 'busy') return `${w.name}: working${on}`
  return `${w.name}: ${w.state === 'idle' ? 'resting' : 'status unknown'}`
}

/** So many documents fit on the belt in Product. */
export const DOCS_SHOWN = 3
/** The documents in Product, without one on its way out. */
export const docsAt = (floor: Floor) => (floor.docs ?? []).filter(d => !d.isLeaving)

/** Every open issue, one whose PR is already merged included. */
export const toGo = (floor: Floor) => floor.crates.filter(c => c.station !== 'shipped' || c.isMerged).length

export function floorText(floor: Floor): string {
  const out = [
    {
      read: `${floor.project}: ${floor.shipped} shipped, ${toGo(floor)} to go`,
      failed: `${floor.project}: GitHub couldn't be read, so no tickets`,
      none: `${floor.project}: not on GitHub yet, so it has no tickets`,
    }[floor.github],
  ]
  for (const { id, label } of STATIONS) {
    const docs = id === 'product' ? docsAt(floor) : []
    if (docs.length > 0) out.push(`${label}: ${docs.map(d => `${d.slug} (${d.note})`).join(', ')}`)
    const here = floor.crates.filter(c => c.station === id && (id !== 'shipped' || c.isMerged))
    if (here.length > 0) out.push(`${label}: ${here.map(c => (c.isMerged ? `#${c.number} (merged, issue still open)` : `#${c.number}`)).join(' ')}`)
  }
  if (!floor.isSessionsRead) out.push("Claude Code's session records couldn't be read, so no workers.")
  else if (floor.workers.length === 0) out.push('No sessions are open on this project.')
  for (const w of floor.workers) out.push(workerLine(w))
  return out.join('\n')
}

// ---- Parsing ----------------------------------------------------------------

/** `gh issue list --state all --json number,title,state,stateReason,closedAt,url` */
export function parseTickets(json: string): Ticket[] {
  const rows = JSON.parse(json) as { number: number; title: string; state: string; stateReason?: string | null; closedAt?: string | null; url?: string }[]
  return rows.map(r => ({
    number: r.number,
    title: r.title,
    isOpen: r.state === 'OPEN',
    isDone: r.state === 'CLOSED' && r.stateReason !== 'NOT_PLANNED' && r.stateReason !== 'DUPLICATE',
    closedAt: r.closedAt ?? '',
    url: r.url ?? '',
  }))
}

/** `gh pr list --json number,headRefName,statusCheckRollup,url` */
export function parseTicketPrs(json: string): TicketPr[] {
  const rows = JSON.parse(json) as {
    number: number
    headRefName: string
    statusCheckRollup?: Parameters<typeof checksOf>[0]
    url?: string
  }[]
  return rows.map(r => ({ number: r.number, branch: r.headRefName, checks: checksOf(r.statusCheckRollup), url: r.url ?? '' }))
}

/** `gh pr list --state merged --json number,headRefName,headRefOid,url` */
export function parseMerged(json: string): MergedPr[] {
  const rows = JSON.parse(json) as { number: number; headRefName: string; headRefOid?: string; url?: string }[]
  return rows.map(r => ({ number: r.number, branch: r.headRefName, head: r.headRefOid ?? '', url: r.url ?? '' }))
}

/** `git worktree list --porcelain` */
export function parseWorktrees(out: string): Worktree[] {
  return out.split('\n\n').flatMap(block => {
    const path = /^worktree (.+)$/m.exec(block)?.[1]
    if (!path) return []
    return [{ path, branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null }]
  })
}

/** Finds a ticket's own plan in a list of files, one to a line. */
const planIn = (ticket: number) => new RegExp(`(?:^|[\\s"])(intent/(?:[^/\\s]+/plan-${ticket}|${ticket}-[^/\\s]+/plan)\\.md)"?$`, 'm')
export const planPath = (ticket: number, names: string) => planIn(ticket).exec(names)?.[1] ?? null

/** What a ticket branch holds, from its diff against main and its checkout's uncommitted files. */
export function ticketBranch(ticket: number, diffNames: string, porcelain: string): TicketBranch {
  const plan = planIn(ticket)
  return {
    ticket,
    hasPlan: plan.test(diffNames) || plan.test(porcelain),
    isCodeChanged: isCodeChanged(diffNames, porcelain),
  }
}

/**
 * One of Claude Code's own records of a running session (~/.claude/sessions/<pid>.json).
 * Not a documented format, so each field is checked and a record that lacks one is dropped
 * or shown as unknown.
 */
export function parseSession(json: string): SessionRecord | null {
  let r: Record<string, unknown>
  try {
    r = JSON.parse(json) as Record<string, unknown>
  } catch {
    return null // Read while it was being written: the next look gets it.
  }
  if (r === null || typeof r !== 'object') return null
  if (typeof r.pid !== 'number' || typeof r.sessionId !== 'string' || typeof r.cwd !== 'string') return null
  const isKnown = r.status === 'busy' || r.status === 'waiting' || r.status === 'idle'
  return {
    pid: r.pid,
    id: r.sessionId,
    name: typeof r.name === 'string' && r.name !== '' ? r.name : `Session ${r.sessionId.slice(0, 8)}`,
    hostId: typeof r.hostSessionId === 'string' && /^local_[\w-]+$/.test(r.hostSessionId) ? r.hostSessionId : null,
    cwd: r.cwd,
    state: isKnown ? (r.status as Worker['state']) : 'unknown',
    waitingFor: typeof r.waitingFor === 'string' ? r.waitingFor : null,
  }
}

/** What session_notes.py printed, checked field by field: a session's own words, or nothing. */
export function parseNotes(json: string): Map<string, Notes> {
  const out = new Map<string, Notes>()
  const all = JSON.parse(json) as Record<string, Partial<Notes>>
  for (const [id, n] of Object.entries(all)) {
    if (typeof n?.size !== 'number' || !Array.isArray(n.tickets) || !Array.isArray(n.reports)) continue
    out.set(id, {
      size: n.size,
      step: n.step ?? null,
      done: n.done ?? 0,
      steps: n.steps ?? 0,
      doing: n.doing ?? null,
      tickets: n.tickets,
      reports: n.reports,
    })
  }
  return out
}
