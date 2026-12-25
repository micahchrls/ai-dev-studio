// Studio stage pane: which SDLC phase (docs/sdlc-checklist.md) the session's
// project is in, and the next command. Read from the repo and GitHub, never
// guessed; the rules live in stage-logic.ts. Also hooks up the factory view
// (/factory): one hooks module per plugin, so its events are answered here.
import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register } from 'claude-code'

import type { Floor, StageView } from '../types'
import { TICK_MS, readFloor } from './factory'
import { advance, floorText } from './factory-logic'
import { factoryTree, lookInside, shutBox } from './factory-view'
import { baseBranch, gh, git, lines, mainCheckout } from './shell'
import { PHASES, decide, isCodeChanged, parseIssues, parsePrs, projectIn, statusLine } from './stage-logic'
import type { Issue, Pr } from './stage-logic'

const PANE = 'studio-stage'
const TITLE = 'Studio stage'
const FACTORY = 'studio-factory'
const FACTORY_TITLE = 'Factory'
/** Stored: the sessions whose factory the person closed. */
const SHUT = 'factory-shut'
const EMPTY = 'No studio project in this session. Open sessions in projects/<app>/.'
// Change a tag when its value's fields change: it declines what an earlier version stored.
const view = atom({ plugin: 'studio', key: 'stage' } as const, null as StageView | null, { shape: 'stage-1' })
const picked = atom({ plugin: 'studio', key: 'project' } as const, null as string | null, { shape: 'project-1' })
const floor = atom({ plugin: 'studio', key: 'floor' } as const, null as Floor | null, { shape: 'floor-6' })

type Where = { kind: 'project'; dir: string; name: string } | { kind: 'studio-root' } | { kind: 'none' }

async function readText($: Engine, path: string): Promise<string> {
  try {
    return (await $.fs.exists(path)) ? await $.fs.read(path) : ''
  } catch {
    return ''
  }
}

async function locate($: Engine): Promise<Where> {
  const root = await $.session.root()
  const dir = (await git($, root, ['rev-parse', '--show-toplevel']))?.trim() || root
  const isStudioRoot = (await $.fs.exists(`${dir}/projects`)) && (await $.fs.exists(`${dir}/plugins/studio`))
  if (isStudioRoot) {
    const name = await read($, picked)
    if (name && (await $.fs.exists(`${dir}/projects/${name}/.git`))) {
      return { kind: 'project', dir: `${dir}/projects/${name}`, name }
    }
    return { kind: 'studio-root' }
  }
  // A worktree's folder is named after its branch, so take the name from the main checkout.
  const name = (await mainCheckout($, dir)).split('/').pop() ?? dir
  const isUnderProjects = /\/projects\/[^/]+$/.test(dir)
  if (isUnderProjects || (await $.fs.exists(`${dir}/.claude/hooks/test_guard.py`))) {
    return { kind: 'project', dir, name }
  }
  return { kind: 'none' }
}

// Module variables start over on a reload; session.start runs again then.
let github: { dir: string; prs: Pr[] | null; issues: Issue[] | null } | null = null
/** The refresh under way, for a caller that comes in the middle of it to wait for. */
let running: Promise<Where['kind']> | null = null
let isAgain = false
let pending: { cancel: () => void } | null = null
let wantsGithub = false
let lastKind: Where['kind'] = 'none'

async function readGithub($: Engine, dir: string) {
  const prsJson = await gh($, dir, ['pr', 'list', '--state', 'open', '--limit', '50', '--json', 'number,headRefName,statusCheckRollup'])
  const issuesJson = await gh($, dir, ['issue', 'list', '--state', 'all', '--limit', '300', '--json', 'number,state,body'])
  let prs: Pr[] | null = null
  let issues: Issue[] | null = null
  try {
    prs = prsJson === null ? null : parsePrs(prsJson)
    issues = issuesJson === null ? null : parseIssues(issuesJson)
  } catch {
    prs = null
    issues = null
  }
  github = { dir, prs, issues }
}

async function refresh($: Engine, withGithub: boolean): Promise<Where['kind']> {
  if (running !== null) {
    isAgain = true
    return running
  }
  running = readStage($, withGithub)
  try {
    return await running
  } finally {
    running = null
    if (isAgain) {
      isAgain = false
      void refresh($, false)
    }
  }
}

