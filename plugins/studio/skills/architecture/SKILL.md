---
name: architecture
description: "Write or update the project's architecture doc (docs/architecture.md, C4 context and containers in draw.io, data model and key flows in Mermaid, deployment) from the code, ADRs and specs, then publish or refresh its interactive artifact page. Use when a planning PR changes the architecture, after a feature's last ticket merges, or when the user asks for an architecture overview."
disable-model-invocation: true
---

# Architecture doc and artifact

Keep one architecture document per project and one interactive page that shows it.

- **`docs/architecture.md` is the source of truth** (studio ADR 0011: the repo is the truth). Its overview diagrams are draw.io files next to it, in `docs/architecture/`. The rest is Mermaid. GitHub shows both, and they are reviewed in PRs.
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

Use the template below. Use the glossary's terms. Keep the file under about 200 lines; link to ADRs rather than repeating them.

**Diagrams:**
- **Context and containers:** draw.io, one file each (see below). Also the optional components diagram.
- **Data model and flows:** Mermaid `erDiagram` and `sequenceDiagram`. They change often, and a PR shows the change line by line.
- Label every arrow with what moves ("reads claims", "POST /orders", "enqueues"). An unlabeled arrow says nothing.

### The draw.io files

Each is `docs/architecture/<name>.drawio.svg`: a picture GitHub shows, with the editable diagram inside it. The user can open the same file in draw.io and move things by hand.

1. **An existing file first.** The user may have moved things. Get its diagram out, change only what the architecture changed, and keep every other id, position, size and color:
   `drawio -x -f xml -o <scratchpad>/<name>.drawio docs/architecture/<name>.drawio.svg`
   Make every change in that `.drawio` file, then save it with step 4. Don't edit the text of the `.drawio.svg`: the picture and the diagram inside it would stop matching.
2. **Draw it.** Write draw.io XML and place every shape yourself. At most about 15 shapes: people at the top, then the app's own containers inside one titled frame, with the outside services around it. Each box has a short name and its tech in a smaller second line. Dashed means (planned), with a one-line legend. Database cylinders get `boundedLbl=1`, which keeps the name below the rim.
3. **Show it.** If the draw.io connector is here (`create_diagram`), call its `get_drawio_reference` for `xml` first, then draw with it so the user sees the diagram in the chat. It answers with the finished XML: save that as `<scratchpad>/<name>.drawio`. The names and labels go to draw.io's server, which [doesn't store them](https://www.drawio.com/trust/privacy-ai-assistants/). Without the connector, or if the user wants nothing sent, write the XML to that file yourself.
4. **Save it.** `drawio -x -f svg -e -b 10 --optimize-svg -o docs/architecture/<name>.drawio.svg <scratchpad>/<name>.drawio`. `-e` puts the editable diagram inside, and `--optimize-svg` makes the file over ten times smaller. This runs on this computer only. Keep `adaptiveColors="auto"` and set no page background: the picture then follows GitHub's light or dark mode.
5. **Look at the result.** `drawio -x -f png -o <scratchpad>/<name>.png docs/architecture/<name>.drawio.svg`, then open the PNG: nothing cut off, no arrow through a box, no label on top of another.

`drawio` is the draw.io desktop app. If it isn't on the PATH, use `/Applications/draw.io.app/Contents/MacOS/draw.io`. If the command is refused, ask the user to allow it. If it isn't installed, tell the user: `brew install --cask drawio` on a Mac, or [the download page](https://www.drawio.com/). If they'd rather not install it, draw these two as Mermaid `flowchart` in the doc and say so there. Never leave a diagram out.

An existing doc whose context and containers are still Mermaid moves to draw.io the next time one of the two changes, both at once.

<architecture-template>

# <Project> architecture

Artifact: <URL> (slug `<slug>`, last published YYYY-MM-DD from commit `<sha>`). <!-- "not published yet" until the first publish -->
Updated: YYYY-MM-DD. Parts marked (planned) come from an accepted spec and aren't built yet.

## Purpose

One or two sentences: who uses it and for what.

## 1. System context

Who uses the system and which outside systems it talks to.

![System context: <who and what, in one sentence>](architecture/context.drawio.svg)

| Outside system | What it's for | What goes there |
|---|---|---|

## 2. Containers

Each deployable or runnable part: tech, what it owns, how they talk.

![Containers: <the parts and how they connect, in one sentence>](architecture/containers.drawio.svg)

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
   - An inline SVG for the system context and containers, with the same boxes in the same places as the draw.io files. Artifacts don't render Mermaid, so translate those diagrams into SVG too.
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

The draw.io files belong to the doc: commit `docs/architecture/` with it every time.

- **For a planning PR:** commit `docs/architecture.md` on the `spec/<slug>` branch with the spec.
- **After a feature's last ticket merges** (the doc already matches `main`): republish the artifact only. Change the doc only if it has drifted from the code. If it has, commit the fix on a `docs/architecture-<date>` branch and open a PR.
- **On demand:** same as after a merge.

Tell the user what changed in the doc, the artifact link, and anything you couldn't confirm from the code.
