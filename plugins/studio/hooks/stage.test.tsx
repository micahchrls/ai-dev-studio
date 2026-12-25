import { describe, expect, mock, test } from 'claude-code/testing'

import { checksOf, decide, isCodeChanged, parseIssues, parsePrs, projectIn, statusLine } from './stage-logic'
import type { Signals } from './stage-logic'

// PrepLog as it stood on 2026-12-10: scaffolded, no intent/, no issues, no open PRs.
const prepLog: Signals = {
  isStudio: true,
  branch: 'main',
  base: 'main',
  baseIntent: [],
  workIntent: [],
  isCodeChanged: false,
  isBaseTagged: false,
  prs: [],
  issues: [],
}

const specced: Signals = {
  ...prepLog,
  baseIntent: ['intent/onboarding/intent.md', 'intent/onboarding/spec.md'],
  workIntent: ['intent/onboarding/intent.md', 'intent/onboarding/spec.md'],
}

describe('decide', () => {
  test('a scaffolded project with no intent is ready for Intent', () => {
    const stage = decide(prepLog)
    expect(stage.phase).toBe(1)
    expect(stage.evidence).toBe('Start done; no intent/ yet')
    expect(stage.next).toBe('/studio:grill-with-docs, then /studio:to-intent')
  })

  test('a project off the studio flow gets no phase', () => {
    expect(decide({ ...prepLog, isStudio: false }).phase).toBe(null)
  })

  test('a draft intent on main is waiting for its spec', () => {
    const stage = decide({ ...prepLog, workIntent: ['intent/onboarding/intent.md'] })
    expect([stage.phase, stage.feature, stage.next]).toEqual([1, 'onboarding', '/studio:design if screens change, else /studio:to-spec'])
  })

  test('a design without a spec is in Spec + design, on main and on its spec branch', () => {
    const designed = { ...prepLog, workIntent: ['intent/onboarding/design.md', 'intent/onboarding/intent.md', 'intent/onboarding/mockup.html'] }
    for (const [branch, evidence] of [
      ['main', 'intent/onboarding/design.md, no spec yet'],
      ['spec/onboarding', 'intent/onboarding/design.md on spec/onboarding, no spec yet'],
    ] as const) {
      const stage = decide({ ...designed, branch })
      expect([stage.phase, stage.feature, stage.evidence, stage.next]).toEqual([2, 'onboarding', evidence, '/studio:to-spec'])
    }
  })

  test('a mockup without a design.md waits for your OK', () => {
    const mocked = { ...prepLog, workIntent: ['intent/onboarding/intent.md', 'intent/onboarding/mockup.html'] }
    for (const [branch, evidence] of [
      ['main', 'intent/onboarding/mockup.html, no design.md yet'],
      ['spec/onboarding', 'intent/onboarding/mockup.html on spec/onboarding, no design.md yet'],
    ] as const) {
      const stage = decide({ ...mocked, branch })
      expect([stage.phase, stage.feature, stage.evidence, stage.next]).toEqual([2, 'onboarding', evidence, 'Click through the mockup and approve it, or say what to change'])
    }
  })

  test('an intent without a design says so, since /studio:to-spec asks for one when screens change', () => {
    const drafted = { ...prepLog, workIntent: ['intent/onboarding/intent.md'] }
    expect(decide(drafted).evidence).toBe('intent/onboarding/intent.md (draft), no design.md')
    expect(decide({ ...drafted, branch: 'spec/onboarding' }).evidence).toBe('intent/onboarding/intent.md on spec/onboarding, no design.md')
  })

  test('a design next to a small change is not a feature waiting for a spec', () => {
    const stage = decide({ ...prepLog, workIntent: ['intent/50-redesign-today/design.md', 'intent/50-redesign-today/plan.md'] })
    expect([stage.phase, stage.feature]).toEqual([1, null])
  })

  test('a spec branch with an open planning PR waits for your merge', () => {
    const stage = decide({
      ...prepLog,
      branch: 'spec/onboarding',
      workIntent: ['intent/onboarding/intent.md', 'intent/onboarding/spec.md'],
      prs: [{ number: 4, branch: 'spec/onboarding', checks: 'pass' }],
    })
    expect(stage.phase).toBe(2)
    expect(stage.next).toBe('Resolve flagged concerns, then merge planning PR #4 yourself')
  })

  test('an open planning PR shows from main too', () => {
    const stage = decide({ ...prepLog, prs: [{ number: 4, branch: 'spec/onboarding', checks: 'none' }] })
    expect([stage.phase, stage.feature]).toEqual([2, 'onboarding'])
  })

  test('a merged spec with no tickets needs /studio:to-tickets', () => {
    const stage = decide(specced)
    expect([stage.phase, stage.next]).toEqual([3, '/studio:to-tickets'])
  })

  test('without GitHub a merged spec says it could not check', () => {
    const stage = decide({ ...specced, issues: null })
    expect(stage.phase).toBe(3)
    expect(stage.isGithubChecked).toBe(false)
  })

  test('open tickets point at the lowest-numbered one', () => {
    const spec = 'intent/onboarding/spec.md'
    const stage = decide({
      ...specced,
      issues: [
        { number: 7, isOpen: true, spec },
        { number: 5, isOpen: false, spec },
        { number: 6, isOpen: true, spec },
        { number: 9, isOpen: true, spec: null },
      ],
    })
    expect(stage.phase).toBe(4)
    expect(stage.evidence).toBe('1 of 3 tickets closed')
    expect(stage.next).toBe('Pick #6: branch 6-<slug>, plan it in plan mode')
  })

  test('all tickets closed: Release, then Monitor once main is tagged', () => {
    const closed = { ...specced, issues: [{ number: 5, isOpen: false, spec: 'intent/onboarding/spec.md' }] }
    expect(decide(closed).phase).toBe(9)
    expect(decide({ ...closed, isBaseTagged: true }).phase).toBe(10)
  })

  test('a ticket branch moves from Plan to Build once code changes', () => {
    const onTicket = { ...specced, branch: '6-sign-up', workIntent: [...specced.workIntent, 'intent/onboarding/plan-6.md'] }
    expect(decide(onTicket).phase).toBe(4)
    expect(decide({ ...onTicket, isCodeChanged: true }).phase).toBe(5)
    expect(decide({ ...specced, branch: '6-sign-up' }).next).toBe('Plan mode: write intent/<slug>/plan-6.md')
  })

  test('a ticket whose PR is open is not offered again: the next one is, or your merge', () => {
    const spec = 'intent/onboarding/spec.md'
    const open = (numbers: number[]) => numbers.map(number => ({ number, isOpen: true, spec }))
    const prs = [{ number: 59, branch: '6-sign-up', checks: 'pass' as const }]
    expect(decide({ ...specced, issues: open([6, 7]), prs }).next).toBe('Pick #7: branch 7-<slug>, plan it in plan mode')
    const all = decide({ ...specced, issues: open([6]), prs })
    expect([all.phase, all.evidence, all.next]).toEqual([6, 'every open ticket has a PR: #59', 'Merge PR #59 yourself once its checks pass'])
  })

  test('an open issue without a spec comes before the release', () => {
    const issues = [{ number: 5, isOpen: false, spec: 'intent/onboarding/spec.md' }, { number: 58, isOpen: true, spec: null }]
    const stage = decide({ ...specced, issues })
    expect([stage.phase, stage.next]).toEqual([4, 'Pick #58: branch 58-<slug>, plan it in plan mode'])
    expect(decide({ ...specced, issues, prs: [{ number: 59, branch: '58-put-online', checks: 'pass' }] }).next).toBe('Merge PR #59 yourself once its checks pass')
  })

  test('a small change plans in intent/<issue>-<slug>/plan.md', () => {
    const stage = decide({ ...prepLog, branch: '12-fix-typo', workIntent: ['intent/12-fix-typo/plan.md'] })
    expect([stage.phase, stage.evidence]).toEqual([4, 'intent/12-fix-typo/plan.md'])
  })

  test('a ticket PR is Review while green, CI while red', () => {
    const pr = (checks: 'pass' | 'fail') => ({ ...prepLog, branch: '6-sign-up', prs: [{ number: 8, branch: '6-sign-up', checks }] })
    expect(decide(pr('pass')).phase).toBe(6)
    expect(decide(pr('fail')).phase).toBe(7)
  })
})