async function readStage($: Engine, withGithub: boolean): Promise<Where['kind']> {
  const where = await locate($)
  lastKind = where.kind
  if (where.kind !== 'project') {
    await update($, view, () => null)
    $.ui.status(where.kind === 'studio-root' ? `studio · ${EMPTY}` : undefined)
    return where.kind
  }
  const { dir, name } = where
  const isStudio =
    (await $.fs.exists(`${dir}/.claude/hooks/test_guard.py`)) ||
    (await readText($, `${dir}/CLAUDE.md`)).includes('## Studio workflow')
  const branch = (await git($, dir, ['branch', '--show-current']))?.trim() ?? ''
  const base = await baseBranch($, dir)
  if (withGithub || github === null || github.dir !== dir) await readGithub($, dir)
  const stage = decide({
    isStudio,
    branch,
    base,
    baseIntent: lines(await git($, dir, ['ls-tree', '-r', '--name-only', base, '--', 'intent'])),
    workIntent: lines(await git($, dir, ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'intent'])),
    isCodeChanged: isCodeChanged(
      (await git($, dir, ['diff', '--name-only', `${base}...HEAD`])) ?? '',
      (await git($, dir, ['status', '--porcelain'])) ?? '',
    ),
    isBaseTagged: lines(await git($, dir, ['tag', '--points-at', base])).length > 0,
    prs: github?.prs ?? null,
    issues: github?.issues ?? null,
  })
  const updatedAt = new Date().toTimeString().slice(0, 5)
  await update($, view, () => ({ project: name, stage, updatedAt }))
  $.ui.status(statusLine(name, stage))
  return 'project'
}

function schedule($: Engine, withGithub: boolean) {
  wantsGithub = wantsGithub || withGithub
  pending?.cancel()
  pending = $.clock.after(1500, () => {
    const isGithub = wantsGithub
    wantsGithub = false
    void refresh($, isGithub)
  })
}

// The factory shows in two places: in the chat where /factory was typed, and in a pane, which
// opens by itself in a project's sessions. It is read again only while one of them can be seen.
let factoryTimer: { cancel: () => void } | null = null
let isLooking = false
/** The chat rows drawing the factory: on screen or not, undefined where the app doesn't say. */
const rows = new Map<string, boolean | undefined>()
let ticksSinceRun = 0
/** Whether the pane was drawn in this load, and whether as the small corner view. */
let isPaneDrawn = false
let isGlance = false
/** The corner view shows little, so it looks a third as often: every 6 s. */
const GLANCE_TICKS = 3
/** An open box is looked into every 8 s, so that what changed shows within ten. */
const PREVIEW_TICKS = 4
/** Half an hour of ticks: how long to follow a row whose place on screen is unknown. */
const UNKNOWN_ROW_TICKS = (30 * 60_000) / TICK_MS

/** Looks at the factory once; answers the floor now on show, null outside a project. */
async function look($: Engine, isFull: boolean): Promise<Floor | null> {
  const where = await locate($)
  if (where.kind !== 'project') {
    if ((await read($, floor)) !== null) await update($, floor, () => null)
    return null
  }
  const before = await read($, floor)
  const now = advance(before, await readFloor($, where.dir, isFull))
  // The same floor is not written again: a write redraws, and restarts the animation.
  if (now !== before) await update($, floor, () => now)
  if (before !== null && before.project !== now.project) await shutBox($)
  return now
}

async function isFactoryOpen($: Engine): Promise<boolean> {
  try {
    return (await $.ui.panes()).some(p => p.id === FACTORY)
  } catch {
    return false // Nothing here places panes.
  }
}

const isRowSeen = () =>
  [...rows.values()].some(seen => seen === true || (seen === undefined && ticksSinceRun < UNKNOWN_ROW_TICKS))

function watchFactory($: Engine) {
  factoryTimer?.cancel()
  ticksSinceRun = 0
  factoryTimer = $.clock.every(TICK_MS, () => void tick($))
}

/** Whether the pane can be seen: one opened before the app shows the session waits undrawn. */
async function isPaneSeen($: Engine): Promise<boolean> {
  try {
    return (await $.ui.panes()).some(p => p.id === FACTORY && (p.isPlaced || isPaneDrawn))
  } catch {
    return false
  }
}

async function tick($: Engine) {
  ticksSinceRun += 1
  if (isLooking) return
  isLooking = true
  try {
    const isInChat = isRowSeen()
    if (!isInChat && isGlance && ticksSinceRun % GLANCE_TICKS !== 0) return
    if (!isInChat && !(await isPaneSeen($))) return
    await look($, false)
    // The corner view has no room for it.
    if ((isInChat || !isGlance) && ticksSinceRun % PREVIEW_TICKS === 0) await lookInside($, false)
  } finally {
    isLooking = false
  }
}

