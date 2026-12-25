# Third-party notices

## mattpocock/skills (MIT)

These skills are vendored (copied and pinned) from
[github.com/mattpocock/skills](https://github.com/mattpocock/skills) at commit `abeeaf9` (2026-11-19):

| Skill | Upstream path |
|---|---|
| `setup-matt-pocock-skills` | `skills/engineering/setup-matt-pocock-skills` |
| `grill-with-docs` | `skills/engineering/grill-with-docs` |
| `grilling` | `skills/productivity/grilling` |
| `domain-modeling` | `skills/engineering/domain-modeling` |
| `to-spec` | `skills/engineering/to-spec` |
| `to-tickets` | `skills/engineering/to-tickets` |

Changes from upstream:

- Removed the `agents/openai.yaml` files (Codex-specific).
- `grill-with-docs/SKILL.md`: skill references renamed to the plugin namespace
  (`studio:grilling`, `studio:domain-modeling`).
- `grilling/SKILL.md`: description narrowed so it only runs from `grill-with-docs`, leaving plain
  "grill me" requests to the user's own one-question-at-a-time `grill-me` skill.
- `to-spec/SKILL.md`: writes `intent/<slug>/spec.md` in the repo instead of a GitHub issue,
  reads the feature's `intent.md` first, numbers requirements (R1, R2, …), adds constraint,
  open-question and areas-of-concern sections, and opens a planning PR. Follows the repo-as-truth
  layout from Anthropic's AI-native SDLC playbook (vault ADR studio-0011). Also adds an
  Architecture impact section that triggers `/studio:architecture` (vault ADR studio-0012), and reads
  the `design.md` and `mockup.html` from `/studio:design` (vault ADR studio-0017).
- `to-tickets/SKILL.md`: reads an accepted `spec.md`, makes every requirement land in exactly one
  ticket, and links each issue to the spec, its plan file and its screens in `design.md`.

Why vendored rather than installed from the upstream plugin: upstream renamed or deleted
more than a dozen skills during 2026, and the full plugin duplicates skills already covered by
the superpowers plugin. Pinning a copy keeps the workflow stable. To update, diff against a
newer upstream commit and copy deliberately.

The upstream license is reproduced in [`LICENSE-mattpocock-skills`](LICENSE-mattpocock-skills).
