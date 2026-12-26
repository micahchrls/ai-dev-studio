---
name: to-spec
description: "Turn intent/<slug>/intent.md and the current conversation into intent/<slug>/spec.md, with numbered requirements and flagged concerns, and open the planning PR: no interview, just synthesis of what you've already discussed."
disable-model-invocation: true
---

This skill takes the feature's `intent.md`, the current conversation context and codebase understanding and produces a spec. Do NOT interview the user; just synthesize what you already know.

The spec lives in the repo, next to the intent it answers: `intent/<slug>/spec.md`. The repo is the source of truth; GitHub issues only link to it. If there is no `intent/<slug>/intent.md` yet, tell the user to run `/studio:to-intent` first.

## Process

0. Read `intent/<slug>/intent.md` in full. Every constraint and open question in it must be answered or carried forward in the spec.

0b. Read `design.md` and `mockup.html` next to it, if they exist. Every screen, state, chosen option and exact wording in them becomes part of a requirement, under the same screen names. The design is approved: don't redesign it here; a clash with the intent is an area of concern. If the feature adds screens or noticeably changes one and there is no `design.md`, stop and tell the user to run `/studio:design` first, unless they say to go on without a design.

1. Explore the repo to understand the current state of the codebase, if you haven't already. Use the project's domain glossary vocabulary throughout the spec, and respect any ADRs in the area you're touching.

2. Sketch out the seams at which you're going to test the feature. Existing seams should be preferred to new ones. Use the highest seam possible. If new seams are needed, propose them at the highest point you can. The fewer seams across the codebase, the better - the ideal number is one.

Check with the user that these seams match their expectations.

3. Write the spec to `intent/<slug>/spec.md` using the template below. Number the requirements R1, R2, … so plans, tests and reviews can cite them.

4. Flag areas of concern instead of resolving them silently: anywhere the intent, an ADR, `CLAUDE.md` or the glossary contradict each other, a constraint you cannot meet, or a risk nobody has checked. Give each concern a proposed resolution. The user resolves every concern before the spec is accepted.

4b. Fill the spec's Architecture impact section. If the feature adds or changes a container, an outside service, a main data entity or a key flow, tell the user to run `/studio:architecture` before the planning PR, so `docs/architecture.md` changes in the same PR. In a new project, the first feature always does.

5. Show the spec to the user. Once they're happy, commit `intent.md`, `design.md` and `mockup.html` (if any), `spec.md`, `docs/architecture.md` with `docs/architecture/` (if changed) and any ADR or `GLOSSARY.md` changes on a branch `spec/<slug>`, then ask before pushing it and opening a PR titled `spec: <title>`. The user merging that PR is the acceptance; `/studio:to-tickets` runs from `main` after it.

<spec-template>

# Spec: <title>

From: `intent/<slug>/intent.md`. Design: `intent/<slug>/design.md` (or "no screens"). Status: ready for review.

## Problem Statement

The problem that the user is facing, from the user's perspective.

## Solution

The solution to the problem, from the user's perspective.

## Requirements

A LONG, numbered list covering every behaviour of the feature. Each requirement is a user story with an observable result:

R1. As an <actor>, I want a <feature>, so that <benefit>. Done when: <what a test or a person can observe>.

<requirement-example>
R1. As a mobile bank customer, I want to see the balance on my accounts, so that I can make better informed decisions about my spending. Done when: the accounts screen shows each account's balance as of the last sync.
</requirement-example>

## Implementation Decisions

A list of implementation decisions that were made. This can include:

- The modules that will be built/modified
- The interfaces of those modules that will be modified
- Technical clarifications from the developer
- Architectural decisions
- Schema changes
- API contracts
- Specific interactions

Do NOT include specific file paths or code snippets. They may end up being outdated very quickly.

Exception: if a prototype produced a snippet that encodes a decision more precisely than prose can (state machine, reducer, schema, type shape), inline it within the relevant decision and note briefly that it came from a prototype. Trim to the decision-rich parts, not a working demo, just the important bits.

## Testing Decisions

A list of testing decisions that were made. Include:

- A description of what makes a good test (only test external behavior, not implementation details)
- Which modules will be tested
- Prior art for the tests (i.e. similar types of tests in the codebase)

## How each constraint in the intent is met

| Constraint | Met by |
| :--- | :--- |

## Out of Scope

A description of the things that are out of scope for this spec.

## Architecture impact

New or changed containers, outside services, main data entities or key flows. "None" if there are none.

## Open questions from the intent

Each one answered, or carried forward as an area of concern.

## Areas of concern

Numbered. What clashes or is unverified, the proposed resolution, and who decides (usually the user).

## Further Notes

Any further notes about the feature.

</spec-template>
