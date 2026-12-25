// Running git and gh from the plugin's hooks module.
import type { EngineInterface as Engine } from 'claude-code'

export const lines = (out: string | null) => (out ?? '').split('\n').filter(Boolean)

export async function git($: Engine, dir: string, args: string[]): Promise<string | null> {
  try {
    // Without optional locks: the factory only looks, and must not hold up a session's own git.
    const run = await $.process.run(['git', '--no-optional-locks', '-C', dir, ...args], { timeoutMs: 10_000 })
    return run.exitCode === 0 ? run.stdout : null
  } catch {
    return null
  }
}

// The desktop app's PATH may not include Homebrew, so try the usual places.
export async function gh($: Engine, dir: string, args: string[]): Promise<string | null> {
  for (const bin of ['gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh']) {
    try {
      const run = await $.process.run([bin, ...args], { cwd: dir, timeoutMs: 20_000 })
      return run.exitCode === 0 ? run.stdout : null
    } catch {
      // Not found there: try the next.
    }
  }
  return null
}

/** The project's main checkout: `dir` itself, or the one a worktree at `dir` belongs to. */
export async function mainCheckout($: Engine, dir: string): Promise<string> {
  const common = (await git($, dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']))?.trim() ?? ''
  return common.endsWith('/.git') ? common.slice(0, -'/.git'.length) : dir
}

export async function baseBranch($: Engine, dir: string): Promise<string> {
  if ((await git($, dir, ['rev-parse', '--verify', '-q', 'main'])) !== null) return 'main'
  if ((await git($, dir, ['rev-parse', '--verify', '-q', 'master'])) !== null) return 'master'
  return 'main'
}
