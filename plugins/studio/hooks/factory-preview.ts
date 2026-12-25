// The rules of a box's preview: what it may show of the work on a ticket, and how the
// output of git and gh becomes that. Pure: no `$`. When in doubt a file or a value is
// left out: a preview that says too little is only less useful.
import type { Preview } from '../types'

// ---- What is never shown -------------------------------------------------------

const HIDDEN = [
  // Secrets, keys and certificates.
  /secret|credential|service[-_]?account/i,
  /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|\.pypirc|\.pgpass|\.htpasswd|\.dockercfg|auth\.json|id_(rsa|dsa|ecdsa|ed25519)[^/]*)$/i,
  /(^|\/)\.(ssh|aws|gnupg|kube)\//i,
  /\.(pem|key|crt|cer|der|p12|pfx|p8|jks|keystore|kdbx|ppk|asc|gpg|mobileprovision|tfvars|tfstate(\.backup)?)$/i,
  // Lock files.
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|go\.sum|bun\.lockb|[^/]*\.lock(\.hcl)?)$/i,
  // Written by a tool.
  /(^|\/)(node_modules|vendor|dist|build|coverage|generated|__generated__|\.next|\.nuxt)\//i,
  /(\.min\.\w+|\.map|\.generated\.\w+|\.g\.dart|\.snap|(^|\/)_ide_helper[^/]*)$/i,
  // Not text.
  /\.(png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|psd|pdf|zip|gz|tgz|tar|bz2|xz|7z|rar|woff2?|ttf|otf|eot|mp[34]|mov|wav|ogg|webm|sqlite3?|db|jar|class|so|dylib|dll|exe|bin|wasm|parquet)$/i,
]

/** Whether a changed file is only named: a secret, a lock file, or one no person wrote. */
export const isHidden = (path: string) => HIDDEN.some(rule => rule.test(path))

const DOTS = '••••••'
const SECRET_NAME = String.raw`[\w-]*(?:password|passwd|pwd|passphrase|secret|token|credential|(?:api|access|private|auth|app|encryption|signing)[_-]?key)[\w-]*`
/** Words that stand after such a name in code without being its value. */
const NOT_A_VALUE = '(?:string|number|boolean|bool|int|any|unknown|null|undefined|none|true|false|required|nullable|await|new)\\b'

/** A long run of letters and digits that no one would choose as a name. */
function isRandom(run: string): boolean {
  if (/^[0-9a-f]{32,}$/i.test(run)) return true
  const digits = run.replace(/\D/g, '').length
  return /[a-z]/.test(run) && /[A-Z]/.test(run) && (run.includes('/') ? run.length >= 32 && digits >= 3 : digits >= 2)
}

