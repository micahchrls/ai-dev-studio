---
name: new-project
description: Scaffold a new studio project from an official starter (Laravel, Next.js or Expo), apply the studio overlay, create its vault note and hand off to discovery. Use when the user wants to start a new app.
disable-model-invocation: true
---

# New studio project

Scaffold one app under the studio's `projects/` folder using the official starter for its stack, then layer the studio workflow on top. Do not invent a custom generator: the starters own the app code, this skill only orchestrates.

Studio root: `$STUDIO_HOME` if set, otherwise `~/ai-dev-studio`. Projects go in `<studio root>/projects/<name>/`; the vault is `<studio root>/vault/`.

## 1. Ask (one question at a time, recommended answer first)

1. **Name**: kebab-case, becomes the folder and repo name.
2. **Stack**: `laravel` (default: Laravel + Inertia + React/TS + Pest + PostgreSQL + Boost), `nextjs` (the TypeScript flagship) or `expo` (mobile client, usually of a Laravel API).
3. **Purpose**: one sentence, from the user's point of view.

If the user passed these as arguments ($ARGUMENTS), skip the questions you already have answers to.

## 2. Check prerequisites

Run these and stop with a clear message if one fails:

- `<studio root>/projects/<name>` must not exist.
- `gh auth status` (needed for GitHub Issues later; if not signed in, tell the user to run `gh auth login` themselves and continue).
- Stack tools: `laravel --version` and `composer --version` (laravel); `node --version` and `npm --version` (nextjs, expo).
- **laravel only: PostgreSQL.** Check that a server is reachable (`pg_isready`, or a running Docker container). If none is, ask the user: start one (for example `docker run -d --name pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17`, or Laravel Herd/DBngin), or scaffold with `--database=sqlite` now and switch later. Tests use SQLite in memory either way, so CI doesn't need Postgres.

## 3. Run the official starter

Starter flags drift between versions. Before running, check the current flags with `--help` and adjust if any flag below no longer exists.

- **laravel**: scaffold in a temp dir outside any git work tree, then move it into `projects/`. Inside `projects/`, the starter's post-install `npm run check:fix` (Vite+) obeys the studio's `projects/*` gitignore before the app has its own `.git`, finds no files, and aborts before git, DB config and Boost.

  ```bash
  tmp=$(mktemp -d)
  (cd "$tmp" && DB_PORT=<port> DB_USERNAME=<user> DB_PASSWORD=<password> \
    laravel new <name> --react --pest --database=pgsql --boost --npm --git --no-interaction)
  mv "$tmp/<name>" "<studio root>/projects/<name>" && rmdir "$tmp"
  ```

  The `DB_*` values are the Postgres server from step 2 (ask the user; for the Docker example above: `5432`, `postgres`, `postgres`). The installer writes `.env` with its defaults (port 5432, user `root`, no password) and then migrates; real environment variables override `.env`, so the prefix makes that migrate reach the right server. Afterwards the user sets the same three values in the project's `.env` (tell them; don't read or print `.env`). With `--database=sqlite`, drop the prefix.
- **nextjs**: `npx create-next-app@latest <name> --ts --eslint --tailwind --app --src-dir --use-npm --yes`.
- **expo**: `npx create-expo-app@latest <name>`.

## 4. Apply the studio overlay

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/apply-overlay.sh" <stack> "<studio root>/projects/<name>" "<name>" "<purpose>"
```

It never overwrites: it appends the studio sections to an existing `CLAUDE.md`, merges `.env` deny rules, the plan-mode default and two hooks (test guard, Stop checks) into `.claude/settings.json`, copies their scripts into `.claude/hooks/`, and adds the PR template, Dependabot config and CI workflow only where missing. Show the user its output.

For **laravel** it also patches the starter where it would otherwise break, matching exact text and skipping anything already done:

- `.gitignore`: the starter ignores `/.claude` and `/CLAUDE.md` because Boost regenerates agent files. The overlay tracks `CLAUDE.md`, `.claude/settings.json` and `.claude/hooks/`; Boost's `.claude/skills/`, `AGENTS.md`, `.mcp.json` and `boost.json` stay ignored.
- `vite.config.ts`: adds `CLAUDE.md` and `.claude/**` to `fmt.ignorePatterns`, so Vite+ doesn't re-indent Boost's block or reject the overlay's JSON.
- `composer.json`: `types:check` runs PHPStan with `--memory-limit=1G` (a default 128M `memory_limit` crashes it).
- `.github/workflows/tests.yml`: `php-version` set to the local PHP that resolved `composer.lock`, and job env `DB_CONNECTION: sqlite`, `DB_DATABASE: ':memory:'` because CI has no database for `composer setup`'s migrate.
- Runs `php artisan boost:update --no-discover`, which appends Boost's `<laravel-boost-guidelines>` block to the new `CLAUDE.md` and rewrites it in place on every later update.

If a line says "by hand", the starter changed: make that edit yourself. Then run `npm run check` and `composer ci:check` in the project and show the user the result.

Keep `CLAUDE.md` readable: studio content above Boost's block, never inside it (Boost replaces the block on update), and never write that tag literally elsewhere in the file (Boost's regex would swallow the text up to the closing tag).

## 5. Git

- If the starter did not initialise git, run `git init -b main`.
- Make one local commit: `chore: scaffold <name> from <starter> with studio overlay`.
- **Ask before publishing.** Creating the GitHub repo is the user's call: offer `gh repo create <name> --public --source . --remote origin` and only run it on an explicit yes. Right after it is created, add the label the planning skills apply: `gh label create ready-for-agent --description "Spec or ticket ready for an agent" --color 0E8A16`. Pushing `main` is the user's action (the studio git guard blocks pushes to `main`), so give them the exact command instead: `git push -u origin main`.

## 6. Vault note

Create `<studio root>/vault/<Name>.md` from `vault/Templates/Project.md`: fill `status: active`, `start` (today, YYYY-MM-DD), `stack`, `repo` (the GitHub URL, if created) and the Goal from the purpose. Append a line to today's daily log (`vault/Daily/YYYY-MM-DD.md`, created from `Templates/Daily log.md` if missing): `Started [[<Name>]] (<stack>).`

## 7. Hand off to discovery

Tell the user what was created (folder, overlay output, vault note, repo URL or the command to create it) and the next steps, in order:

1. Open a new Claude Code session in the project folder. It starts in plan mode, which blocks file edits: press `Shift+Tab` to leave it, then run `/studio:setup-matt-pocock-skills` (choose GitHub Issues).
2. Run `/studio:grill-with-docs` to interview the idea into a shared design, then `/studio:to-intent` and `/studio:to-spec`. Merge the planning PR, then run `/studio:to-tickets`.
3. Once the first slice runs locally, run `/run-skill-generator` once. It records how to launch the app, so `/verify` can check user-facing changes before each PR.

A new session matters: it loads the project's own `CLAUDE.md`, `.claude/settings.json` and Boost/Expo tooling, which this session cannot see.
