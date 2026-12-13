---
name: visualize
description: "Add a correct, minimal visual to a lesson — a diagram or geometric picture — that renders inline in the Obsidian lesson log. Use when an idea is genuinely clearer as a picture: a dependency graph, system/flow, sequence, state machine, tree, comparison, or a spatial/geometric thing (coordinate geometry, number line, vectors, a plot, a physical layout). Structural diagrams are written inline as Mermaid; geometric pictures are made by the svg-maker subagent, which checks the image by looking at it."
---

# Visualize

A picture earns its place only when it shows something words can't — shape, structure, direction, relationship, geometry. This skill produces ONE such picture and puts it in the lesson so it renders inline in the Obsidian lesson log (the note linked with `/learn:md-log`).

You are the **creative director**. You decide the exact idea and distill it to its fewest carrying elements.

## When to visualize (and when not to)

This teaching system builds a **dependency graph in the learner's head** — axioms at the root, derived facts hanging off them. A visual is powerful exactly when it makes that structure (or a geometry) visible. Reach for one when:

- The idea is a **structure or relationship**: dependencies, a system with parts and arrows, a flow/pipeline, a sequence of exchanges, a state machine, a tree/hierarchy, a comparison, a containment (what's inside vs outside).
- The idea is **spatial or geometric**: coordinate geometry, a number line, vectors, a function's shape, a physical arrangement.

Do NOT visualize when prose or a single equation already carries it. A decorative diagram that just restates the sentence next to it adds noise and a chance to be wrong. When in doubt, don't — a missing visual is cheaper than a false one.

## Choose the form

- **Mermaid, inline** — structural/relational visuals: dependency graphs, flowcharts, sequence/state/ER/class diagrams, trees, mindmaps, timelines. This is the default and fits the dependency-graph pedagogy directly. You write it yourself.
- **SVG, via the `svg-maker` subagent** — spatial/geometric visuals Mermaid can't lay out: exact coordinates, geometry figures, number lines, vectors, plots, custom shapes.

Rule of thumb: *nodes-and-edges / relationships* → Mermaid. *Positions-and-shapes / geometry* → SVG.

## One idea, fewest elements

The most common failure is **cramming** — every extra label makes the picture harder to read AND harder to lay out. Prune to the fewest elements that carry the idea, and for each ask: *"if I delete this, is the idea still clear?"* If yes, delete it. More than ~5–7 elements: cut first.

## Mermaid: write it inline

Put a fenced `mermaid` code block directly in your teaching reply. Obsidian draws it; nothing is rendered beforehand, so nobody has looked at the result before the learner does. That makes these rules strict:

- **Correctness lives in the source — audit it as text before sending.** Read every edge back against the idea: is each arrow pointing the right way, is each dependency true, is each label right? If you are unsure an edge is true, omit it.
- **Stay small:** at most ~7 nodes, short labels (a term or short phrase, never a sentence). Auto-layout gets cramped fast and you cannot see it.
- **Use plain, long-established syntax** — `graph TD` / `graph LR`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`. Obsidian bundles its own Mermaid version, so avoid recent or experimental diagram types and features.
- Quote any label containing punctuation or brackets: `A["f(x) = x^2"]`.
- `graph TD` with foundations at the top flowing down to conclusions is usually the natural shape.

If he reports an error box or an unreadable layout, fix it by simplifying — fewer nodes, shorter labels.

## SVG: brief the `svg-maker` subagent

Give the maker the concept AND the concrete elements you want — not a vague topic, and not a long checklist.

- BAD: "draw the Pythagorean theorem"
- GOOD: "Right triangle with the right angle at bottom-left, legs labelled a (vertical) and b (horizontal), hypotenuse labelled c. Mark the right angle with a small square. No title, no squares on the sides."

Start it with the Agent tool, subagent `svg-maker` (it may be listed as `learn:svg-maker`), with your brief as the prompt. It writes the SVG, turns it into a preview image, **looks at the preview and iterates until it is correct and clean**, saves the final file into the project's `viz` folder, and returns:

```
RESULT:
filename: viz-<slug>-<timestamp>.svg
path: <cwd>/viz/viz-<slug>-<timestamp>.svg
verified: yes
```

- `RESULT: NONE` — it couldn't make a correct picture of the brief. Simplify or rethink, or decide the visual isn't worth it.
- `verified: no` — it could not view its own preview. Check the picture yourself before using it: run `qlmanage -t -s 1000 -o "$TMPDIR" "<path>"`, then Read `$TMPDIR/<filename>.png` and confirm it is true to the brief. Fix the SVG yourself if it is not.

Never embed a picture nobody has looked at.

## Embed the SVG in the lesson

Put the embed directly in your teaching reply, using Obsidian's wikilink embed with the returned **filename** and a display width:

```
![[viz-<slug>-<timestamp>.svg|500]]
```

The lesson log mirrors your reply text verbatim into the linked note, and Obsidian resolves the embed (the `viz` folder must be inside the vault — it is when the project folder is the vault or lives inside it). Width `|500` is a good default; use larger for dense pictures. Introduce the visual in a sentence, then let it carry the idea — don't narrate every element back in prose.