/** The same text with every value that looks like a token or a password covered. */
export function mask(text: string): string {
  return text
    .replace(/(\bauthorization['"]?\s*[:=]\s*).+/gi, `$1${DOTS}`)
    .replace(/(\bbearer\s+)[\w.~+/=-]{4,}/gi, `$1${DOTS}`)
    .replace(/(:\/\/[^\s/:@]*:)[^\s@/]+@/g, `$1${DOTS}@`)
    .replace(new RegExp(`(${SECRET_NAME}['"\\]]*\\s*(?:=>|:=|[:=](?!=))\\s*)(['"\`])(?:(?!\\2).)+`, 'gi'), `$1$2${DOTS}`)
    .replace(new RegExp(`(${SECRET_NAME}['"\\]]*\\s*(?:=>|:=|[:=](?!=))\\s*)(?!${NOT_A_VALUE})(?![\\w.:>-]*\\()[^\\s'"\`,;()[\\]{}<>$]{3,}`, 'gi'), `$1${DOTS}`)
    .replace(new RegExp(`(--?${SECRET_NAME}\\s+)[^\\s'"-][^\\s'"]*`, 'gi'), `$1${DOTS}`)
    .replace(/\b(?:sk|pk|rk|whsec|npm|hf|dop_v1|gh[opsur]|github_pat|glpat|xox[a-z])[-_][\w-]{12,}|\b(?:AKIA|ASIA)[A-Z0-9]{12,}|\bAIza[\w-]{20,}|\beyJ[\w-]{5,}(?:\.[\w-]+)*/g, DOTS)
    .replace(/[A-Za-z0-9+/_=-]{20,}/g, run => (isRandom(run) ? DOTS : run))
}

// ---- The latest change ----------------------------------------------------------

export const DIFF_ROWS = 12
const ROW_CHARS = 200

/**
 * A short piece of a file's diff: the place with most changes, from its first changed line.
 * The numbers in the piece's own first line are put right, or it would not draw as a diff.
 */
export function cutDiff(diff: string): string | null {
  if (/PRIVATE KEY|@generated|DO NOT EDIT/i.test(diff)) return null
  const hunks = diff.split(/^(?=@@ )/m).flatMap(text => {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)
    if (!m) return []
    const rows = text.split('\n').slice(1).filter(row => /^[ +-]/.test(row))
    return [{ old: Number(m[1]), now: Number(m[2]), rows, changes: rows.filter(row => row[0] !== ' ').length }]
  })
  const best = hunks.sort((a, b) => b.changes - a.changes)[0]
  if (!best || best.changes === 0) return null
  const from = Math.max(0, best.rows.findIndex(row => row[0] !== ' ') - 1)
  const rows = best.rows.slice(from, from + DIFF_ROWS)
  const count = (without: string) => rows.filter(row => row[0] !== without).length
  const shown = rows.map(row => {
    const line = mask(row.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''))
    return line.length > ROW_CHARS ? `${line.slice(0, ROW_CHARS)}…` : line
  })
  return [`@@ -${best.old + from},${count('+')} +${best.now + from},${count('-')} @@`, ...shown].join('\n')
}

// ---- What a ticket is for, and how far it is ---------------------------------------

const PURPOSE_CHARS = 280

/** The first lines of an issue's Problem, or else of its first section with words in it. */
export function purposeOf(body: string): string | null {
  const parts = body
    .replace(/<!--[^]*?-->/g, '')
    .split(/^#{1,6}\s+/m)
    .map((part, i) => {
      // What stands before the first heading has none.
      const [head = '', ...rest] = part.split('\n')
      return i === 0 ? { head: '', text: part } : { head, text: rest.join('\n') }
    })
    .map(({ head, text }) => ({
      head,
      text: text
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s*(?:[-*]\s+(?:\[[ xX]\]\s+)?|>\s?)/gm, '')
        .replace(/\*\*|`/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    }))
    .filter(({ text }) => text !== '')
  const text = mask((parts.find(p => /problem/i.test(p.head)) ?? parts[0])?.text ?? '')
  if (text.length <= PURPOSE_CHARS) return text || null
  return `${text.slice(0, PURPOSE_CHARS).replace(/\s+\S*$/, '')}…`
}

/** Ticked and all acceptance criteria in a plan; null where it gives them no boxes. */
export function criteriaOf(plan: string): Preview['criteria'] {
  const section = /^#{1,6}[^\n]*acceptance[^\n]*\n([^]*?)(?=^#{1,6}\s|(?![^]))/im.exec(plan)?.[1] ?? ''
  const boxes = [...section.matchAll(/^\s*[-*] \[([ xX])\] /gm)]
  return boxes.length > 0 ? { done: boxes.filter(b => b[1] !== ' ').length, total: boxes.length } : null
}

// ---- Parsing ----------------------------------------------------------------------

type Changed = Preview['files'][number]

const FILES_SHOWN = 8

/** The largest changes; a file whose contents aren't shown is only named, after the others. */
export function biggest(files: Changed[]): { files: Changed[]; more: number } {
  const size = (f: Changed) => (f.isHidden ? -1 : f.added + f.removed)
  const sorted = [...files].sort((a, b) => size(b) - size(a))
  return { files: sorted.slice(0, FILES_SHOWN), more: Math.max(0, files.length - FILES_SHOWN) }
}

/** `git diff --numstat -z --no-renames`; git gives a dash for the lines of a binary file. */
export function parseNumstat(out: string): Changed[] {
  return out.split('\0').flatMap(row => {
    const m = /^\n?(\d+|-)\t(\d+|-)\t([^]+)$/.exec(row)
    if (!m?.[3]) return []
    return [{ path: m[3], added: Number(m[1]) || 0, removed: Number(m[2]) || 0, isHidden: m[1] === '-' || isHidden(m[3]) }]
  })
}

/** `git status --porcelain -z --no-renames`, without the files that are gone. */
export function statusPaths(out: string): { path: string; isNew: boolean }[] {
  return out.split('\0').flatMap(row => {
    const code = row.slice(0, 2)
    return row.length < 4 || code.includes('D') ? [] : [{ path: row.slice(3), isNew: code === '??' }]
  })
}

/** `git log --format=%h%x09%cI%x09%s` */
export function parseCommits(out: string): Preview['commits'] {
  return out.split('\n').flatMap(row => {
    const [id, at, ...subject] = row.split('\t')
    return id && at ? [{ id, at, subject: mask(subject.join('\t')) }] : []
  })
}

type Rollup = { name?: string; context?: string; status?: string; conclusion?: string | null; state?: string }

/** Each check of a PR by name, from gh's `statusCheckRollup`. */
export function parseChecks(rollup: Rollup[] | null | undefined): Preview['checks'] {
  const word = (r: Rollup): Preview['checks'][number]['result'] => {
    const end = r.conclusion || r.state || ''
    if (end === 'SUCCESS') return 'passed'
    if (end === 'SKIPPED' || end === 'NEUTRAL') return 'skipped'
    if (r.status === 'IN_PROGRESS') return 'running'
    if (end === '' || end === 'PENDING' || end === 'EXPECTED') return 'waiting'
    return 'failed'
  }
  return (rollup ?? []).map(r => ({ name: r.name ?? r.context ?? 'check', result: word(r) }))
}
