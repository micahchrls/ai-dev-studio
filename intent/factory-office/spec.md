# Spec: the factory becomes an AI-native office

Date: 2026-12-23. Status: accepted (the choices below were made one by one with the owner).
Builds on vault ADR studio-0014. Plugin at the start: 0.11.0.

## Problem

The factory (`/factory`) shows tickets as crates and Claude Code sessions as minions. The owner wants it to feel like a place people work in: an office with departments, more minions around, a manager who walks round and checks in, and short conversations. They also want to click a box or a PR and see what is being worked on right now.

## Outcome

Looking at the factory for ten seconds tells you where every piece of work is and who is on it, and it is pleasant to leave open all day. Clicking a box answers "what are they doing in there?" without opening GitHub.

## Decided with the owner

| Question | Decision |
|---|---|
| Extra minions | Staff and a manager are allowed, but must look clearly different from real sessions |
| Conversations | Mostly true facts about the project, now and then small talk |
| Preview | The work itself, live |
| Departments | The whole AI-native process, with a Product department in front |
| Where it shows | Unchanged: in the chat with `/factory`, and by itself in a pane in project sessions |

## Requirements

**R1. Departments.** The scene is an office laid out as departments, in the order work flows, with the moving belt still carrying boxes between them.

| Department | Was | Holds |
|---|---|---|
| Product | new | Intents and specs being written: `intent/<slug>/intent.md` without a merged `spec.md`, and open planning PRs (`spec/<slug>`) |
| Intake | Queue | Open tickets nobody has started |
| Planning | Plan | Tickets with a branch, before code |
| Engineering | Build | Tickets being coded |
| Review | Review | Tickets with an open PR |
| QA | CI | Tickets whose checks fail |
| Release | Shipped | Shipped tickets |
| Lounge | Break room | Sessions with no ticket in hand |

Done when: each has a readable sign with its count, a document in Product looks different from a ticket's box, and when a planning PR merges its document leaves on the belt. The ids in the code may stay as they are; every label a person or Claude reads changes, `/factory`'s text included.

**R2. An office that is still a factory.** Desks, glass partitions, meeting table, whiteboards, printer, plants and lamps, while the belt, boxes and flow stay the backbone. The minions keep what the owner asked for: Engineering codes at a desk with a coffee and sips it. Done when: someone who has never seen it would call it an office, and can still follow a box from left to right through the process.

**R3. Staff and a manager.** One manager with a tie and a clipboard, and at most five staff.
- They have no letter badge, no hard hat and no name, and wear something no session wears. A one-line legend says that lettered minions are real sessions.
- The counts, lamps, `Needs you` line and lists never include them.
- The manager walks a loop of the departments and stops at each one that holds work, first at a session that needs the owner. The route comes from the floor, so it changes only when the work does.

Done when: with every session asleep, nothing in the picture suggests that work is happening on a ticket.

**R4. Conversations.** Speech bubbles: two or three short lines, taking turns, while the manager is at a stop or two staff meet.
- Facts come from what the factory already reads: "How's #58?" / "Checks are running." / "Waiting for a yes from the boss." for a permission prompt, "#60 shipped today!", "Reading the plan first." for Planning.
- At most one exchange in four is small talk ("Coffee?" / "Always.").
- Nothing false: every line about a ticket, PR or session is true when it is drawn, and a line about something finished says so. No Claude usage: lines are chosen by rules.
- No more than two bubbles at once, and none over a sign, a badge or the `!` of a waiting session. Readable in a 500 px wide chat.

**R5. Click a box to see the work.** Clicking a box, or its row under the scene, opens a preview below the scene. Clicking a department still tells its story, as now. The preview shows, in this order, leaving out what does not exist:
1. Title, department and PR state.
2. What it is for: the first lines of the issue's Problem or its first section.
3. Progress: ticked acceptance criteria in its plan (`- [x]`), else the session's own to-do steps, as a bar with numbers.
4. Now: the session's current step and latest action.
5. Files changed against the branch its PR builds on, or `main` without one (decided 2026-12-24: a stacked PR shows only its own work), uncommitted ones included, with lines added and removed: the eight largest, then "and n more".
6. The latest change: a short piece of the newest file's diff, 12 lines at most, coloured.
7. The last three commits, and each check by name with its result.
8. Links: PR, issue, and the button that opens the session.

