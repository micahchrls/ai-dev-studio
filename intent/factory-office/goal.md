/goal Turn the studio factory into an AI-native office, as specified in intent/factory-office/spec.md (R1 to R8), until the DONE list is proven in this conversation.

READ FIRST: intent/factory-office/spec.md in full, CLAUDE.md, the Factory row of plugins/studio/README.md, and hooks/factory*.ts*, hooks/stage.tsx and hooks/factory.test.tsx in plugins/studio. Load the plugin-authoring skill for the plugin API. The spec's choices are mine and settled: don't ask about them again.

HOW TO WORK
1. Copy plugins/studio to .claude/factory-work/studio and work only there. Every session on this Mac loads plugins/studio live.
2. Build in this order, one step at a time: R7 and R5 with R6 (click a box, see the work), R1 (departments), R2 (office look), R3 (staff and manager), R4 (conversations).
3. Per step: write a failing test, show it fail, make it pass. Then run `.claude/factory-tools/check.sh .claude/factory-work/studio`, and draw it with `.claude/factory-tools/preview.mjs --plugin .claude/factory-work/studio`, both `real` and `busy`, light and dark, 500 and 900 wide. Open every picture, say what is wrong with it, fix it, draw it again.
4. When a step is green and looks right, copy it over plugins/studio, run check.sh there, and send me one picture of it.
5. For each new rule, break the code on purpose once and show that a test fails.

RULES
- Don't commit, push, switch branches or stash. I'm not ready to commit.
- Change only plugins/studio, intent/factory-office, docs/sdlc-checklist.md, README.md, CLAUDE.md, .claude/factory-work and the vault. Never touch projects/ or vault/.obsidian/. Read vault/CLAUDE.md before writing there.
- You may change an existing test only where R1 to R5 change what it expects. List each one: its name, old, new, and which requirement. Never weaken one to make it pass. If another test fails, the code is wrong.
- Staff and the manager must never be mistaken for real sessions, and no line they say may be false.
- Never show secrets (R6). Read only; upload nothing. No new packages. No Claude calls from the plugin.
- Under 235,000 characters of pictures in the most crowded case, and no slower reading than now.
- Simple first: the smallest change that meets the requirement. If something looks busy or childish, take it out.
- Run independent checks at the same time, but never skip one.

DONE when this conversation shows all of these:
1. A table of R1 to R8: each "Done when" with its proof, a test name or what you saw in a named picture.
2. The full output of check.sh on plugins/studio: every engine 0 failures, type-check clean, guards OK.
3. For each step, the broken-on-purpose run with the failing test's name.
4. The list of existing tests you changed, or "none".
5. The largest picture size in characters, from a test, under 235,000.
6. `/factory` run with the desktop app's own engine in a real project, with its text output.
7. Final pictures sent to me: `real` and `busy`, light and dark, one box's preview open, and three moments of the manager's walk with a conversation.
8. plugins/studio at version 0.12.0, its README updated, and a vault ADR studio-0015 that records the office, the staff rule and the preview, linked from "AI dev studio".
9. A last message: what changed, how to see it (`/reload-plugins`, then `/factory`), what you could not check inside the app, and anything I must decide.

STOP EARLY, and say BLOCKED with the reason, only if a rule above would have to be broken or the same failure remains after three different fixes. Finish all other work first.
