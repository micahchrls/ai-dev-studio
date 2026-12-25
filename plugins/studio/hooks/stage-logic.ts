// Which SDLC phase a studio project is in, from facts read off its repo and
// GitHub. Pure: no `$`, so the rules are tested on their own. Phase names are
// the rows of docs/sdlc-checklist.md.
import type { Stage } from '../types'

export type { Stage }

export const PHASES = [
  'Start',
  'Intent',
  'Spec + design',
  'Tickets',
  'Plan',
  'Build',
  'Review',
  'CI',
  'Security',
  'Release',
  'Monitor',
  'Retro',
] as const

export type Checks = 'pass' | 'fail' | 'pending' | 'none'
export type Pr = { number: number; branch: string; checks: Checks }
export type Issue = { number: number; isOpen: boolean; spec: string | null }

export type Signals = {
  isStudio: boolean
  branch: string
  base: string
  /** Paths under intent/ on the base branch (main). */
  baseIntent: string[]
  /** Paths under intent/ in the working tree, tracked or new. */
  workIntent: string[]
  /** Code (not intent/, not .md/.txt) differs from base, committed or not. */
  isCodeChanged: boolean
  isBaseTagged: boolean
  /** Open PRs; null when GitHub couldn't be read. */
  prs: Pr[] | null
  /** All issues; null when GitHub couldn't be read. */
  issues: Issue[] | null
}

const has = (files: string[], slug: string, name: string) =>
  files.includes(`intent/${slug}/${name}`)

const slugsOf = (files: string[]) => {
  const slugs = new Set<string>()
  for (const f of files) {
    const m = /^intent\/([^/]+)\//.exec(f)
    if (m?.[1]) slugs.add(m[1])
  }
  return [...slugs].sort()
}

/** Not every feature has screens; /studio:to-spec asks for the design when one does. */
const DESIGN = '/studio:design if screens change, else /studio:to-spec'
/** /studio:design writes design.md once the mockup is approved. */
const APPROVE = 'Click through the mockup and approve it, or say what to change'

const featureOf = (path: string) => /^intent\/([^/]+)\//.exec(path)?.[1] ?? null

/** The open PR of a ticket, by its branch's name: `<issue>-<slug>`. */
const pullOf = (ticket: number, prs: Pr[] | null) => prs?.find(p => p.branch.startsWith(`${ticket}-`)) ?? null

