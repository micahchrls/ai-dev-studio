import { describe, expect, test } from 'claude-code/testing'

import { biggest, criteriaOf, cutDiff, isHidden, mask, parseChecks, parseCommits, parseNumstat, purposeOf, statusPaths } from './factory-preview'

describe('what is never shown', () => {
  test('secrets, keys, certificates and credentials', () => {
    const names = ['.env', '.env.production', 'api/.env.example', 'storage/oauth-private.key', 'certs/site.pem', 'a/server.crt', 'ios/dist.p12', 'x.pfx', 'AuthKey_9X.p8', '.ssh/id_rsa', 'id_ed25519.pub', '.npmrc', '.netrc', 'auth.json', 'config/credentials.yml.enc', 'aws/credentials', 'secrets.yaml', 'my-secrets/a.txt', 'service-account.json', 'gcp-service-account-prod.json', 'terraform.tfstate', 'prod.tfvars', '.htpasswd', 'release.keystore', 'master.key']
    expect(names.filter(n => !isHidden(n))).toEqual([])
  })

  test('lock files, generated files and pictures', () => {
    const names = ['composer.lock', 'package-lock.json', 'web/yarn.lock', 'pnpm-lock.yaml', 'go.sum', 'bun.lockb', 'npm-shrinkwrap.json', 'public/build/app.js', 'dist/index.js', 'node_modules/a/b.js', 'vendor/x/y.php', 'app.min.js', 'app.css.map', 'src/__generated__/a.ts', 'api.generated.ts', '_ide_helper.php', 'logo.png', 'font.woff2', 'a.pdf', 'db.sqlite']
    expect(names.filter(n => !isHidden(n))).toEqual([])
  })

  test('ordinary code and notes are shown, look-alikes included', () => {
    const names = ['app/Models/Goal.php', 'resources/js/keyboard.ts', 'intent/mvp/plan-6.md', 'app/Http/Controllers/TokenController.php', 'src/environment.ts', 'docs/keys-and-shortcuts.md', 'src/builder/index.ts', 'locksmith.ts', 'composer.json', 'package.json']
    expect(names.filter(isHidden)).toEqual([])
  })
})

describe('mask', () => {
  // Made up here, in the shapes real ones have.
  const fake = (prefix: string, n: number) => prefix + 'aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9'.repeat(3).slice(0, n)

  test('values that look like tokens are gone, wherever they stand', () => {
    const tokens = [fake('ghp_', 36), fake('github_pat_', 60), fake('sk-ant-api03-', 40), fake('sk_live_', 24), fake('xoxb-', 30), fake('AKIA', 0) + 'IOSFODNN7EXAMPLE', fake('AIza', 35), fake('glpat-', 20), `eyJhbGciOi.${fake('eyJ', 30)}.${fake('', 30)}`, fake('', 40), 'd41d8cd98f00b204e9800998ecf8427e', fake('base64:', 44)]
    for (const token of tokens) {
      const line = mask(`+  const a = "${token}";`)
      expect(line).not.toContain(token.slice(-12))
      expect(line).toContain('•')
    }
  })

  test('a value given to a secret-sounding name is gone, even a short one', () => {
    const lines = ['DB_PASSWORD=hunter2', "'password' => 'hunter2',", 'api_key: hunter2', 'const clientSecret = "hunter2"', '"authToken": "hunter2"', 'postgres://me:hunter2@db/x', 'Authorization: Bearer hunter2', 'PRIVATE_KEY = hunter2', '--password hunter2', '-p password=hunter2']
    for (const line of lines) expect([line, mask(line).includes('hunter2')]).toEqual([line, false])
  })

  test('a line of a key without its first line in view is gone too', () => {
    expect(mask('+MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj')).not.toContain('MIIEvQ')
  })

  test('ordinary code stays readable', () => {
    const lines = ['return $this->belongsTo(User::class);', "import { STATIONS, badge, stationOf, toGo } from './factory-logic'", '- [x] Text has a contrast of at least 4.5:1 in both modes', 'const password = usePassword()', '$request->validate([\'password\' => [\'required\', Password::default()]])', 'if (token === null) return', "test('the_fast_loss_warning_is_shown_on_today_after_two_weeks')", 'https://github.com/me/prep-log/issues/49', 'resources/js/components/body-overview.tsx']
    for (const line of lines) expect(mask(line)).toBe(line)
  })
})

