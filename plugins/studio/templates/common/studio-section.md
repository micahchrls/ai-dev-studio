
## Studio workflow

- Work happens on a branch per ticket (`<issue-number>-<slug>`), never directly on `main`. Open a PR; CI must be green before merge.
- Tickets live in GitHub Issues. Specs: `/studio:to-spec`; tickets: `/studio:to-tickets`.
- One failing test first, then the smallest change that passes it. If a test looks wrong, stop and tell the user instead of editing it to pass.
- A good test fails when the behaviour breaks and still passes when only the internals change. Report a test that doesn't.
- Run the test, type-check and lint commands above before saying a task is done. For user-facing changes, also run `/verify` on the running app before the PR.
- Code-level decisions go in `docs/adr/` (format from `/studio:domain-modeling`); domain terms go in `GLOSSARY.md`.
- A mistake made twice gets a type, lint or CI check if one can catch it cheaply, otherwise a test, otherwise a line under Gotchas. Show the check fails on the real mistake. Hooks are only for rules that must hold every time. Keep this file under 200 lines; never describe architecture Claude can read from the code.

## Gotchas

- (none yet)
