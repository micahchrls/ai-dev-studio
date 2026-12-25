---
name: design
description: "Design a feature's screens before its spec: agree on the screens, build one clickable mockup (intent/<slug>/mockup.html), then write the choices down in intent/<slug>/design.md. Use after /studio:to-intent when a feature adds screens or noticeably changes one, or for a small change that redesigns a screen."
disable-model-invocation: true
---

# Design the screens

Settle layout, wording and flow while they are cheap to change: in a mockup the user can click, before the spec turns them into requirements.

This is the mock step of the Design stage in Anthropic's [AI-native SDLC playbook](https://academy.claude.com/courses/ai-native-sdlc-playbook/requirements-and-design): the mock is made from the accepted `intent.md`, and the build follows it.

| File in `intent/<slug>/` | What it holds |
|---|---|
| `mockup.html` | The approved mockup: what the screens look like and how they connect |
| `design.md` | The choices, the states and the exact wording, which a picture can't state |

**When to skip it:** the feature adds no screen and changes no layout (an API, a job, a rule behind an existing screen). Say so and point to `/studio:to-spec`.

**For a small change** that redesigns a screen, the folder is `intent/<issue>-<slug>/` and there is no spec: the acceptance criteria in its `plan.md` cite `design.md`.

This skill writes files, so plan mode must be off. Write no app code and don't commit.

## 1. Read before drawing

- `intent/<slug>/intent.md` in full, and any decisions file next to it. For a small change, read the GitHub issue instead. If a feature has no intent, tell the user to run `/studio:to-intent` first.
- `GLOSSARY.md`: its terms are the words on screen.
- The project's own design rules: `.claude/rules/`, `docs/adr/`, `CLAUDE.md`.
- In an existing app, the screens next to the new ones: their colors, type, spacing, components and navigation. The mockup must look like the same app.
- In a new app, ask the user for one or two apps, sites or objects whose look they like, and what they like about it. For an iPhone or Android app, start from the platform's standard layouts.

## 2. Agree on the screens

Show the user, in the chat:

1. Every screen, with a short name and the one thing a person does there.
2. How they move between the screens, starting from where they arrive.
3. The one or two parts with the most riding on them, where you will show two options. Everything else gets one standard layout.
4. The look, in a new app (an existing app already has one, so the mockup keeps it):
   - **Direction:** a named style or a real reference, and why it fits these people and this moment of use. "Clean and modern" names nothing.
   - **Colors:** 4 to 6 hex values, each with its job.
   - **Type:** the typeface, why this one, and 3 or 4 sizes. A phone's own typeface is a fine choice in a phone app.
   - **The one memorable thing,** taken from the subject itself. Everything around it stays quiet.

Then test the look: would it fit any other app just as well? If so, it is a default and not a choice. Change it and say what you changed.

**Stop here and wait for the user's OK.** If the intent leaves something open that changes a screen, ask it now. Don't add features the intent doesn't have.

Use these names everywhere from now on: in the mockup, `design.md`, the spec and the tickets.

## 3. Build the mockup

Write `intent/<slug>/mockup.html`:

- One file that loads nothing from the internet: styles, scripts and pictures inside it. It has to open from a fresh clone years from now.
- At the size it is used: phone width (375 px) for a phone or phone-first app. If desktop matters too, make it adapt.
- Clickable: every button and link that leads to another screen goes there. One that leads nowhere says "not part of this mockup".
- A bar outside the app's own frame to jump to any screen, state or option by name.
- For each screen, its states: empty (first use), loading, error, and far more content than expected. Leave out a state that can't happen.
- The two options side by side or behind a switch, labeled A and B.
- Real wording, not lorem ipsum. Made-up people and data only: the repo may be public.
- Text contrast of at least 4.5:1, touch targets of at least 44 px, and nothing that is told by color alone.

If a frontend design skill is available, use it for the look of a new app.

**Check it before showing it.** Open it in a browser and judge what you see, not what you meant to build:

1. Click through every path, and look at each screen at its size. Fix dead buttons, sideways scrolling and cut-off text.
2. Go through the look you agreed line by line, and find each choice on the screen. Stated design choices often never reach the result.
3. Squint at each screen. The main action and the most important content must stand out; related things sit together.
4. Look for the signs of a generic AI design below. Each one stays only if the agreed look or the user's own words ask for it.

If you have no browser, say that you haven't looked at it.

| Sign of a generic AI design | Do this instead |
|---|---|
| Everything in the same rounded card with the same soft shadow | Group with space, alignment and headings. A card is for one thing a person opens or acts on as a whole |
| Big numbers in boxes that nobody asked for | Show a number only if it changes what the person does next |
| One of the stock palettes: purple or indigo gradients; cream with a serif and terracotta; near-black with one neon accent | The colors you agreed, each doing its job |
| A typeface nobody chose | The typeface you agreed, at the agreed sizes |
| Everything the same size and weight, or everything centered | One main action per screen, and sizes that follow importance |
| An icon or emoji on every heading and list row | Icons where they are faster to read than the word |
| Small ALL-CAPS labels above headings, `A · B · C` strings, arrows at the end of buttons | Plain headings and verbs |
| Filler such as "Welcome back, Sarah!" or "Take control of your day" | What this screen knows and what to do next |
| Everything fades or slides in | Motion only to show what the person's action changed |
| Features, badges or statistics the intent doesn't have | Remove them |

Removing a sign is only half of it: without the agreed look, one default is replaced by the next.

## 4. Change it until the user approves

Open it for the user, or give them the path. Ask which options they choose and what feels wrong. Change the same file and check it again. Repeat until they say it is approved; only the user approves it.

If they would rather move things by hand or comment on the screens, the mockup can be made in [Claude Design](https://academy.claude.com/tutorials/using-claude-design-for-prototypes-and-ux) instead. Once it's approved, they export it as one web page (Share > Export) and it is saved as `mockup.html`, so the repo stays the source of truth.

## 5. Write it down

Remove the options that weren't chosen from `mockup.html`, then check it again as in step 3: this is the file the build follows, and removing parts can break it. Then write `intent/<slug>/design.md`:

<design-template>

# Design: <title>

From: `intent/<slug>/intent.md`. Mockup: `intent/<slug>/mockup.html`. Status: approved by <who>, YYYY-MM-DD.

## Screens and how they connect

A list or a Mermaid `flowchart`, starting from where a person arrives.

## <Screen name>

- **For:** the one thing a person does here.
- **Shows:** its content, most important first.
- **Actions:** each action and where it leads.
- **States:** empty, loading, error, very full: what each shows and says.

## Choices

| Part | Options | Chosen | Why |
|---|---|---|---|

## Exact wording

Messages, warnings, notifications and voice replies that must be said this way.

## Look

The agreed direction, colors with their jobs, typeface and sizes, and the one memorable thing, so the build and later features keep them. "Existing styles" if nothing is new.

## Left to the build

What the mockup doesn't settle, such as exact spacing or animation timing.

## Open questions

For the spec to answer or carry forward.

</design-template>

Keep it to what a reader can't see in the mockup. Where the two disagree, `design.md` is right: fix the mockup.

## 6. Hand over

Tell the user what was chosen, what is still open, and the next command:

- **Feature:** `/studio:to-spec`. It turns the design into requirements and commits both files in the planning PR.
- **Small change:** the ticket's `plan.md`, on its branch. Commit the design with it.

If building shows that the design was wrong, change `design.md` in the same PR and say so there.