describe('cutDiff', () => {
  const head = 'diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n'
  const lines = (out: string | null) => (out ?? '').split('\n')
  /** Whether the numbers in the hunk's first line match its rows, as the app's drawing of a diff needs. */
  const isWhole = (out: string | null) => {
    const [first = '', ...rows] = lines(out)
    const m = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(first)
    return m !== null && Number(m[2]) === rows.filter(r => r[0] !== '+').length && Number(m[4]) === rows.filter(r => r[0] !== '-').length
  }

  test('twelve lines at most, starting at the change, with its numbers put right', () => {
    const added = Array.from({ length: 40 }, (_, i) => `+line ${i}`)
    const out = cutDiff(`${head}@@ -10,6 +10,46 @@ class X\n a\n b\n c\n${added.join('\n')}\n d\n e\n f\n`)
    expect(lines(out)).toHaveLength(13)
    expect(lines(out).slice(0, 3)).toEqual(['@@ -12,1 +12,12 @@', ' c', '+line 0'])
    expect(isWhole(out)).toBe(true)
  })

  test('of several places it takes the one with most changes', () => {
    const out = cutDiff(`${head}@@ -1,2 +1,2 @@\n-a\n+b\n c\n@@ -50,3 +50,5 @@\n x\n-y\n+one\n+two\n+three\n z\n`)
    expect(lines(out)).toEqual(['@@ -50,3 +50,5 @@', ' x', '-y', '+one', '+two', '+three', ' z'])
    expect(isWhole(out)).toBe(true)
  })

  test('a new or emptied file, and a missing last line break', () => {
    expect(cutDiff(`${head}@@ -0,0 +1,2 @@\n+a\n+b\n\\ No newline at end of file\n`)).toBe('@@ -0,0 +1,2 @@\n+a\n+b')
    expect(cutDiff(`${head}@@ -1 +0,0 @@\n-a\n`)).toBe('@@ -1,1 +0,0 @@\n-a')
  })

  test('secrets in it are masked and very long lines are cut', () => {
    const out = cutDiff(`${head}@@ -1 +1,2 @@\n-DB_PASSWORD=hunter2\n+DB_PASSWORD=hunter3\n+${'x y '.repeat(200)}\n`) ?? ''
    expect(out).not.toMatch(/hunter/)
    expect(Math.max(...lines(out).map(l => l.length)) <= 201).toBe(true)
  })

  test('nothing for a binary file, a file that says it is generated, or one with a private key in it', () => {
    expect(cutDiff('diff --git a/x b/x\nBinary files a/x and b/x differ\n')).toBe(null)
    expect(cutDiff(`${head}@@ -1 +1,2 @@\n // @generated by a tool\n+b\n`)).toBe(null)
    expect(cutDiff(`${head}@@ -1 +1,2 @@\n+-----BEGIN RSA PRIVATE KEY-----\n+abc\n`)).toBe(null)
    expect(cutDiff('')).toBe(null)
  })
})