export function decide(s: Signals): Stage {
  const isGithubChecked = s.prs !== null && s.issues !== null
  const at = (phase: number, feature: string | null, evidence: string, next: string): Stage => ({
    phase,
    feature,
    evidence,
    next,
    isGithubChecked,
  })

  if (!s.isStudio) {
    return {
      phase: null,
      feature: null,
      evidence: 'No studio hooks or "Studio workflow" section in CLAUDE.md.',
      next: 'Not on the studio flow: nothing to track.',
      isGithubChecked,
    }
  }

  /** Every open ticket has its PR: what is left is yours. */
  const review = (tickets: number[], feature: string | null) => {
    const numbers = tickets.flatMap(n => pullOf(n, s.prs)?.number ?? []).map(n => `#${n}`)
    return at(6, feature, `every open ticket has a PR: ${numbers.join(', ')}`, `Merge PR ${numbers[0]} yourself once its checks pass`)
  }

  const work = s.workIntent
  const pr = s.prs?.find(p => p.branch === s.branch) ?? null

  // A planning branch: spec/<slug>.
  const spec = /^spec\/(.+)$/.exec(s.branch)
  if (spec?.[1]) {
    const slug = spec[1]
    if (has(work, slug, 'spec.md')) {
      return at(
        2,
        slug,
        `intent/${slug}/spec.md on ${s.branch}`,
        pr
          ? `Resolve flagged concerns, then merge planning PR #${pr.number} yourself`
          : '/studio:architecture if the architecture changes, then open the planning PR',
      )
    }
    if (has(work, slug, 'design.md')) {
      return at(2, slug, `intent/${slug}/design.md on ${s.branch}, no spec yet`, '/studio:to-spec')
    }
    if (has(work, slug, 'mockup.html')) return at(2, slug, `intent/${slug}/mockup.html on ${s.branch}, no design.md yet`, APPROVE)
    if (has(work, slug, 'intent.md')) {
      return at(1, slug, `intent/${slug}/intent.md on ${s.branch}, no design.md`, DESIGN)
    }
    return at(1, slug, `${s.branch}, no intent.md yet`, '/studio:to-intent')
  }

  // A ticket branch: <issue>-<slug>.
  const ticket = /^(\d+)-/.exec(s.branch)
  if (ticket?.[1]) {
    const n = ticket[1]
    if (pr?.checks === 'fail') {
      return at(7, null, `PR #${pr.number}: checks failing`, 'Fix the red build')
    }
    if (pr) {
      return at(
        6,
        null,
        `PR #${pr.number} open, checks ${pr.checks}`,
        pr.checks === 'pass'
          ? '/code-review and studio:spec-reviewer, then merge it yourself'
          : '/code-review and studio:spec-reviewer while CI runs',
      )
    }
    const small = new RegExp(`^intent/${n}-[^/]+/plan\\.md$`)
    const plan = work.find(f => f.endsWith(`/plan-${n}.md`) || small.test(f))
    if (plan && s.isCodeChanged) {
      return at(5, featureOf(plan), `${plan}; code changed`, 'Test first, build to the plan; then /code-review and open the PR')
    }
    if (plan) return at(4, featureOf(plan), plan, 'Approve the plan, then build in auto mode')
    return at(4, null, `branch for #${n}, no plan file yet`, `Plan mode: write intent/<slug>/plan-${n}.md`)
  }

  // On main (or another branch): the earliest unfinished feature.
  const specPr = s.prs?.find(p => p.branch.startsWith('spec/'))
  if (specPr) {
    return at(2, specPr.branch.slice(5), `planning PR #${specPr.number} open`, `Merge planning PR #${specPr.number} yourself`)
  }

  // Features have an intent.md or a merged spec.md; small changes (plan.md only) don't.
  const features = slugsOf([...s.baseIntent, ...work]).filter(
    sl => has(work, sl, 'intent.md') || has(s.baseIntent, sl, 'spec.md'),
  )
  const drafted = features.find(sl => !has(s.baseIntent, sl, 'spec.md') && !has(work, sl, 'spec.md'))
  if (drafted && has(work, drafted, 'design.md')) {
    return at(2, drafted, `intent/${drafted}/design.md, no spec yet`, '/studio:to-spec')
  }
  if (drafted && has(work, drafted, 'mockup.html')) return at(2, drafted, `intent/${drafted}/mockup.html, no design.md yet`, APPROVE)
  if (drafted) return at(1, drafted, `intent/${drafted}/intent.md (draft), no design.md`, DESIGN)

  const unmerged = features.find(sl => has(work, sl, 'spec.md') && !has(s.baseIntent, sl, 'spec.md'))
  if (unmerged) {
    return at(2, unmerged, `intent/${unmerged}/spec.md not merged`, `Commit it on spec/${unmerged} and open the planning PR`)
  }

  const specced = features.filter(sl => has(s.baseIntent, sl, 'spec.md'))
  for (const sl of specced) {
    if (s.issues === null) {
      return at(3, sl, `intent/${sl}/spec.md merged; GitHub not checked`, '/studio:to-tickets, unless its tickets exist')
    }
    const tickets = s.issues.filter(i => i.spec?.startsWith(`intent/${sl}/`))
    if (tickets.length === 0) return at(3, sl, `intent/${sl}/spec.md merged, no tickets yet`, '/studio:to-tickets')
    const open = tickets.filter(i => i.isOpen).sort((a, b) => a.number - b.number)
    const first = open.find(i => pullOf(i.number, s.prs) === null)
    if (!first && open.length > 0) return review(open.map(i => i.number), sl)
    if (first) {
      return at(
        4,
        sl,
        `${tickets.length - open.length} of ${tickets.length} tickets closed`,
        `Pick #${first.number}: branch ${first.number}-<slug>, plan it in plan mode`,
      )
    }
  }

  // Small changes have an issue but no spec.
  const loose = (s.issues ?? []).filter(i => i.isOpen && i.spec === null).map(i => i.number).sort((a, b) => a - b)
  const next = loose.find(n => pullOf(n, s.prs) === null)
  if (next !== undefined) {
    return at(4, null, `issue #${next} is open`, `Pick #${next}: branch ${next}-<slug>, plan it in plan mode`)
  }
  if (loose.length > 0) return review(loose, null)

  const last = specced[specced.length - 1]
  if (last) {
    return s.isBaseTagged
      ? at(10, last, `all tickets of ${last} closed; ${s.base} is tagged`, 'Watch alerts. Next feature: /studio:grill-with-docs')
      : at(9, last, `all tickets of ${last} closed`, 'Tag the release; /studio:architecture to refresh the artifact')
  }

  return at(1, null, 'Start done; no intent/ yet', '/studio:grill-with-docs, then /studio:to-intent')
}