It updates while it is open, within 10 seconds, and is read only while open. Done when: an owner can say what changed last without leaving the chat.

**R6. Never show secrets.** The latest change skips `.env*`, keys, certificates, credentials, lock files, generated and binary files, and anything git ignores, and masks values that look like tokens. For a skipped file it says only that it changed. Nothing is uploaded or written.

**R7. Boxes are in the right place.** An open ticket whose PR is merged, with nothing new on its branch, belongs in Release as "merged, issue still open". Today it falls back to Planning.

**R8. What must keep working.** Opening by itself in project sessions and staying closed when closed; `/factory [project]`; asking for it in words (`show_factory`); the phase line; department stories with reports and times; `Needs you`; reduced motion; light and dark; the text version in a terminal; the "not on GitHub" message.

## Constraints from the app (learned the hard way; check against them, not against a browser alone)

- A picture is an `Svg` **without** `isInteractive`: an image that fits its slot. With it, it is a 150 px tall frame that crops. No scripts, links, hover or tooltips inside. CSS animation works. Anything that rotates or scales needs `transform-box:fill-box` with a `transform-origin`.
- Clicking means a `Button` with `plain` around an `Svg`: it is drawn with no gap or padding, so the scene is cut into tiles by `viewBox` that join exactly. A button cannot hold another button.
- For boxes there are two ways, best first. Either cut the tiles finer round them, or lay transparent buttons over the scene. Prove the choice in the preview tool and in the engine's tests. If neither is sound, a row of ticket buttons right under the scene is enough for R5.
- A chat row holds at most 262,144 characters, 2,000 nodes and 32 levels, all tiles together; one `Svg` 131,072. The most crowded case is near 208,000 now. Keep it under 235,000: share repeated parts (`part()`), and let a tile hold only what it shows.
- A new `source` restarts that picture's animations. Tiles carry one shared mark so they restart together. So the drawing must depend only on facts that rarely change: never on the time, the current step or randomness. Text under the scene may change freely.
- Buttons, atoms and helpers: functions that take `$` are plain declarations; one hooks module per plugin (`hooks/stage.tsx`), everything else imported; `$.state` values are declared in `types/index.d.ts` with a shape tag that changes when their fields do.
- Reading is paced: session records every 2 s, git and notes every 10 s, GitHub every 60 s, a third of that for the small corner view. Keep it.
- Every session on this Mac loads the plugin straight from `plugins/studio`. A broken file there breaks them all at their next start.

## Where things are

| | |
|---|---|
| `hooks/factory-draw.ts` | The scene, tiles and styles. Pure |
| `hooks/factory-logic.ts` | Which box is where, sessions, reports. Pure |
| `hooks/factory.ts` | Reads git, GitHub, session records and notes |
| `hooks/factory-view.tsx` | Buttons, the panel under the scene, the terminal version |
| `hooks/stage.tsx` | The only module with hooks: commands, tool, panes, timing |
| `hooks/session_notes.py` | A session's to-do list, latest action and reports, from its transcript |
| `.claude/factory-tools/check.sh [folder]` | Every check, on the engines inside the desktop app (local, not in git) |
| `.claude/factory-tools/preview.mjs` | A picture of the factory as the app lays it out: `real`, `busy` or your own floor; `--place`, `--dark`, `--width`, `--ms`, `--crop` |
| `.claude/backups/studio-0.11.0-before-office.tgz` | The plugin before this work |

## Not included

Rotating 3D, sound, opening the running app from the preview, writing to GitHub from the factory, anything that uses Claude to write lines, and changes to projects.

## Open risks

- Too much movement tires the eye. If in doubt, fewer staff and fewer bubbles.
- Session records and transcripts are undocumented formats. What can't be read is left out and said, as now.
