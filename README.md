# Bluewire â€” interactive Azure lessons

An interactive Azure study site built from the 20-module curriculum: **20 modules Â· 234 topics**, every topic a small hands-on lab (not static text).

- **Stack:** React-free Vite + vanilla JS. No runtime dependencies besides the bundled fonts.
- **Port:** 4180 (`npm run preview`).
- **Verified:** `node tools/verify.mjs audit` â†’ 234 lessons, 0 problems, 0 JS errors, in a real Chromium browser (Playwright).

## Run

```powershell
cd D:\Development\azure_lessons
npm install
npm run build        # stop any running preview first â€” a rebuild crashes the preview server
npm run preview      # http://localhost:4180/
```

> If `vite preview` is running, kill the process on port 4180 before rebuilding, then start it again after the build.

## What is in the box

| Path | Role |
|---|---|
| `src/app.js` | Lesson runtime: routing (`#/`, `#/m/<module>/<topic>`), outline, search palette, step strip, side panels, autoplay |
| `src/engine/stage.js` | Pannable/zoomable world stage; keyed frame diffing; packet chip, callouts, leaders, camera fit |
| `src/engine/flow.js` | Compiles a topology walk into stage frames |
| `src/engine/rules.js` | Compiles priority-ordered rule lists (first match wins) and request switching |
| `src/engine/{icons,highlight,util}.js` | Icons + 3D object glyphs, code highlighting, helpers |
| `src/data/dsl.js` | Authoring helpers: `N, E, Z, S, R, RQ, Q, SC, ORD, F, RG, TG, bars, blocks, note` + CIDR helpers |
| `src/data/m01.js` â€¦ `m20.js` | The 234 lessons (see DSL below) |
| `src/data/index.js` | Assembles modules, stats, neighbours |
| `src/styles.css` | All styling (dark blueprint theme) |
| `tools/gen-objects.mjs` | Renders the 22 Sculta 3D objects into `public/objects/` (also writes the Linkstate copy) |
| `tools/verify.mjs` | Playwright audit and screenshot tool |
| `public/objects/*.png` | Isometric 256 px transparent PNGs rendered by Sculta |
| `docs/ANALYSIS-well-kept-secrets.md` | Teardown of the reference "watch it run" site and what we borrowed |

## Lesson DSL

Every module file exports `{ id, title, tone, blurb, topics }`, where each topic is a lesson with `title`, `hook`, `engine` and engine fields:

- **`flow`** â€” `nodes: [N(id, label, kind, col, row, sub)]`, `edges: [E(a, b)]`, `zones`, `steps: [S(title, tag, say, { at, pkt, ok, bad, warn, spot, badges, callout:{at,text,side,dx,dy,tone}, kv, code, q })]`, `q`. Optional `cases: [{ label, hook, steps, nodes?, edges? }]` overrides for "try it" variants (used in several modules, e.g. `m01.js`, `m05.js`).
- **`rules`** â€” `ruleSet`, `intro`, `fields`, `rules: [R(name, pri, action, sub, when)]`, `requests: [RQ(label, attrs, {tab})]`, optional `toggles: [{id,label,badge,rule}]`, `code`, `q`.
- **`calc`** â€” `controls: [F / RG / TG]`, `compute(v) â†’ { stats, verdict:{ok,title,text}, vizHtml, inspNote?, ok?, util? }`, optional `mission: { text, check(v, out) }`, `explain`, `code`, `q`.
- **`quiz`** â€” `scenarios: [SC(t, q, opts, a, why, {facts, tab}) | ORD(t, q, items, why, {facts, tab})]`.

`kv` arrays in `flow` steps are single-line arrays closed on the same line (a missing `]` is the most common syntax slip).

## 3D objects with Sculta

`tools/gen-objects.mjs` uses [`sculta-3d`](https://github.com/wrong-nebula/sculta) (WASM, installed as a devDependency) to evaluate short Sculta-Pipe scripts and export an isometric PNG per object:

```js
import { loadSculta } from 'sculta-3d';
const sculta = await loadSculta();
const s = sculta.createSession();
s.eval(code);
const png = s.exportViewPngBytes({ view: 'iso', size: 256, transparent: true, labels: false, scene: true });
```

```powershell
node tools/gen-objects.mjs           # all 22 objects â†’ azure_lessons/public/objects + network_roadmap/public/objects
node tools/gen-objects.mjs vm lb     # only named objects
```

22 objects are rendered (aks, ap, building, cloud, controller, db, dns, firewall, gateway, identity, kv, lb, monitor, pipeline, route, router, server, shield, storage, switch, vm, vnet). Topology nodes show the object when the node `kind` maps to one (`src/engine/icons.js`: `OBJ` / `KIND`), and fall back to the monogram glyph otherwise. Sculta is GPL-3.0 and was used only as a build-time renderer â€” no Sculta engine code is shipped; the rendered PNGs are assets.

## 3D bench lessons

45 networking flow lessons render as a paper-diorama 3D bench instead of the flat diagram stage â€” same
content, steps, side panel and inspector; the stage is interactive 3D (drag to orbit, scroll to zoom,
click a device). Convert more by changing `engine: 'flow'` to `'bench'`.

Covers advanced networking, hybrid connectivity (VPN, ExpressRoute, BGP, tunneling), DNS/private
endpoints, load balancing/TLS, firewall/DDoS/segmentation, App Service networking, AKS networking and
Network Watcher diagnostics. Identity, storage, compute, databases, messaging, IaC, monitoring graphs,
backup/DR, governance and abstract troubleshooting lessons stay flat on purpose.

Renderer: `src/engine/bench/` (BenchStage + procedural props + Scene Kit modules). Details and the full
list: `D:\Development\visual_library\docs\UPGRADE-bench-engine.md`.

## Verification

```powershell
$env:BASE='http://localhost:4180/'
node tools/verify.mjs audit          # every lesson: render, step, quiz, no JS errors
node tools/verify.mjs shots 5 1      # screenshots for module 5, topic 1 â†’ shots/
```

Key behaviours checked: every step renders a title + stage; flow steps advance; quiz answers can be selected; calc stages render; no console/page errors.

## Notes and limits

- Progress is stored in `localStorage` (`bw:` prefix) per browser only.
- CLI snippets are illustrative; verify against current Microsoft Learn docs before production use.
- The shared engine with Linkstate (`D:\Development\network_roadmap`) is kept in sync by hand: changes to `stage.js` camera fitting, the case-bar layout, or legend CSS should be mirrored in both copies.
