---
name: to-intent
description: "Write the current conversation up as intent/<slug>/intent.md: what is wanted, why, and under which constraints. No interview, just synthesis. Use after /studio:grill-with-docs, or when a ticket, alert or bug report needs to enter the studio workflow as a feature."
disable-model-invocation: true
---

# To intent

Turn what has already been discussed into an `intent.md`, the first file of a feature's chain (`intent.md` → `design.md` when it has screens → `spec.md` → one plan per ticket). Do NOT interview the user; synthesize what you already know. If the problem, the users or the constraints are still unclear, say which, and suggest `/studio:grill-with-docs` first.

The format follows Anthropic's AI-native SDLC playbook (Stage 1, "Capture as intent.md").

## Process

1. Pick a short kebab-case slug for the feature (for example `claim-status`). The folder is `intent/<slug>/` at the repo root. If it already exists, update that `intent.md` instead of starting another.
2. Write `intent/<slug>/intent.md` from the template below, in the user's own terms. Use the glossary's words (`GLOSSARY.md`) and respect the ADRs in `docs/adr/`.
3. Show it to the user and correct anything you misunderstood. The user approves it; you don't.
4. Don't commit yet. If the feature adds screens or noticeably changes one, the next command is `/studio:design`; otherwise it is `/studio:to-spec`. Everything in the folder goes to `main` together in one planning PR (branch `spec/<slug>`), which the user merges to accept it.

For a monitoring alert or a bug that is bigger than one small change, set `Author:` to the source (for example `Sentry alert 4521`) and put the evidence under Problem.

<intent-template>

# Intent: <one line, from the user's point of view>

Author: <who asked, or the alert/ticket it came from>. Date: <YYYY-MM-DD>. Status: draft.

## Problem

What someone cannot do today, who is affected, and how we know (numbers or evidence if any).

## Proposed outcome

What better looks like, from the user's point of view. No implementation.

## Affected users and systems

## Constraints

Rules the solution must keep (security, data, existing auth, performance limits, ADRs it must respect).

## Out of scope

## Open questions

</intent-template>

Keep it under a page. Leave a section empty rather than guessing; an empty Open questions section is fine only if there really are none.
