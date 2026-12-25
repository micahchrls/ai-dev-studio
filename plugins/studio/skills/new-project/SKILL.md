---
name: new-project
description: Scaffold a new studio project from an official starter (Laravel, Next.js, Expo or Xcode), apply the studio overlay, create its vault note and hand off to discovery. Use when the user wants to start a new app.
disable-model-invocation: true
---

# New studio project

Scaffold one app under the studio's `projects/` folder using the official starter for its stack, then layer the studio workflow on top. Do not invent a custom generator: the starters own the app code, this skill only orchestrates.

Studio root: `$STUDIO_HOME` if set, otherwise `~/ai-dev-studio`. Projects go in `<studio root>/projects/<name>/`; the vault is `<studio root>/vault/`.

## 1. Ask (one question at a time, recommended answer first)

1. **Name**: kebab-case, becomes the folder and repo name.
2. **Stack**: `laravel` (default: Laravel + Inertia + React/TS + Pest + PostgreSQL + Boost), `nextjs` (the TypeScript flagship), `expo` (mobile client, usually of a Laravel API) or `swift` (native iPhone app, when Apple-only features such as App Intents or on-device AI are the point; vault ADR studio-0016).
3. **Purpose**: one sentence, from the user's point of view.

If the user passed these as arguments ($ARGUMENTS), skip the questions you already have answers to.

## 2. Check prerequisites

Run these and stop with a clear message if one fails:

- `<studio root>/projects/<name>` must not exist.
- `gh auth status` (needed for GitHub Issues later; if not signed in, tell the user to run `gh auth login` themselves and continue).
- Stack tools: `laravel --version` and `composer --version` (laravel); `node --version` and `npm --version` (nextjs, expo); `xcodebuild -version` (swift). If that says it needs Xcode, the user installs it from the Mac App Store, opens it once, then runs `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` themselves.
- **laravel only: PostgreSQL.** Check that a server is reachable (`pg_isready`, or a running Docker container). If none is, ask the user: start one (for example `docker run -d --name pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17`, or Laravel Herd/DBngin), or scaffold with `--database=sqlite` now and switch later. Tests use SQLite in memory either way, so CI doesn't need Postgres.

## 3. Run the official starter

Starter flags drift between versions. Before running, check the current flags with `--help` and adjust if any flag below no longer exists.

- **laravel**: `laravel new <name> --react --pest --database=pgsql --boost --npm --git --no-interaction` (run inside `projects/`).
- **nextjs**: `npx create-next-app@latest <name> --ts --eslint --tailwind --app --src-dir --use-npm --yes`.
- **expo**: `npx create-expo-app@latest <name>`.
- **swift**: Apple has no command-line starter, so the user creates the app in Xcode. Give them these steps and wait:
  1. File > New > Project > iOS > App.
  2. Product Name: the app's name in PascalCase, letters and digits only (`rep-log` becomes `RepLog`). Interface: SwiftUI. Language: Swift. Testing System: Swift Testing with XCTest UI Tests. Storage: None, unless they already chose one.
  3. Organization Identifier: reverse-DNS, such as `com.theirname`. It becomes part of the bundle ID, which can't change once the app is on the App Store.
  4. Save it in `<studio root>/projects/`, with "Create Git repository" off. Then close the project.

  Then rename the folder: `mv projects/<ProductName> projects/<name>`. Reopen it in Xcode and set Minimum Deployments to the oldest iOS the app's features need: Xcode's default is the newest.

## 4. Apply the studio overlay

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/apply-overlay.sh" <stack> "<studio root>/projects/<name>" "<name>" "<purpose>"
```

It never overwrites: it appends the studio sections to an existing `CLAUDE.md`, merges `.env` deny rules, the plan-mode default and two hooks (test guard, Stop checks) into `.claude/settings.json`, copies their scripts into `.claude/hooks/`, and adds the PR template, Dependabot config and CI workflow only where missing. Show the user its output.

**swift only:** in `.github/workflows/ci.yml`, set the Xcode version in `DEVELOPER_DIR` to the one `xcodebuild -version` shows, if the runner image has it. Run `scripts/ios.sh format` once, because Xcode's template doesn't match the lint rules exactly. Then check that `scripts/ios.sh lint`, `build` and `test` pass before the first commit.

Then trim `CLAUDE.md`: if the starter generated long guidelines (Laravel Boost does), keep them but make sure the file stays readable and under about 200 lines of project-specific content.

## 5. Git

- If the starter did not initialise git, run `git init -b main`.
- Make one local commit: `chore: scaffold <name> from <starter> with studio overlay`.
- **Ask before publishing.** Creating the GitHub repo is the user's call: offer `gh repo create <name> --public --source . --remote origin` and only run it on an explicit yes. Right after it is created, add the label the planning skills apply: `gh label create ready-for-agent --description "Spec or ticket ready for an agent" --color 0E8A16`. Pushing `main` is the user's action (the studio git guard blocks pushes to `main`), so give them the exact command instead: `git push -u origin main`. If they'd rather not publish yet, say that the tickets, CI and the factory start working once the project is on GitHub (`--private` works too).

## 6. Vault note

Create `<studio root>/vault/<Name>.md` from `vault/Templates/Project.md`: fill `status: active`, `start` (today, YYYY-MM-DD), `stack`, `repo` (the GitHub URL, if created) and the Goal from the purpose. Append a line to today's daily log (`vault/Daily/YYYY-MM-DD.md`, created from `Templates/Daily log.md` if missing): `Started [[<Name>]] (<stack>).`

## 7. Hand off to discovery

Tell the user what was created (folder, overlay output, vault note, repo URL or the command to create it) and the next steps, in order:

1. Open a new Claude Code session in the project folder. It starts in plan mode, which blocks file edits: press `Shift+Tab` to leave it, then run `/studio:setup-matt-pocock-skills` (choose GitHub Issues).
2. Run `/studio:grill-with-docs` to interview the idea into a shared design, then `/studio:to-intent`, `/studio:to-spec` and `/studio:architecture` (the first feature sets out the architecture). Merge the planning PR, then run `/studio:to-tickets`. Open the project's sessions in `projects/<app>/` so its hooks apply.
   - **The factory** opens by itself in those sessions: a small live picture of the project beside the chat, or `/factory` for the full one. It is empty until `/studio:to-tickets` files the first issues; each one is then a crate that moves as its branch, plan and PR appear.
3. Once the first slice runs locally, run `/run-skill-generator` once. It records how to launch the app, so `/verify` can check user-facing changes before each PR.

A new session matters: it loads the project's own `CLAUDE.md`, `.claude/settings.json` and Boost/Expo tooling, which this session cannot see.
