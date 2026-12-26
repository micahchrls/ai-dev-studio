# SDLC checklist (one page)

Use it for every project. It follows Anthropic's [AI-native SDLC playbook](https://academy.claude.com/courses/ai-native-sdlc-playbook/introduction): each change leaves a chain of files in `intent/<slug>/` (intent → design, if it has screens → spec → plan), and you approve each one.

Scale it to the work:
- **Spike:** phase 5 only.
- **Small change:** phases 4–7 and 9. Use a GitHub issue plus `intent/<issue>-<slug>/plan.md`.
- **Feature:** every phase.

**Watch it in the factory.** Every project's sessions open the studio factory by themselves (`/factory`, or ask Claude for it). It draws the project as an office. An intent, design or spec being written is a document in Product & Design, where a mockup opens with one click. Each issue is a box that moves through Intake, Planning, Engineering, Review, QA and Release; each running session is a minion with a letter (the manager and the staff are decoration). Click a department to see who did what, or a box to see the work in it. It needs phases 0 and 3–6 done as written below: the project on GitHub, an issue per piece of work, a branch named `<issue>-<slug>`, a committed plan and a PR. Work done outside them doesn't show.

You hold every role the playbook names (product owner, policy owner, tech lead, release manager), so every approval gate is yours.

| # | Phase | You (human) | Claude | Skill / tool | Done when this exists |
|---|---|---|---|---|---|
| 0 | **Start** | Name the app and its purpose | Scaffolds from the official starter plus the studio overlay | `/studio:new-project` | Repo on GitHub, CI, hooks, vault project note; the factory opens in its sessions |
| 1 | **Intent** | Explain the problem in your own words; correct the write-up | Interviews you, then writes it down | `/studio:grill-with-docs`, `/studio:to-intent` (leave plan mode first: phases 1–3 write files) | `intent/<slug>/intent.md` (draft) |
| 2 | **Spec + design** | When screens change: agree the list of screens; for a new app or a redesign, choose its look in Claude Design; click through the mockup and approve it, before the spec. Resolve every flagged concern; make the hard-to-reverse calls; merge the planning PR (= accept) | Builds one clickable mockup and writes down the choices. Writes numbered requirements (R1…), shows how each constraint is met, flags concerns, drafts ADRs | `/studio:design` (only when the feature adds or noticeably changes screens), `/studio:to-spec`, `/studio:domain-modeling`, `/studio:architecture` (when the spec changes the architecture; always for the first feature) | Merged PR `spec/<slug>` with `intent.md`, `design.md` and `mockup.html` (if it has screens), `spec.md`, ADRs, `docs/architecture.md` |
| 3 | **Tickets** | Check slice size and blocking order | Splits the spec into tracer-bullet slices; each requirement lands in one ticket | `/studio:to-tickets`, `gh issue` | One GitHub issue per slice, linked to the spec |
| 4 | **Plan** | Ask what the plan could break, its riskiest step, and the options it rejected; approve it | Reads the code in plan mode (the default) and proposes files, order, risks and tests, citing R-numbers | plan mode, superpowers `writing-plans` | Committed `plan-<issue>.md` (or `plan.md`) |
| 5 | **Build** | Stop drift (`Esc`, `/clear`); one build session at a time | In auto mode after the plan is approved: one failing test, pass, refactor; small commits; checks user-facing changes in the running app | superpowers `executing-plans`, `test-driven-development`; `/run-skill-generator` (once per project), `/verify`; test-guard and Stop hooks | Branch with tests, Conventional Commits, plan still matching |
| 6 | **Review** | Read every test diff (both ways, see the rules) and the auth and data paths; judge intent and risk | Fresh-context bug review, then a spec-and-plan compliance review | `/code-review`, `studio:spec-reviewer` agent | PR with evidence and merge risk filled in, findings resolved |
| 7 | **CI** | Keep CI fast; required checks on | Fixes red builds | GitHub Actions (studio CI template) | Green run |
| 8 | **Security** | Own secrets and risk calls | Runs a security review and writes the result in the PR | `/security-review`, CI `audit` job, Dependabot, CodeQL (public repos; it can't read PHP), gitleaks (private repos) | No open high findings |
| 9 | **Release** | Approve the merge and the deploy; push `main` yourself | Writes release notes; verifies before claiming done | `/verify`, superpowers `verification-before-completion`, `finishing-a-development-branch`; `/studio:architecture` after a feature's last ticket (refreshes the artifact) | Merged PR, tagged release, architecture artifact current |
| 10 | **Monitor** | Triage: fix now, schedule or dismiss | Investigates. A small fix becomes an issue plus a regression test; anything bigger becomes an `intent.md` | Sentry (free), UptimeRobot (free), `/studio:to-intent` | Alert → issue or intent → fix PR |
| 11 | **Retro** (weekly, 15 min) | Decide one process change | Summarises merged PRs, incidents, repeated mistakes and plan drift | Vault Lesson note | A check (type, lint or CI), a test, a `CLAUDE.md` line, a hook, or an ADR |

## Rules that never bend

- The repo is the source of truth for what was asked and decided: `intent/<slug>/`. Issues and PRs link to it. The same holds for the architecture: `docs/architecture.md` is the truth, the artifact is its view.
- A test that looks wrong is reported, never edited to pass. A hook asks you before Claude's edit tools change a test that already exists on `main`. It can't see edits made through shell commands, so reading every test diff in review stays the backstop.
- Judge a changed test two ways: break the behaviour and it must fail; change only the internals and it must still pass. A test that doesn't is reported too.
- Nothing is "done" until tests, type-check and lint have run and their output was read. The Stop hook enforces type-check and lint on uncommitted code.
- A mistake Claude makes twice gets a type, lint or CI check if one can catch it cheaply, otherwise a test, otherwise a line in the project `CLAUDE.md`. Show the check fails on the real mistake. Hooks are only for rules that must hold every time.
- Measure, don't trust the feeling: note lead time and CI failures in the retro (developers misjudge AI speed-ups; METR 2025).
- Portfolio: when a project ships, write its case study from the vault Portfolio template.

## iPhone apps: what changes

Checked against Apple's pages in December 2026. Check them again before a release.

- **App Store rules, twice:** `/studio:app-store-check` on the spec (phase 2, before the planning PR) and on the whole app (phase 9, before each release). It reads Apple's current pages and reports blockers first; it changes nothing.
- **Verify on a real iPhone.** The simulator can't prove Siri, Lock Screen or signing behaviour. With a free Apple ID an installed app [stops working after 7 days](https://developer.apple.com/support/compare-memberships/); press Run again.
- **Before the first beta:** you join the [Apple Developer Program](https://developer.apple.com/programs/whats-included/) (99 USD a year) and accept its agreements. Claude never holds signing keys or your Apple ID.
- **Beta (phase 9):** upload to App Store Connect, then [TestFlight](https://developer.apple.com/testflight/): up to 100 people on your own team, or up to 10,000 outside testers once the first build passes review.
- **Release (phase 9):** instead of a deploy, you submit to App Review. Have ready: a [privacy policy link](https://developer.apple.com/app-store/review/guidelines/) in the listing and in the app, the [privacy answers](https://developer.apple.com/app-store/app-privacy-details/), screenshots, and in-app account deletion if the app has accounts. Health and fitness data has extra rules (guideline 5.1.3).
- **Undo is slow.** Phones keep the version they installed, and a fix goes through review again. Treat every release as hard to roll back.
- **Monitor (phase 10):** crash reports in Xcode's Organizer and App Store Connect replace UptimeRobot, unless the app has a server.