// ---- Parsing command output ------------------------------------------------

type Rollup = { conclusion?: string | null; status?: string | null; state?: string | null }

export function checksOf(rollup: Rollup[] | null | undefined): Checks {
  if (!rollup || rollup.length === 0) return 'none'
  const bad = ['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ERROR', 'ACTION_REQUIRED', 'STARTUP_FAILURE']
  if (rollup.some(r => bad.includes(r.conclusion ?? '') || bad.includes(r.state ?? ''))) return 'fail'
  const done = (r: Rollup) =>
    r.status === 'COMPLETED' || r.state === 'SUCCESS' || (r.status == null && r.state == null && r.conclusion != null)
  return rollup.every(done) ? 'pass' : 'pending'
}

/** `gh pr list --json number,headRefName,statusCheckRollup` */
export function parsePrs(json: string): Pr[] {
  const rows = JSON.parse(json) as { number: number; headRefName: string; statusCheckRollup?: Rollup[] }[]
  return rows.map(r => ({ number: r.number, branch: r.headRefName, checks: checksOf(r.statusCheckRollup) }))
}

/** `gh issue list --state all --json number,state,body` */
export function parseIssues(json: string): Issue[] {
  const rows = JSON.parse(json) as { number: number; state: string; body?: string | null }[]
  return rows.map(r => ({
    number: r.number,
    isOpen: r.state === 'OPEN',
    spec: /intent\/[^\s`)\]'"]+\/spec\.md/.exec(r.body ?? '')?.[0] ?? null,
  }))
}

/** From `git diff --name-only base...HEAD` and `git status --porcelain` output. */
export function isCodeChanged(diffNames: string, porcelain: string): boolean {
  const paths = [
    ...diffNames.split('\n'),
    ...porcelain.split('\n').map(l => l.slice(3).split(' -> ').pop() ?? ''),
  ]
    .map(p => p.trim().replace(/^"|"$/g, ''))
    .filter(Boolean)
  return paths.some(p => !p.startsWith('intent/') && !/\.(md|txt)$/i.test(p))
}

/** The last `projects/<name>` a tool call's path or command mentions. */
export function projectIn(text: string): string | null {
  let name: string | null = null
  for (const m of text.matchAll(/(?:^|[\s'"=~/])projects\/([A-Za-z0-9._-]+)/g)) name = m[1] ?? name
  return name
}

export function statusLine(project: string, stage: Stage): string {
  if (stage.phase === null) return `${project} · not on the studio flow`
  return `${project} · ${stage.phase}. ${PHASES[stage.phase]} → ${stage.next}`
}