describe('what a ticket is for, and how far it is', () => {
  test("the first lines of the issue's Problem", () => {
    const body = '## Source\n\n`docs/architecture.md`, section 6.\n\n## Problem\n\nPrep Log only runs on the **owner\'s** computer, so [nobody](https://x) can log.\n\n## Recommendation\n\nCloud.'
    expect(purposeOf(body)).toBe("Prep Log only runs on the owner's computer, so nobody can log.")
  })

  test('without one, its first section; a long one ends at a whole word', () => {
    expect(purposeOf('<!-- note -->\n\nBrief: `intent/a/`.\n\nAdd a photo.\n\n## More\nx')).toBe('Brief: intent/a/. Add a photo.')
    expect(purposeOf('## What\n\nShow BMI.\n')).toBe('Show BMI.')
    const long = purposeOf('word '.repeat(200)) ?? ''
    expect([long.length <= 281, long.endsWith('word…')]).toEqual([true, true])
    expect(purposeOf('')).toBe(null)
  })

  test("only the plan's acceptance criteria count as progress, not its other boxes", () => {
    const plan = '# Plan\n\n## Acceptance criteria\n\n- [x] One\n- [ ] Two\n- [X] Three\n\n## Steps\n\n- [ ] Step 1\n'
    expect(criteriaOf(plan)).toEqual({ done: 2, total: 3 })
    // A plan that lists them without boxes says nothing about progress.
    expect(criteriaOf('## Acceptance criteria\n\n- One\n\n## Steps\n- [ ] a')).toBe(null)
    expect(criteriaOf('# Plan\n- [ ] a')).toBe(null)
  })
})

describe('parsing', () => {
  test('changed files: the eight largest, then how many more; what is hidden comes last and without numbers', () => {
    const files = parseNumstat(['339\t1\tcomposer.lock', '312\t0\tresources/js/body.tsx', '-\t-\tlogo.svgz', '5\t9\tapp/A.php', ''].join('\0'))
    expect(files).toEqual([
      { path: 'composer.lock', added: 339, removed: 1, isHidden: true },
      { path: 'resources/js/body.tsx', added: 312, removed: 0, isHidden: false },
      { path: 'logo.svgz', added: 0, removed: 0, isHidden: true },
      { path: 'app/A.php', added: 5, removed: 9, isHidden: false },
    ])
    expect(biggest(files).files.map(f => f.path)).toEqual(['resources/js/body.tsx', 'app/A.php', 'composer.lock', 'logo.svgz'])
    const many = Array.from({ length: 11 }, (_, i) => ({ path: `f${i}`, added: i, removed: 0, isHidden: false }))
    expect([biggest(many).files.length, biggest(many).files[0]?.path, biggest(many).more]).toEqual([8, 'f10', 3])
  })

  test('uncommitted files, with spaces in their names and without what was deleted', () => {
    expect(statusPaths(' M composer.json\0?? app/New File.php\0 D gone.php\0A  b.ts\0')).toEqual([
      { path: 'composer.json', isNew: false },
      { path: 'app/New File.php', isNew: true },
      { path: 'b.ts', isNew: false },
    ])
  })

  test('commits, and each check by name with its result', () => {
    expect(parseCommits('c823580\t2026-12-23T15:36:00+08:00\tfeat: say\thow\n')).toEqual([{ id: 'c823580', at: '2026-12-23T15:36:00+08:00', subject: 'feat: say\thow' }])
    const rollup = [
      { __typename: 'CheckRun', name: 'ci', status: 'QUEUED', conclusion: '' },
      { __typename: 'CheckRun', name: 'lint', status: 'IN_PROGRESS', conclusion: '' },
      { __typename: 'CheckRun', name: 'unit', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { __typename: 'CheckRun', name: 'e2e', status: 'COMPLETED', conclusion: 'TIMED_OUT' },
      { __typename: 'CheckRun', name: 'docs', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'StatusContext', context: 'deploy', state: 'FAILURE' },
      { __typename: 'StatusContext', context: 'preview', state: 'SUCCESS' },
    ]
    expect(parseChecks(rollup).map(c => `${c.name} ${c.result}`)).toEqual(['ci waiting', 'lint running', 'unit passed', 'e2e failed', 'docs skipped', 'deploy failed', 'preview passed'])
  })
})
