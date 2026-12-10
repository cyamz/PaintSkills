# PaintSkills Topology Selection Guide

Choose exactly ONE `flow.topology` value based on the target Skill's primary
execution mechanism (not its business domain):

| Topology | Choose When | Node Arrangement Hints (`order` & `lane`) |
| :--- | :--- | :--- |
| **`pipeline`** | Clear sequential phases, validation gates, compile steps, or fail-closed retry loops (e.g., `archify`, `PaintSkills`, CI/release skills). | Increment `order` from `0` to `N-1`. Add backward edges (`to.order <= from.order`) for retry loops—the layout engine routes them smoothly underneath. |
| **`router`** | Multi-mode hub dispatching intents to different playbooks, scripts, or optional tool branches (e.g., `ui-taste`, `pdf-toolkit`). | Put the entry router at `order: 0, lane: 0`, fan out branches across `lane: 0, 1, 2` at `order: 2`, and converge at verification/output at `order: 3`. |
| **`filter`** | Style guide, persona, writing rules, or design taste constraints with few scripts and heavy `ALWAYS / NEVER` criteria. | Arrange 3–5 constraint lenses sequentially (`order: 0..4, lane: 0`). Use `ui_preview` output with clear Before vs After comparison. |
| **`loop`** | Interactive facilitator, brainstorming coach, or spec interviewer that repeatedly pauses for human decisions. | Entry at `order: 0`, Agent proposal nodes on `lane: 0`, Human approval/clarification nodes (`kind: "human"`) on `lane: 1`, final output gate at last `order`. |

## Combining Secondary Traits
If a Skill is a hybrid (e.g., `ui-taste` is both a multi-playbook router and a
strict anti-slop rulebook):
- Pick the dominant structural flow (`router`) for `flow.topology`.
- Surface the secondary rules as `rules_preview` on the gate/filter node and
  document every single law completely inside Tab 3 (`catalog`).
