
## Studio workflow

- Every change has a folder `intent/<slug>/` at the repo root, the source of truth for what was asked and decided. GitHub issues only link to it.
  - Feature: `intent.md` (`/studio:to-intent`), `design.md` with `mockup.html` when it adds or noticeably changes screens (`/studio:design`), and `spec.md` (`/studio:to-spec`) merge together in a planning PR; then one `plan-<issue>.md` per ticket.
  - Small change: `intent/<issue>-<slug>/plan.md` with the acceptance criteria at its top.
  - Spike: no folder.
- superpowers skills save specs and plans in that folder, never in `docs/superpowers/`.
- Sessions start in plan mode, which blocks file edits. Leave it (`Shift+Tab`) before `/studio:grill-with-docs`, `/studio:to-intent`, `/studio:design`, `/studio:to-spec`, `/studio:architecture` or `/studio:to-tickets`: they write files. A plan names the files that change, the order, the risks, and the tests that prove it, citing the spec's R-numbers. Commit the approved plan on the ticket branch; if the work departs from it, update the plan in the same commit.
- Work happens on a branch per ticket (`<issue-number>-<slug>`), never directly on `main`. The studio factory (`/factory`) follows the project by its issues, these branch names, plan files and PRs: work without them doesn't show, so file the issue first. Open a PR; CI must be green before merge.
- One failing test first, then the smallest change that passes it. If a test looks wrong, stop and tell the user instead of editing it to pass. A hook asks before Claude's edit tools change a test that already exists on `main`; it can't see shell edits, so the PR's test-diff check is the backstop.
- A good test fails when the behaviour breaks and still passes when only the internals change. Report a test that doesn't.
- Before reporting a task done, run every check under "Verifying your work" and paste the output. A Stop hook runs type-check and lint on uncommitted code. For user-facing changes, also run `/verify` on the running app and compare it with the approved `mockup.html`, if there is one.
- Before the PR: `/code-review`, then for features the `studio:spec-reviewer` agent against the spec and plan.
- The architecture lives in `docs/architecture.md` (`/studio:architecture`, C4 context and containers, data model, key flows), with an interactive artifact generated from it. Update it in the PR that changes the architecture; refresh the artifact after a feature's last ticket merges. It's for people: don't load it into this file.
- Code-level decisions go in `docs/adr/` (format from `/studio:domain-modeling`); domain terms go in `GLOSSARY.md`.
- A mistake made twice gets a type, lint or CI check if one can catch it cheaply, otherwise a test, otherwise a line under Gotchas. Show the check fails on the real mistake. Hooks are only for rules that must hold every time. Keep this file under 200 lines; never describe architecture Claude can read from the code.

## Gotchas

- (none yet)
