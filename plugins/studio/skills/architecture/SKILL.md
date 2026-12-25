---
name: architecture
description: "Write or update the project's architecture doc (docs/architecture.md, C4 context and containers, data model, key flows, deployment, Mermaid) from the code, ADRs and specs, then publish or refresh its interactive artifact page. Use when a planning PR changes the architecture, after a feature's last ticket merges, or when the user asks for an architecture overview."
disable-model-invocation: true
---

# Architecture doc and artifact

Keep one architecture document per project and one interactive page that shows it.

- **`docs/architecture.md` is the source of truth** (studio ADR 0011: the repo is the truth). It uses Mermaid, which GitHub renders, and is reviewed in PRs.
- **The artifact is a view** generated from that file, for you and anyone you share it with. It starts private.
- **This doc is for people, not for Claude.** Never import it into `CLAUDE.md`: Claude reads the code itself.

Structure follows the [C4 model](https://c4model.com/): levels 1 and 2, plus supporting views. Skip C4 level 4 (code); the C4 site doesn't recommend it for long-lived docs. Draw level 3 (components) for the single most complex container only, and only when it helps.

## 1. Read before writing

- The existing `docs/architecture.md`, if any. Keep its artifact line (see the template) so the same page is updated.
- The ADRs in `docs/adr/`, `GLOSSARY.md`, and every `intent/*/spec.md`. When run for a planning PR, read the new spec closely.
- The code that defines the shape of the system:
  - manifests: `composer.json`, `package.json`, `app.json`;
  - routes and API entry points;
  - models and migrations or schema;
  - queues, jobs, scheduled tasks, external API clients;
  - CI and deploy config;
  - `.env.example`: key **names** only, never values.

Write only what the code, an ADR or an accepted spec shows. Something a spec plans that isn't built yet is marked `(planned)`. If you can't tell whether a part exists, say so in the doc instead of guessing.

## 2. Write `docs/architecture.md`

Use the template below. Use the glossary's terms.

**Diagrams:**
- Use Mermaid `flowchart` for context and containers. C4-specific Mermaid syntax is experimental.
- Use `erDiagram` for the data model and `sequenceDiagram` for flows.
- Label every arrow with what moves ("reads claims", "POST /orders", "enqueues"). An unlabeled arrow says nothing.

Keep the file under about 200 lines; link to ADRs rather than repeating them.

<architecture-template>

# <Project> architecture

Artifact: <URL> (slug `<slug>`, last published YYYY-MM-DD from commit `<sha>`). <!-- "not published yet" until the first publish -->
Updated: YYYY-MM-DD. Parts marked (planned) come from an accepted spec and aren't built yet.

## Purpose

One or two sentences: who uses it and for what.

## 1. System context

Who uses the system and which outside systems it talks to.

```mermaid
flowchart LR
  user([Customer]) -- "uses, browser" --> app[<Project>]
  app -- "sends email" --> mail[(Mail provider)]
```

## 2. Containers

Each deployable or runnable part: tech, what it owns, how they talk.

```mermaid
flowchart LR
  web[Web app: Laravel + Inertia/React] -- "SQL" --> db[(PostgreSQL)]
```

| Container | Tech | Responsibility | Decided in |
|---|---|---|---|

## 3. Data model

The main entities and their relationships (not every column).

```mermaid
erDiagram
```

## 4. Key flows

One to three flows that matter most (sign-up, the core action, payment). One sequence diagram each.

## 5. Components (optional)

Only for the single most complex container.

## 6. Deployment

Where each container runs, once there is a deploy target. Until then: "Local only."

## 7. Decisions and open risks

- Links to the ADRs that shaped this, one line each.
- Areas of concern from specs that are still open.

</architecture-template>

## 3. Publish or refresh the artifact

This needs the claude-artifacts tools (`guide`, `get_artifact`, `publish_files`). They are present in the Claude desktop app and on claude.ai, and may be missing in a plain terminal session. If they are missing, stop after step 2. Tell the user the doc is updated and the artifact needs a session that has them.

1. Call the artifacts `guide` for the topics `pages`, `design` and `diagrams` before writing the page.
2. Build one self-contained HTML page in the session's scratchpad from `docs/architecture.md`. Match the AI Dev Studio Map's style:
   - A hand-drawn inline SVG for the system context and containers. Artifacts don't render Mermaid, so translate each diagram into SVG.
   - Click any box to see what it is, its tech, its responsibility, and the ADR behind it.
   - A step-through player for each key flow (Back, Play, Next), highlighting each hop.
   - The data model as an SVG or a table.
   - Deployment, decisions and open risks as text.
   - (planned) parts drawn dashed, with a legend.
   - Light and dark themes. No external scripts.
3. Publish:
   - **First time:** create the artifact titled `<Project> architecture`.
   - **Later:** read the slug from the doc's `Artifact:` line, call `get_artifact` for the current version, and republish to that slug with `base_version`. Never create a second page for the same project.
4. Write the URL, slug, date and commit into the doc's `Artifact:` line.

The artifact starts private. Sharing it is the user's choice, made from claude.ai; never claim it is shared.

## 4. Commit

- **For a planning PR:** commit `docs/architecture.md` on the `spec/<slug>` branch with the spec.
- **After a feature's last ticket merges** (the doc already matches `main`): republish the artifact only. Change the doc only if it has drifted from the code. If it has, commit the fix on a `docs/architecture-<date>` branch and open a PR.
- **On demand:** same as after a merge.

Tell the user what changed in the doc, the artifact link, and anything you couldn't confirm from the code.