describe('parsing', () => {
  test('PR checks from gh, using PrepLog PR #3 as it came back', () => {
    const json = JSON.stringify([
      {
        number: 3,
        headRefName: 'docs/intent-markdown-gotcha',
        statusCheckRollup: [{ __typename: 'CheckRun', conclusion: 'SUCCESS', name: 'ci', status: 'COMPLETED' }],
      },
    ])
    expect(parsePrs(json)).toEqual([{ number: 3, branch: 'docs/intent-markdown-gotcha', checks: 'pass' }])
    expect(checksOf([{ conclusion: 'FAILURE', status: 'COMPLETED' }])).toBe('fail')
    expect(checksOf([{ conclusion: null, status: 'IN_PROGRESS' }])).toBe('pending')
    expect(checksOf([])).toBe('none')
  })

  test('an issue links its spec from the ## Spec section', () => {
    const json = JSON.stringify([{ number: 6, state: 'OPEN', body: '## Spec\n\n`intent/onboarding/spec.md`, R1, R2' }])
    expect(parseIssues(json)).toEqual([{ number: 6, isOpen: true, spec: 'intent/onboarding/spec.md' }])
  })

  test('only code counts as a change, not intent/ or Markdown', () => {
    expect(isCodeChanged('', ' M intent/onboarding/plan-6.md\n?? README.md\n')).toBe(false)
    expect(isCodeChanged('', ' M app/Models/User.php\n')).toBe(true)
    expect(isCodeChanged('tests/Feature/SignUpTest.php\n', '')).toBe(true)
    expect(isCodeChanged('', 'R  old.md -> app/New.php\n')).toBe(true)
  })

  test('the project a tool call works in', () => {
    expect(projectIn('cd ~/ai-dev-studio/projects/prep-log && git status')).toBe('prep-log')
    expect(projectIn('/Users/me/ai-dev-studio/projects/my-paper/README.md')).toBe('my-paper')
    expect(projectIn('ls /Users/me/subprojects/x')).toBe(null)
  })

  test('the status line names the phase and the next step', () => {
    expect(statusLine('prep-log', decide(prepLog))).toBe(
      'prep-log · 1. Intent → /studio:grill-with-docs, then /studio:to-intent',
    )
  })
})

