## What and why

Closes #
Spec and plan: `intent/<slug>/` <!-- Requirements covered: R1, R2. Delete for a spike. -->

<!-- One or two sentences: the behaviour this PR makes work, from the user's point of view. -->

## Evidence

<!-- The same check twice: a test run, output or screenshot. For user-facing changes, show the running app (`/verify`), beside `mockup.html` if there is one. -->

- **Before:**
- **After:**

## Merge risk

- **Undo:** easy / hard <!-- Hard: data migrations, deletions, anything other people already depend on. -->
- **Could break:** <!-- And the one fact that makes it safe, with how you checked it. -->
- **Roll back by:**

## How it was built

- [ ] Started from a failing test
- [ ] The diff matches the committed plan (or the plan was updated in the same commit)
- [ ] AI-assisted: Claude Code (note anything notable: plan changes, `/code-review` and `spec-reviewer` findings fixed)

## Checks

- [ ] Tests, type-check and lint pass locally and in CI
- [ ] I read every changed test: breaking the behaviour fails it, changing only the internals doesn't
- [ ] No secrets, `.env` values or personal data in the diff
- [ ] `/security-review` run on this branch. Result: <!-- Nothing found, or what was found and fixed. Docs only: say so. -->
- [ ] ADR added in `docs/adr/` if this makes a hard-to-reverse decision
- [ ] Architecture changed (container, outside service, main entity, key flow)? `docs/architecture.md` updated in this PR
