# PaintSkills Topology Selection Guide

Choose exactly ONE `flow.topology` value based on the target Skill's primary
execution mechanism (not its business domain):

| Topology | Choose When | Node Arrangement Hints (`order` & `lane`) |
| :--- | :--- | :--- |
| **`pipeline`** | Clear sequential phases, validation gates, compile steps, or fail-closed retry loops (e.g., `archify`, `PaintSkills`, CI/release skills). | Increment `order` from `0` to `N-1`. Add backward edges (`to.order <= from.order`) for retry loops—the layout engine routes them smoothly underneath. |
| **`router`** | Multi-mode hub dispatching intents to different playbooks, scripts, or optional tool branches (e.g., `ui-taste`, `pdf-toolkit`). Offering several sub-commands is not by itself a router: what matters is that ONE run dispatches to different playbooks. A Skill that always runs the same phases is a `pipeline`. | Put the entry router at `order: 0, lane: 0`, fan out branches across `lane: 0, 1, 2` at `order: 2`, and converge at verification/output at `order: 3`. |
| **`filter`** | Style guide, persona, writing rules, or design taste constraints with few scripts and heavy `ALWAYS / NEVER` criteria. | Arrange 3–5 constraint lenses sequentially (`order: 0..4, lane: 0`). Use `ui_preview` output with clear Before vs After comparison. |
| **`loop`** | Interactive facilitator, brainstorming coach, or spec interviewer that repeatedly pauses for human decisions. | Entry at `order: 0`, Agent proposal nodes on `lane: 0`, Human approval/clarification nodes (`kind: "human"`) on `lane: 1`, final output gate at last `order`. |

A node's `kind` says who does the step — `llm` / `script` / `ref` / `gate` /
`human` / `filter` / `ext` — and is independent of the topology. It, `stage`,
and every other field of `nodes` / `edges` / `scenarios` are in `ir-fields.md` §4.

When the scanner's hint disagrees with what this table says for a Skill it
names, the table wins: the hint is computed from keywords, the example was
decided by hand.

## Combining Secondary Traits
If a Skill is a hybrid (e.g., `ui-taste` is both a multi-playbook router and a
strict anti-slop rulebook):
- Pick the dominant structural flow (`router`) for `flow.topology`.
- Surface the secondary rules as `rules_preview` on the gate/filter node and
  document every single law completely inside Tab 3 (`catalog`).

## Archetypes vs Topologies (v1.1)
The seven capability archetypes (`meta.archetype`) and the four topologies
(`flow.topology`) answer two different questions. Decide them independently:

| | `meta.archetype` | `flow.topology` |
| :--- | :--- | :--- |
| Question it answers | What KIND of Skill is it, and what does the reader want to know first? | In what SHAPE does its work flow? |
| Decides | first-screen emphasis, rule `level` guidance, the live-case stage | how the flow diagram is drawn |
| Chosen with | `archetype-playbook.md` | the table above |

They correlate only loosely. A `template_pack` can be a `router` (a hub that
dispatches to each template) or a `pipeline` (pick → fill → verify). A
`taste_filter` is usually drawn as `filter` but a heavy one with a real check
script may be a `pipeline`. A `facilitator` is almost always a `loop`. Never
infer one from the other, and never list a topology as an archetype.