// ---- The pane, against a mocked repo ----------------------------------------

const PANE = {
  plugin: 'studio',
  component: 'Pane',
  requestId: 'studio-stage',
  props: {
    title: 'Studio stage',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const DIR = '/w/projects/prep-log'

// /stage as typed at the prompt.
const STAGE = {
  command: 'stage',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 120 },
} as const

function gitAnswer(argv: readonly string[]): string {
  const cmd = argv.join(' ')
  if (cmd.includes('rev-parse --show-toplevel')) return `${DIR}\n`
  if (cmd.includes('branch --show-current')) return 'main\n'
  if (cmd.includes('rev-parse --verify -q main')) return 'bb66ab8\n'
  if (cmd.startsWith('gh ')) return '[]'
  return ''
}

test('/stage reads the repo, answers the status line, and the pane shows it', async ($, on) => {
  // Nothing sits beneath the plugin: each hook here stands for the engine.
  on('command.register', () => ({ value: { command: 'stage' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.root', () => ({ value: DIR }))
  on('fs.exists', (_, e) => ({ value: e.path === `${DIR}/.claude/hooks/test_guard.py` }))
  on('fs.read', () => ({ value: '' }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: gitAnswer(e.argv), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const out = await $.command.run(STAGE)
  expect(out.text).toBe('prep-log · 1. Intent → /studio:grill-with-docs, then /studio:to-intent')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶  1 Intent')
    expect((await ui.find({ type: 'Text', text: /^Next:/ }))?.text).toBe(
      'Next: /studio:grill-with-docs, then /studio:to-intent',
    )
    await ui.unmount()
  }
})

test('outside a studio project the pane says how to get one', async ($, on) => {
  on('command.register', () => ({ value: { command: 'stage' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.root', () => ({ value: '/w/elsewhere' }))
  on('fs.exists', () => ({ value: false }))
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: 'not a git repo', isStdoutTruncated: false, isStderrTruncated: false } }))

  const out = await $.command.run(STAGE)
  expect(out.text).toBe('No studio project in this session. Open sessions in projects/<app>/.')
})

test('at session start the pane opens by itself in a studio project', async ($, on) => {
  const clock = mock.clock(on)
  const opened: unknown[] = []
  on('command.register', () => ({ value: { command: 'stage' } }))
  on('ui.open', (_, e) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: DIR }))
  on('fs.exists', (_, e) => ({ value: e.path === `${DIR}/.claude/hooks/test_guard.py` }))
  on('fs.read', () => ({ value: '' }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: gitAnswer(e.argv), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  await $.session.start({ cwd: DIR, surface: 'desktop', isInteractive: true })
  await clock.settle()

  expect(opened).toHaveLength(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /▶/ }))?.text).toBe('▶  1 Intent')
  await ui.unmount()
})

test('at the studio root the pane follows the project a tool call works in', async ($, on) => {
  const clock = mock.clock(on)
  const ROOT = '/w'
  on('command.register', () => ({ value: { command: 'stage' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('session.root', () => ({ value: ROOT }))
  on('fs.exists', (_, e) => ({
    value: [`${ROOT}/projects`, `${ROOT}/plugins/studio`, `${DIR}/.git`, `${DIR}/.claude/hooks/test_guard.py`].includes(e.path),
  }))
  on('fs.read', () => ({ value: '' }))
  on('process.run', (_, e) => {
    const isRootTop = e.argv.join(' ').includes(`-C ${ROOT} rev-parse --show-toplevel`)
    const stdout = isRootTop ? `${ROOT}\n` : gitAnswer(e.argv)
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: ROOT, surface: 'desktop', isInteractive: true })
  await clock.settle()
  const before = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await before.find({ type: 'Text' }))?.text).toBe('No studio project in this session. Open sessions in projects/<app>/.')
  await before.unmount()

  await $.tool.call({ tool: 'Bash', command: 'cd ~/ai-dev-studio/projects/prep-log && git status' })
  await clock.advance(2000)

  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await after.find({ type: 'Text', text: /prep-log/ }))?.text).toBe('prep-log')
  await after.unmount()
})