/** Remembers across reloads and restarts that the person closed the factory in this session. */
async function keepShut($: Engine, isShut: boolean) {
  try {
    const id = await $.session.id()
    const shut = ((await $.store.get(SHUT)) as string[] | undefined) ?? []
    if (shut.includes(id) === isShut) return
    await $.store.set(SHUT, isShut ? [...shut, id].slice(-200) : shut.filter(s => s !== id))
  } catch {
    // Not remembered: at worst it opens once more.
  }
}

async function wasShut($: Engine): Promise<boolean> {
  try {
    const shut = (await $.store.get(SHUT)) as string[] | undefined
    return shut?.includes(await $.session.id()) ?? false
  } catch {
    return false
  }
}

/** `Phase: Build. Next: ...`, for the factory; null when it's about another project or none. */
async function phaseLine($: Engine, f: Floor): Promise<string | null> {
  const v = await read($, view)
  if (v === null || v.project !== f.project || v.stage.phase === null) return null
  return `Phase: ${PHASES[v.stage.phase]}. Next: ${v.stage.next}`
}

/** Opens the pane in front: opening one that is already open leaves it behind the others. */
async function showFactoryPane($: Engine) {
  await keepShut($, false)
  if (await isFactoryOpen($)) await $.ui.close({ id: FACTORY })
  return $.ui.open({ id: FACTORY, title: FACTORY_TITLE })
}

/**
 * Points a session at the studio root to one of its projects, by folder name. In a project's own
 * session there is nothing to choose. Answers what to tell the person when that can't be done.
 */
async function choose($: Engine, name: string): Promise<string | null> {
  const root = await $.session.root()
  const dir = (await git($, root, ['rev-parse', '--show-toplevel']))?.trim() || root
  if (!(await $.fs.exists(`${dir}/plugins/studio`)) || !(await $.fs.exists(`${dir}/projects`))) return null
  const isThere = async (project: string) =>
    /^\w[\w.-]*$/.test(project) && (await $.fs.exists(`${dir}/projects/${project}/.git`))
  if (await isThere(name || ((await read($, picked)) ?? ''))) {
    if (name) await update($, picked, () => name)
    return null
  }
  const projects: string[] = []
  for (const { name: project } of await $.fs.list(`${dir}/projects`)) if (await isThere(project)) projects.push(project)
  const known = projects.length > 0 ? `Projects here: ${projects.join(', ')}.` : 'There are no projects yet.'
  return name ? `There is no project called "${name}". ${known}` : `Which project? Type /factory <project>. ${known}`
}

/** Lets Claude open the factory when it is asked for in words. Without it, the commands and panes still work. */
async function offerTool($: Engine) {
  try {
    await $.tool.register({
      name: 'show_factory',
      title: 'Show the factory',
      description:
        "Opens the factory beside the chat: a live, clickable picture of a project's tickets and the Claude Code sessions working on them. Call it straight away, without searching the code, when the person asks to see, show, open or run the factory, or to watch a project being built. It changes nothing. It answers whether the picture is showing, and the same facts as text; when it is showing, don't describe it back to them.",
      // In Claude's list from the start: behind a search, it went looking through the code first.
      isDeferred: false,
      isReadOnly: true,
      inputSchema: {
        type: 'object',
        properties: {
          project: {
            type: 'string',
            description: "The project's folder name under projects/, such as prep-log. Needed only in a session at the studio root.",
          },
        },
      },
    })
  } catch {
    // Typing /factory does the same.
  }
}

