// Reads what the factory view draws: tickets and PRs (gh), ticket branches (git)
// Claude Code's own records of the sessions running on this machine, and what those
// sessions wrote about their work (session_notes.py).
import type { EngineInterface as Engine } from 'claude-code'

import type { Floor, Notes, Preview } from '../types'
import { buildFloor, mockupsIn, onProject, parseMerged, parseNotes, parseSession, parseTicketPrs, parseTickets, parseWorktrees, planPath, ticketBranch, ticketOf } from './factory-logic'
import type { Github, Intents, MergedPr, SessionRecord, TicketBranch, Worktree } from './factory-logic'
import { biggest, criteriaOf, cutDiff, isHidden, mask, parseChecks, parseCommits, parseNumstat, purposeOf, statusPaths } from './factory-preview'
import { baseBranch, gh, git, lines, mainCheckout } from './shell'

/** One look at the floor every 2 s; git and gh are asked less often than that. */
export const TICK_MS = 2_000
const GIT_EVERY = 5
const GITHUB_EVERY = 30

// What the last looks found. Starts over on a reload.
let dir = ''
let ticks = 0
let isOnGithub = true
let github: Github | null = null
let branches: TicketBranch[] = []
let worktrees: Worktree[] = []
let main = 'main'
let intents: Intents = { base: [], work: [] }
let alive: Set<number> | null = null
let notes = new Map<string, Notes>()

async function readGithub($: Engine, at: string): Promise<Github | null> {
  const [issues, prs, merged] = await Promise.all([
    gh($, at, ['issue', 'list', '--state', 'all', '--limit', '300', '--json', 'number,title,state,stateReason,closedAt,url']),
    gh($, at, ['pr', 'list', '--state', 'open', '--limit', '50', '--json', 'number,headRefName,baseRefName,statusCheckRollup,url']),
    gh($, at, ['pr', 'list', '--state', 'merged', '--limit', '100', '--json', 'number,headRefName,headRefOid,url']),
  ])
  if (issues === null || prs === null || merged === null) return null
  try {
    const rows = JSON.parse(prs) as { number: number; baseRefName?: string; statusCheckRollup?: Parameters<typeof parseChecks>[0] }[]
    const checks = new Map(rows.map(r => [r.number, parseChecks(r.statusCheckRollup)]))
    const bases = new Map(rows.map(r => [r.number, r.baseRefName ?? '']))
    return { tickets: parseTickets(issues), prs: parseTicketPrs(prs), merged: parseMerged(merged), checks, bases }
  } catch {
    return null
  }
}

/** Whether a branch has commits its merged PRs didn't. A squash or an unpulled main hides that from a diff. */
async function hasNewCommits($: Engine, at: string, name: string, base: string, merged: MergedPr[]): Promise<boolean> {
  const tip = (await git($, at, ['rev-parse', name]))?.trim()
  if (merged.some(p => p.head === tip)) return false
  const count = await git($, at, ['rev-list', '--count', name, '--not', base, ...merged.map(p => p.head)])
  return count?.trim() !== '0'
}

