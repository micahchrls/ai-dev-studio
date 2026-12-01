## What and why

Closes #

<!-- One or two sentences: the behaviour this PR makes work, from the user's point of view. -->

## Evidence

<!-- The same check twice: a test run, output or screenshot. For user-facing changes, show the running app (`/verify`). -->

- **Before:**
- **After:**

## Merge risk

- **Undo:** easy / hard <!-- Hard: data migrations, deletions, anything other people already depend on. -->
- **Could break:** <!-- And the one fact that makes it safe, with how you checked it. -->
- **Roll back by:**

## How it was built

- [ ] Started from a failing test
- [ ] AI-assisted: Claude Code (note anything notable: plan changes, review findings fixed)

## Checks

- [ ] Tests, type-check and lint pass locally and in CI
- [ ] I read every changed test: breaking the behaviour fails it, changing only the internals doesn't
- [ ] No secrets, `.env` values or personal data in the diff
- [ ] ADR added in `docs/adr/` if this makes a hard-to-reverse decision