async function start($: Engine) {
  const kind = await refresh($, true)
  // Every project on the studio flow opens its factory, small, in the corner. Closed by the
  // person, it stays closed for the session. After a reload it is still up.
  let isFactoryUp = await isFactoryOpen($)
  const isOnFlow = kind === 'project' && ((await read($, view))?.stage.phase ?? null) !== null
  if (isOnFlow && !isFactoryUp && !(await wasShut($))) {
    await $.ui.open({ id: FACTORY, title: FACTORY_TITLE, placement: 'widget' })
    isFactoryUp = true
  }
  // GitHub state (PRs, CI, issues) changes outside the session: re-read it now and then.
  $.clock.every(5 * 60_000, () => void refresh($, true))
  // A reload stops the timers but leaves the factory on show.
  if (isFactoryUp || (await read($, floor)) !== null) {
    watchFactory($)
    void tick($)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'stage', description: 'Show which studio SDLC phase this project is in' })
    await $.command.register({
      name: 'factory',
      argumentHint: '[project]',
      description: "Watch a project's tickets and sessions as a live factory",
    })
    await offerTool($)
    // Off the start hook's path: session.start is awaited before the first prompt.
    $.clock.after(0, () => void start($))

    return next(e)
  })

  on('command.run', { command: 'stage' }, async $ => {
    await refresh($, true)
    const v = await read($, view)
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: v ? statusLine(v.project, v.stage) : EMPTY }
  })

  on('command.run', { command: 'factory' }, async ($, e) => {
    const problem = await choose($, e.args.trim())
    if (problem !== null) return { text: problem }
    const now = await look($, true)
    if (now === null) return { text: EMPTY }
    watchFactory($)
    // Drawn in the chat by the hook below. Where the app has no such place, use the pane.
    const before = rows.size
    $.clock.after(2_000, () => {
      if (rows.size === before) void showFactoryPane($)
    })

    return { text: floorText(now) }
  })

  // The same, asked for in words: Claude calls this. Answered here, ahead of the permission
  // check, since it does no more than /factory does.
  on('tool.call', { tool: 'mcp__studio__show_factory' }, async ($, e) => {
    const { project } = e as unknown as { project?: unknown }
    const name = typeof project === 'string' ? project.trim() : ''
    const problem = await choose($, name)
    if (problem !== null) return { result: problem }
    const now = await look($, true)
    if (now === null) return { result: EMPTY }
    watchFactory($)
    let where = 'The factory is open beside the chat.'
    try {
      const opened = await showFactoryPane($)
      if (!opened.isPlaced) where = `The factory could not be shown here (${opened.reason}). The person can type /factory.`
    } catch {
      where = 'The factory could not be shown here. The person can type /factory in the desktop app.'
    }
    const other = name !== '' && name !== now.project ? ` This session belongs to ${now.project}, so it shows that project, not ${name}.` : ''

    return { result: `${where}${other}\n${floorText(now)}` }
  })

  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    if (e.props.command !== 'factory' || e.props.isErrored) return next(e)
    const f = await read($, floor)
    if (f === null) return next(e)
    const { onScreen } = e.props
    rows.set(e.requestId ?? '', onScreen === undefined ? undefined : onScreen !== null)

    return factoryTree($, e, f, 'chat', await phaseLine($, f), () => void showFactoryPane($))
  })

  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id === FACTORY && e.origin.kind === 'person') await keepShut($, true)

    return result
  })

  on('ui.render', { component: 'Pane', requestId: FACTORY }, async ($, e) => {
    isPaneDrawn = true
    isGlance = e.props.placement === 'widget'
    const f = await read($, floor)
    if (f === null) {
      const { Text } = $.ui.resolve(e)
      return <Text dimColor>{lastKind === 'project' ? 'Opening the factory…' : EMPTY}</Text>
    }

    return factoryTree($, e, f, isGlance ? 'glance' : 'pane', await phaseLine($, f), () => {})
  })

  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    const input = e as unknown as Record<string, unknown>
    const text = ['file_path', 'path', 'notebook_path', 'command']
      .map(k => input[k])
      .filter((v): v is string => typeof v === 'string')
      .join(' ')
    // At the studio root, follow the project the session works in.
    const name = projectIn(text)
    const isNewProject = name !== null && name !== (await read($, picked))
    if (isNewProject) await update($, picked, () => name)
    const isGithubCommand = typeof input.command === 'string' && /\b(gh|git\s+push)\b/.test(input.command)
    const isChange = ['Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(e.tool)
    if (isNewProject || isChange) schedule($, isNewProject || isGithubCommand)

    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const v = await read($, view)
    if (!v) {
      return (
        <Box flexDirection="column">
          <Text dimColor>{EMPTY}</Text>
        </Box>
      )
    }
    const { stage } = v

    return (
      <Box flexDirection="column">
        <Text weight="bold">
          {v.project}
          {stage.feature ? ` · ${stage.feature}` : ''}
        </Text>
        {stage.phase === null && <Text dimColor>{stage.evidence}</Text>}
        {stage.phase !== null &&
          PHASES.map((phase, i) => (
            <Text dimColor={i !== stage.phase} weight={i === stage.phase ? 'bold' : 'regular'}>
              {i === stage.phase ? '▶' : ' '} {String(i).padStart(2, ' ')} {phase}
            </Text>
          ))}
        {stage.phase !== null && <Text>Now: {stage.evidence}</Text>}
        <Text>Next: {stage.next}</Text>
        <Text dimColor>
          {stage.isGithubChecked ? '' : 'GitHub not read · '}updated {v.updatedAt} · /stage refreshes
        </Text>
      </Box>
    )
  })
}