async function readBranches($: Engine, at: string, base: string, trees: Worktree[], open: Set<number>, done: MergedPr[]): Promise<TicketBranch[]> {
  const names = lines(await git($, at, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']))
  const wanted = names.flatMap(name => {
    const ticket = ticketOf(name)
    return ticket !== null && open.has(ticket) ? [{ name, ticket }] : []
  })
  return Promise.all(
    wanted.map(async ({ name, ticket }) => {
      const tree = trees.find(t => t.branch === name)
      const [diff, status] = await Promise.all([
        git($, at, ['diff', '--name-only', `${base}...${name}`]),
        tree ? git($, tree.path, ['status', '--porcelain', '--untracked-files=all']) : null,
      ])
      const merged = done.filter(p => ticketOf(p.branch) === ticket)
      if (merged.length === 0) return ticketBranch(ticket, diff ?? '', status ?? '')
      const isNew = Boolean(status) || (await hasNewCommits($, at, name, base, merged))
      return { ...ticketBranch(ticket, diff ?? '', status ?? ''), isNew }
    }),
  )
}

/** The files under intent/: on main, in every checkout, and on spec branches that are checked out nowhere. */
async function readIntents($: Engine, at: string, base: string, trees: Worktree[]): Promise<Intents> {
  const branches = lines(await git($, at, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/spec']))
  const loose = branches.filter(name => name.startsWith('spec/') && !trees.some(t => t.branch === name))
  const inTree = (ref: string) => git($, at, ['ls-tree', '-r', '--name-only', ref, '--', 'intent'])
  const [main, checkouts, elsewhere] = await Promise.all([
    inTree(base),
    Promise.all(trees.map(async t => ({ ...t, files: lines(await git($, t.path, ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'intent'])) }))),
    Promise.all(loose.map(inTree)),
  ])
  const work = [...checkouts.flatMap(c => c.files), ...elsewhere.flatMap(lines)]
  return { base: lines(main ?? ''), work: [...new Set(work)], mockups: mockupsIn(checkouts) }
}

async function configDir($: Engine): Promise<string> {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || `${await $.env.get('HOME')}/.claude`
}

async function readSessions($: Engine): Promise<SessionRecord[] | null> {
  try {
    const config = await configDir($)
    const files = (await $.fs.list(`${config}/sessions`)).filter(f => /^\d+\.json$/.test(f.name))
    const read = await Promise.all(files.map(f => $.fs.read(`${config}/sessions/${f.name}`).catch(() => '')))
    return read.flatMap(text => parseSession(text) ?? [])
  } catch {
    return null
  }
}

/** A session that crashed leaves its record behind: keep only the ones whose process is there. */
async function readAlive($: Engine, pids: number[]): Promise<Set<number> | null> {
  if (pids.length === 0) return new Set()
  try {
    const run = await $.process.run(['ps', '-o', 'pid=', '-p', pids.join(',')], { timeoutMs: 5_000 })
    const found = new Set(lines(run.stdout).map(l => Number(l.trim())))
    return found.size > 0 ? found : null
  } catch {
    return null
  }
}

/** Adds what the sessions wrote since the last look; a transcript that hasn't grown is not read again. */
async function readNotes($: Engine, ids: string[]): Promise<Map<string, Notes>> {
  if (ids.length === 0) return notes
  try {
    const wanted = ids.map(id => `${id}:${notes.get(id)?.size ?? 0}`)
    const script = `${$.plugin.root}/hooks/session_notes.py`
    const run = await $.process.run(['python3', '-I', script, await configDir($), ...wanted], { timeoutMs: 15_000 })
    return run.exitCode === 0 ? new Map([...notes, ...parseNotes(run.stdout)]) : notes
  } catch {
    return notes // The factory still shows; only the notes are missing or older.
  }
}

async function lookAtGithub($: Engine, at: string): Promise<void> {
  // Any remote will do: an SSH alias hides which host it is, and gh knows best.
  isOnGithub = lines(await git($, at, ['remote'])).length > 0
  github = isOnGithub ? await readGithub($, at) : null
}

/** The checkouts and main's name; the intents are on their way when it is done. */
async function lookAtGit($: Engine, at: string): Promise<{ intents: Promise<Intents> }> {
  const [trees, base] = await Promise.all([git($, at, ['worktree', 'list', '--porcelain']), baseBranch($, at)])
  worktrees = parseWorktrees(trees ?? '')
  main = base
  return { intents: readIntents($, at, base, worktrees) }
}

/** The sessions that run now; with `isFull`, also which of them are still there and what they wrote. */
async function lookAtSessions($: Engine, viewerId: string | null, isFull: boolean): Promise<SessionRecord[] | null> {
  const sessions = await readSessions($)
  if (isFull) alive = await readAlive($, (sessions ?? []).map(s => s.pid))
  const found = alive
  const running = sessions?.filter(s => found === null || found.has(s.pid)) ?? null
  if (isFull) notes = await readNotes($, onProject(running ?? [], worktrees, viewerId).map(s => s.id))
  return running
}

/** Looks at the project in `checkout`. `isFull` reads everything now, whatever is due. */
export async function readFloor($: Engine, checkout: string, isFull: boolean): Promise<Floor> {
  const at = await mainCheckout($, checkout)
  if (at !== dir) {
    dir = at
    isFull = true
  }
  ticks = isFull ? 0 : ticks + 1
  const isGitDue = ticks % GIT_EVERY === 0
  // Side by side, but for what needs the other's answer first; the sessions last, so they are the freshest.
  const [viewerId, local] = await Promise.all([$.session.id(), isGitDue ? lookAtGit($, at) : null, ticks % GITHUB_EVERY === 0 ? lookAtGithub($, at) : null])
  const open = new Set(github?.tickets.filter(t => t.isOpen).map(t => t.number))
  const [running] = await Promise.all([
    lookAtSessions($, viewerId, isGitDue),
    isGitDue && readBranches($, at, main, worktrees, open, github?.merged ?? []).then(found => (branches = found)),
    local?.intents.then(found => (intents = found)),
  ])
  return buildFloor({
    project: at.split('/').pop() ?? at,
    isOnGithub,
    github,
    branches,
    worktrees,
    sessions: running,
    viewerId,
    notes,
    intents,
  })
}

// ---- The work in one box, read only while its preview is open -------------------------

type Work = Pick<Preview, 'criteria' | 'against' | 'files' | 'more' | 'latest' | 'hidden' | 'commits'>
type About = { ticket: number; purpose: string | null; merged: (Work & Pick<Preview, 'checks'>) | null }

const COMMITS_SHOWN = 3
/** Uncommitted files looked at for the newest one, and new files whose lines are counted. */
const FILES_READ = 100
const FILE_CHARS = 200_000
/** The issue is asked for again at every eighth look, about once a minute. */
const ABOUT_EVERY = 8

let about: About | null = null
let looks = 0

/** What GitHub holds about a ticket: what it is for, and the work of a PR that is merged. */
async function readAbout($: Engine, at: string, ticket: number, merged: MergedPr | undefined): Promise<About> {
  const [issue, pr] = await Promise.all([
    gh($, at, ['issue', 'view', String(ticket), '--json', 'body']),
    merged ? gh($, at, ['pr', 'view', String(merged.number), '--json', 'commits,files,statusCheckRollup']) : null,
  ])
  // What can't be read is left out.
  const parse = (json: string | null) => {
    try {
      return JSON.parse(json ?? '{}') as Record<string, unknown>
    } catch {
      return {}
    }
  }
  const { body } = parse(issue)
  const purpose = typeof body === 'string' ? purposeOf(body) : null
  const { commits = [], files = [], statusCheckRollup } = parse(pr) as {
    commits?: { oid: string; committedDate: string; messageHeadline: string }[]
    files?: { path: string; additions: number; deletions: number }[]
    statusCheckRollup?: Parameters<typeof parseChecks>[0]
  }
  const work = {
    criteria: null,
    against: null,
    ...biggest(files.map(f => ({ path: f.path, added: f.additions, removed: f.deletions, isHidden: isHidden(f.path) }))),
    latest: null,
    hidden: [],
    commits: commits.slice(-COMMITS_SHOWN).reverse().map(c => ({ id: c.oid.slice(0, 7), at: c.committedDate, subject: mask(c.messageHeadline) })),
    checks: parseChecks(statusCheckRollup),
  }
  return { ticket, purpose, merged: pr === null ? null : work }
}

/** Which of these files git ignores, tracked or not; all of them where git can't say. */
async function readIgnored($: Engine, tree: string, paths: string[]): Promise<Set<string>> {
  if (paths.length === 0) return new Set()
  try {
    const argv = ['git', '-C', tree, '-c', 'core.quotePath=false', 'check-ignore', '--no-index', '--', ...paths]
    const run = await $.process.run(argv, { timeoutMs: 10_000 })
    if (run.exitCode === 0 || run.exitCode === 1) return new Set(lines(run.stdout))
  } catch {
    // Nothing is shown then.
  }
  return new Set(paths)
}

/** The text of a new file, null for one that is hidden, a link, or not text. */
async function readNew($: Engine, tree: string, path: string): Promise<string | null> {
  if (isHidden(path)) return null
  try {
    const { kind, isLink } = await $.fs.stat(`${tree}/${path}`)
    if (kind !== 'file' || isLink) return null
    const text = await $.fs.read(`${tree}/${path}`, { length: FILE_CHARS })
    return text.includes('\0') ? null : text
  } catch {
    return null
  }
}

const asDiff = (text: string) => {
  const rows = text.replace(/\n$/, '').split('\n')
  return `@@ -0,0 +1,${rows.length} @@\n${rows.map(row => `+${row}`).join('\n')}`
}

/** Where a branch left `base`, or null if git doesn't know that here. */
async function forkFrom($: Engine, at: string, name: string, base: string): Promise<string | null> {
  // As it is here and as last fetched: what was merged on GitHub may not have been pulled.
  const refs = lines(await git($, at, ['for-each-ref', '--format=%(refname)', `refs/heads/${base}`, `refs/remotes/*/${base}`]))
  return refs.length > 0 ? (await git($, at, ['merge-base', name, ...refs]))?.trim() || null : null
}

/**
 * What stands on the ticket's branch on this machine, uncommitted files included; null without a branch.
 * A PR stacked on another ticket's branch is compared with that one: `prBase`.
 */
async function readWork($: Engine, at: string, ticket: number, prBase: string): Promise<Work | null> {
  const main = await baseBranch($, at)
  const refs = await git($, at, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/heads'])
  const names = lines(refs).filter(name => ticketOf(name) === ticket)
  const tree = worktrees.find(t => t.branch !== null && names.includes(t.branch))?.path
  const name = worktrees.find(t => t.path === tree)?.branch ?? names[0]
  if (!name) return null
  const below = prBase === '' || prBase === main ? null : await forkFrom($, at, name, prBase)
  const fork = below ?? (await forkFrom($, at, name, main)) ?? main
  const where = tree ?? at
  const [changed, status, log, intents] = await Promise.all([
    git($, where, ['diff', '--numstat', '-z', '--no-renames', '--no-ext-diff', fork, ...(tree ? [] : [name])]),
    tree ? git($, tree, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all']) : null,
    git($, at, ['log', `-${COMMITS_SHOWN}`, '--no-merges', '--format=%h%x09%cI%x09%s', `${fork}..${name}`]),
    git($, where, tree ? ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'intent'] : ['ls-tree', '-r', '--name-only', name, '--', 'intent']),
  ])
  const commits = parseCommits(log ?? '')
  const open = statusPaths(status ?? '').slice(0, FILES_READ)
  const fresh = new Map(await Promise.all(open.filter(f => f.isNew).map(async f => [f.path, await readNew($, where, f.path)] as const)))
  const files = [
    ...parseNumstat(changed ?? ''),
    ...[...fresh].map(([path, text]) => ({ path, added: text === null ? 0 : lines(text).length, removed: 0, isHidden: text === null })),
  ]

  // The newest change: the uncommitted file written last, or else the largest one of the last commit.
  const touched = await Promise.all(open.map(async f => ({ ...f, at: await $.fs.stat(`${where}/${f.path}`).then(s => s.mtimeMs, () => 0) })))
  const tip = commits[0]?.id
  const last = tip ? parseNumstat((await git($, at, ['show', '--numstat', '-z', '--no-renames', '--no-ext-diff', '--format=', tip])) ?? '') : []
  const plain = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames']
  const candidates = [
    ...touched.sort((a, b) => b.at - a.at).map(({ path, isNew }) => ({
      path,
      isOpen: true,
      diff: async () => (isNew ? asDiff(fresh.get(path) ?? '') : await git($, where, ['diff', ...plain, 'HEAD', '--', path])),
    })),
    ...biggest(last).files.map(({ path }) => ({ path, isOpen: false, diff: () => git($, at, ['show', ...plain, '--format=', tip ?? '', '--', path]) })),
  ]
  const ignored = await readIgnored($, where, candidates.map(c => c.path))
  const hidden: string[] = []
  let latest: Preview['latest'] = null
  for (const { path, isOpen, diff } of candidates) {
    const isShown = !isHidden(path) && !ignored.has(path) && fresh.get(path) !== null
    const piece = isShown ? cutDiff((await diff()) ?? '') : null
    if (piece !== null) {
      latest = { path, diff: piece }
      break
    }
    if (isOpen) hidden.push(path)
  }

  const plan = planPath(ticket, intents ?? '')
  const text = plan === null ? null : tree ? await $.fs.read(`${tree}/${plan}`).catch(() => null) : await git($, at, ['show', `${name}:${plan}`])
  return { criteria: criteriaOf(text ?? ''), against: below === null ? main : prBase, ...biggest(files), latest, hidden: hidden.slice(0, 3), commits }
}

/** The work in a ticket's box, as it stands now. `isFirst`: it was just opened. */
export async function readPreview($: Engine, ticket: number, isFirst: boolean): Promise<Preview> {
  const at = dir
  looks = isFirst ? 0 : looks + 1
  const isMerged = !branches.some(b => b.ticket === ticket && (b.isNew ?? true))
  const merged = isMerged ? github?.merged?.find(p => ticketOf(p.branch) === ticket) : undefined
  const pr = github?.prs.find(p => ticketOf(p.branch) === ticket)
  const isDue = about?.ticket !== ticket || looks % ABOUT_EVERY === 0
  const [known, work] = await Promise.all([
    isDue ? readAbout($, at, ticket, merged) : about,
    merged ? null : readWork($, at, ticket, (pr && github?.bases?.get(pr.number)) || ''),
  ])
  about = known
  const none: Work = { criteria: null, against: null, files: [], more: 0, latest: null, hidden: [], commits: [] }
  return {
    ticket,
    purpose: known?.purpose ?? null,
    ...(known?.merged ?? work ?? none),
    checks: known?.merged?.checks ?? (pr ? github?.checks?.get(pr.number) : undefined) ?? [],
  }
}
