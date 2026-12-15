# Teardown: well-kept-secrets.vercel.app — and what we borrowed

Reference: <https://well-kept-secrets.vercel.app/> (analysed from its production bundle and screenshots; artifacts in `C:\Users\provo\AppData\Local\Temp\opencode\wks\`).

## What the site is

A Vite single-page app: **80 lessons across 14 chapters**, grouped into **28 keyframes** (step snapshots). Every lesson is a hand-drawn isometric SVG scene (no WebGL, no image assets) plus a step player. Sandbox, Challenges and Case Files are placeholder toasts ("coming soon") — the interactive depth is in the lessons themselves.

## How the "watch it run" method works

| Piece | What the bundle does | Why it feels alive |
|---|---|---|
| **Persistent scene model** | One reactive state holds `entities`, `links`, `flows`. A lesson is a list of steps; each step is a *snapshot* of the model, not a set of imperative instructions. | Any step can be shown in any order; jumping back/forward is exact. |
| **Keyed diffing** | Between consecutive snapshots, entities are matched by id. New/changed ids get CSS keyframe classes (`fx-pop`, `fx-burst`, `moved`), removed ones fade. The SVG is re-rendered declaratively from state. | Motion means "this changed", so the eye is drawn only to what matters. |
| **Named fx classes** | `fx-burst`, `fx-pop`, `spot` (highlight ring), `moved`, `pulse`, `ring-wave`, `alarm`, `march` (packet along a path), `chip-flash`. | A small vocabulary of reusable effects keeps the look consistent. |
| **Step strip with mini-captions** | Each step has a one-line caption in a horizontal strip under the stage; the active step is a pill. | You can see the whole story arc at a glance. |
| **"What changed" list** | Per step, a short bullet list of the state deltas. | Teaches cause → effect explicitly rather than making the user infer it. |
| **"You'll learn" checklist** | Goals tick themselves off as the user reaches the goal steps. | Progress feels earned inside the lesson. |
| **Notes** (tip / warn / insight) | Contextual callouts beside the stage. | Covers misconceptions at the moment they matter. |
| **Live meters** | Metrics roll (count-up) to their new values when the step changes. | Numbers feel live rather than static. |
| **Motion technique** | Almost entirely CSS keyframes triggered by class changes; `element.animate(` (WAAPI) is used only once. | Cheap, 60 fps, degrades gracefully. |

## What we took into Bluewire and Linkstate

We rebuilt the engine from scratch (React-free Vite + vanilla JS) and kept the *ideas*, not the code:

- **Keyed frame diffing** (`src/engine/stage.js`): every lesson compiles to frames; the stage diffs node ids between frames and applies enter/exit/spot classes. Nodes are DOM boxes in a pannable/zoomable world rather than hand-drawn SVG, so the same engine renders cloud topologies, protocol stacks and network diagrams.
- **Causal step scheduler** (`stage.js`, `flow.js`): frames wait for the previous frame's animations before advancing; autoplay walks the story.
- **Callouts with leader lines**, animated packet chip, zones, badges, per-node inspector, "What's happening" side panel with key/value rows, config code card and a quick-check question. Every step can also be inspected by clicking a box.
- **Four engines** (`flow`, `rules`, `calc`, `quiz`) so every topic is an interactive lab: topology walks, first-match rule evaluation, live calculators with missions, and scenario/ordering quizzes. This goes beyond the reference site's placeholder Sandbox/Challenges.
- **3D objects**: isometric PNGs rendered with Sculta replace flat monograms on topology nodes (see README).
