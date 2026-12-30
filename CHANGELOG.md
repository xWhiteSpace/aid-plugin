# Changelog

## 0.15.0 — 2026-12-22

- GitHub Issues, Projects, and repository files no longer return Internal Server Error when the saved token is rejected. The UI falls back to local demo issues and the local file tree.
- `/v-view --serve` keeps a localhost server in the terminal and prints a URL to paste into Safari. The page stays one offline file.
- Leader hierarchy is built from the twelve profile records. A.I.D is rank 1, Req Guardian is rank 2, and the other ten leaders are rank 3 reporting to A.I.D. Edges store `reports-to`, `owns-stage`, or `produces`.
- The AI Team Manager ribbon opens leader profiles and typed edges as settings. AI Team and Hierarchy stay as center charts in the 0.15.0 shell.
- Hierarchy chart autosaves node moves and edge rewires to `.aid/org.json`. Profile edits autosave to `.aid/agents/<id>.json`. Those paths can be committed. `GET /api/org` returns the local save when it exists and does not let a GitHub reload replace it. Issue polls run every 30 seconds, skip the chart when the payload is unchanged, and update live-work badges without resetting dragged positions.
- Conceptual, Prototype, and Digital Twin are the Development workspace. A.I.D writes the three React Flow graphs from chat to `.aid/workspace/`. Node moves autosave. Prototype harness nodes stay in the prototype file.
- Chat can change the saved hierarchy or AI team when the message is an org edit. A valid org JSON reply or a small command such as “Req Guardian reports to A.I.D” is validated, written to `.aid/org.json`, and returned so the charts reload without dropping saved positions. Ordinary questions leave the team unchanged.


- Chat uses Cursor account models through `CURSOR_API_KEY`. The model menu lists the account catalog. A missing key asks for a Cursor API key.
- AI Agent nodes are character ID cards with picture, name, ID number, class, kind, source, and model. The selected card also shows created by, last updated, description, skills, confirmed project tools, Org, Org custom, Project, Team, and Known expertise. Stage and Duty nodes stay simpler and name their class.
- Agent cards animate while idle, working, and selected. Text stays readable.
- Chat is a bottom-center dialogue. A.I.D speaks first, one line shows at a time, and node tags or dropped files still attach.

- Repository signs in to GitHub and lists the account repositories. Issues open in the Issues view with body and comments. Preview shows the file selected in the explorer.
- AI Team and Hierarchy use React Flow MiniMap, node and edge property drawers, animated edges on selection, and editable nodes and edges. Hire is an icon at the upper right. Engineer edit is a drawer on the AI Team pane, with Org, Proj, Team, and Known expertise instructions.
- Chat, Plan, model, and agent sit under the composer.
- Repository lists the account repositories so another repo can be selected. The explorer shows the selected repository files. Flow ribbon commands zoom, fit, and lock the chart. Nodes tag into chat, explorer files drag onto chat, selected edges animate in neon blue, and the property drawer hides when nothing is selected or the hide icon is pressed.
- Projects lists the repository and owner GitHub Projects so a project can be selected.
- Chat tags appear as removable chips for nodes, files, and issues.
- Composer Chat, Plan, Speak, and Send are icon buttons. Model and Agent are dropdowns.
- Selecting a chart node or edge centers it in the view left of the property drawer.
- AI Team and Hierarchy charts use a dark blue canvas, lighter blue nodes, and a matching minimap.
- AI Team and Hierarchy share one chart with AI, Responsibility, and Stage views. Agent nodes show duty, stages, kinds, and live issue work. View icons sit by the minimap and move with the property drawer.

- Local A.I.D web UI follows the SpaceX visual system: black canvas, uppercase tracked labels, hairline separators, and white primary actions. Type is Barlow Condensed, a DIN-compatible condensed face with Thin, Light, Regular, and Bold.
- The ribbon uses the Microsoft layout: 32px icon, function name under the icon, group name under the group. Related commands share a group: GitHub Views, Cursor Chat, AI Team Manager Team and Engineers.
- Default Panels layout is explorer left (10%), main views center (80%), chat right (10%). Layout is stored in `aid-ui-workspace-v4`.
- The left pane is a repository explorer: the selected repo's files and folders. Issues and Projects stay in the center views. The GitHub ribbon Views group includes Explorer.
- Type uses Barlow Condensed Thin for small labels, Light for body, Regular for tabs, and Bold for titles, with a wider size scale. Pane Full is an icon button. The pane Collapse control is removed.
- Ribbon and chat icons come from the Lucide SVG icon set.
- Removed `ui/docs/ui-design.md` and `skills/ui-design/SKILL.md`.
- Neighboring Panels blocks use a 1px hairline separator on a 9px hit track. `Workspace` renders a real `Separator`.
- GitHub nav, Issues (list + detail), Repository, Projects cards, chat, Preview, dialogs, and graph nodes carry denser content. The pane tab is the title.

## 0.14.0 — 2026-12-16

- `GET /api/github/repos` returns the current repository when GitHub refuses `/user/repos`, instead of an internal server error.
- Local A.I.D web UI (`ui/`): Office ribbon, GitHub left nav, center views, Cursor chat rail. Command `/aid-ui`. Design record: `ui/docs/ui-design.md`.
- Ribbon tabs are the softwares (GitHub, Cursor, AI Team Manager). Only the open tab's sections show. GitHub: Repository, Issues, Projects, Preview. Cursor: Chat, Plan. AI Team Manager: AI Team, Engineers (Hire / Edit / Delete), Hierarchy.
- Stack is all-free: GitHub Issues/Projects as source of truth; Agno AgentOS (Apache-2.0) locally; A2A Agent Cards; org/dept/role/deliverable chart is React Flow `@xyflow/react` + Dagre (MIT). Not JointJS+. Not Agno Control Plane Pro.
- Plugin agent identity from `agents/*.md`. Hire / Edit / Delete persist hired engineers in `.aid/engineers/`. Deliverable kinds: USR, REQ, FNC, CMP, UNT, TST.
- Right rail is a working chat (drag-drop issue refs, plan/chat, model select, Web Speech API). Uses `AID_CURSOR_SDK_URL` when set, else Agno if `AID_MODEL` is set, else a local stub.
- Hierarchy is a live React Flow chart: infinite dotted grid, top-to-bottom or left-to-right layout, drag to place, and rewire or delete connections. Positions are stored with the org.
- Tests: `PYTHONPATH=ui/backend python3 -m unittest discover -s ui/backend/tests`; `cd ui/frontend && npm test && npm run lint`.
- AI Team center is a React Flow graph (name, role, department, V-model kind on each agent node; hierarchy edges). Hire / Edit / Delete run from the graph. A2A JSON is no longer dumped as a text wall.
- Loopback bind is `127.0.0.1` and `::1` so Safari `localhost` works; drag-drop uses `text/plain`; layout avoids Chrome-only CSS/APIs.
- The browser shell uses `react-resizable-panels` Panels (MIT) for the blocks between the ribbon and the status bar. Tabs drag onto an edge to split, onto a tab list to stack, and separators resize them. Collapse and Full are on each block. The arrangement is stored in `aid-ui-workspace-v1`. Reset layout restores the default.

## 0.13.0 — 2026-11-25

- `/issue` is the only start. `/usr` is gone. A.I.D asks the person and the Engineer AI Agents the same five questions, then files a parent as SYS.1 (requirement) or SUP.9 (fix).
- Issue Manager (`/issue-manager`) replaces Board Keeper. Its job is to empty Backlog. Setup creates a new Project with GraphQL, renames Status to Workflow Status, and sets the only view to a kanban named Board.
- Sub-issues are the ten Automotive SPICE processes A.I.D names, not nine fixed stages. A tiny list opens SWE.3 and SWE.4. A large list opens all ten.
- Column moves happen only when a comment's first line is a `/gate-` token and the signer is allowed. The GitHub Action calls the Issue Manager. Agents do not move Workflow Status.
- Tests: `python3 -m unittest scripts/test_vmodel_board.py`.
- `/setup-aid` also creates the board: issue form, gate Action, and the Workflow Status kanban. The next command is `/issue`.

## 0.12.0 — 2026-11-12

- Board unit is one parent issue per customer request (`USR-XXX-NNN · <request in the user's words>`), not per REQ. Exactly nine stage sub-issues cover every node from that request. REQ ids are labels and dashboard rows.
- Parent dashboard adds a REQ table (id, sentence, stage reached, acceptance TST, proof, earlier parent if amended). Sub-issue dashboards list node ids in scope. `/board trail` accepts a USR or REQ id. `board-log.jsonl` records `usr` and `reqs`.
- Done needs all 9 stages closed, every REQ's acceptance test passing, and merged PR(s). A request that amends existing REQs gets a new parent; the dashboard links amended REQs to the earlier parent.
- Kettle sample is USR-KTL-001. Tests: `python3 -m unittest scripts/test_vmodel_board.py`.

## 0.11.0 — 2026-11-12

- One parent issue per REQ plus nine GitHub sub-issues (`REQ-… · <stage>`), lane skips closed as not planned. Parent column from sub-issue state (Done still needs a merged PR).
- Dashboard comment (`<!-- aid-dashboard -->`) on parent and each sub-issue, edited in place. System comments (`<!-- aid-system -->` `[system]`) vs agent notes (`<!-- aid-note -->`). `/board trail --system|--notes`. Every engineering agent posts a signed note on its stage (`aid-board note`).
- Kettle sample trail updated (parent then stages). Tests: `python3 -m unittest scripts/test_vmodel_board.py`.

## 0.10.1 — 2026-11-11

- Board trail: every move and every V phase posts a fixed block (Phase done, Who, Changed, Next, Proof, Back). No proof, no move. `.vmodel/board-log.jsonl` plus `/board trail REQ-ID`. A.I.D uses the same block signed A.I.D.
- Kettle example: sample trail for REQ-KTL-001 (Backlog→Done, all nine V phases) in `.vmodel/board-log.jsonl` and `docs/board-trail-REQ-KTL-001.md` (example data).

## 0.10.0 — 2026-11-11

- Board Keeper (`agents/board-keeper.md`): GitHub Project (v2) board as a view of SSOT plus GitHub. Skill `aid-board` (`user-invocable: false`) and `/board`. Columns Backlog → Ready → In progress → In review → Done; never skip; never Done without a merged PR. One issue per REQ (`REQ-<PROJECT>-NNN`). Only Board Keeper and A.I.D write to the board.
- `scripts/vmodel_board.py`: compute desired column from `.vmodel/` (optional `--gh` / `--apply`). `/board setup` writes `.vmodel/board.json`. Tests: `python3 -m unittest scripts/test_vmodel_board.py`.
- A.I.D hands Board Keeper events in `/usr`; Board Keeper reports blockers back. Core rule 19. Kettle: example `board.json` (offline; KTL REQs sit at In progress).

## 0.9.0 — 2026-10-17

- One `@trace UNT-…` per unit (one file, one line). Lint flags a unit with more than one tag, or the same tag on more than one line in a file. v-view merges hits per `(file, UNT)`.
- Publish writes `coded_in` edges (UNT→source file) into `graph/edges.json` (deduplicated). Schema notes the type; `to` is a file path, not a registry node.
- See connections is a 1-hop walk: first click shows direct neighbours only; each click on a highlighted neighbour expands that node's 1-hop. `uses`→TOL hidden by default (TOL shown toggle).

## 0.8.0 — 2026-10-17

- V-view Coding shows only production `@trace UNT-…`. `@trace TST-…` hits attach to their TST on the right rail (`test_traces`), never under Coding.
- UNT split: a new unit is earned only when the piece can change, be reused, or be tested on its own. Statements are in / behaviour / out, one or two sentences, no "is not X" prose. Last Boss flags over-split units and unreadable statements.
- Test levels must mirror the V (`unit`/`integration`/`system`/`acceptance`). Honestly empty levels are recorded as `empty_test_levels` with a reason. Lint flags a TST with no `level`. Last Boss challenges all-unit plans on multi-component systems.

## 0.7.0 — 2026-10-17

- Imagine first: at intake, before any gate plan, `/usr` and req-guardian run **Imagine the use** (person and moment, 2–3 futures including the smallest honest one, done-enough from the user's side, then effort). Lanes are the output of that judgement: `tiny` 2 / `small` 4 / `standard` 7 / `large` 11 gates. Default smallest honest; grow only for risk, money, safety, many users, or long life.
- Downstream roles work to published `effort`. Last Boss flags **over-built for its future** (alongside reinvented wheel). Size words ("just", "quick") mean imagine small. Tiny/small: Adept uses `ui-design` and installed TOL only.
- Kettle: `examples/electric-kettle/imagine-the-use-kettle-light.md` (one-button light → tiny, 2 gates).

## 0.6.1 — 2026-10-17

- Reuse first: before a common capability (calendar, auth, payments, maps, charts, rich text, upload, date/time, validation, UI kits, …) Adept asks Researcher for a reuse-scan (options as possible futures), Tools Manager records one `TOL` (`library` / `api`), then Adept integrates it. From-scratch needs a written `decision`. Last Boss flags a reinvented wheel.
- `library` and `api` TOL slots (many allowed); exclusive stack slots stay one-live-per-project. `/setup-aid` may propose common APIs up front after a reuse-scan.
- Kettle: `examples/electric-kettle/curiosity-imagination-reuse-datetime.md` (stdlib duration, not a calendar).

## 0.6.0 — 2026-10-17

- Lean SSOT slices: `scripts/vmodel_slice.py` plus skill `aid-ssot-slice` (`user-invocable: false`; no new slash command). Given a USR/REQ/FNC/CMP/UNT/TST id, writes a small offline JSON (2-hop neighborhood on `graph/edges.json`, registry entries, project TOL, lint for those ids only). `/usr` hands that slice to each stage. A role may ask `ssot-gate` for `--hops N` or the full graph.
- Publish lint stays full-graph. `/v-view` stays whole-project. Last Boss per-stage checks are light (slice only); full-graph challenge only at design-complete (after Gate 2) and Done.
- Core rule 15 (start from a slice); short notes on every `agents/*.md` and `aid-usr-flow`. README: "How A.I.D stays lean".
- Kettle example: `examples/electric-kettle/.vmodel/docs/KTL/slice-REQ-KTL-001.json` — 25 nodes / 20 409 bytes vs full registries 47 nodes / 25 859 bytes (24 vs 61 edges).

## 0.5.0 — 2026-10-17

- Curiosity → Imagination → Intelligence: every agent runs `aid-curiosity-imagination` before a decision. Curiosity lists unknowns and asks questions that would change the pick. Imagination names 2–4 possible futures (labelled as possibilities; no invented facts). Intelligence chooses the future most likely to be correct, with reason, predicted outcome, and a later check.
- Wired into `aid-vmodel-core` (rule 14), req-guardian (before minting), functional / system / unit designers, adept (before UI/code), test-master (before test design). Last Boss refuses missing curiosity and thin imagination (only one option). ssot-gate copies each proposal `decision` into the baseline.
- Kettle example: `examples/electric-kettle/curiosity-imagination-temperature.md` (no live °C display; three options; pick A).
- No new slash command (skill name `aid-curiosity-imagination`, `user-invocable: false`). No new agent.

## 0.4.4 — 2026-10-17

- World single click focuses a node only (highlight / peek, same as a Coding-cluster click): no new page tab, no detail view. Double click within 400ms opens a page tab (`openTab`). The peek is delayed until the double-click window closes so a double click does not flash a focus first.
- Connection lines and dimming of unconnected World nodes appear only after **See connection** (`linkId`), not on focus.
- Removed the dead origin circle (peek ring parked at 0,0) from World, Focus, and any view that showed it.

## 0.4.3 — 2026-10-16

- V debug view World and Focus fields apply `magScale` live: `MAG_PX = 56`, `MAG_MAX = 3`, screen-pixel distance `world dist * cursor.px`, smoothstep ease, dots swell to 3× at the centre; halo at `r+6` when `grow > 1.05`. Cursor is tracked on `pointermove` in world coordinates with the current zoom; radii mutate in place (no innerHTML on move).
- World dots and kind-list cards open a page tab on click or double-click (`openTab` / page tabs bar: switch, close, focus graph per tab). Focus field: single tap peeks, double tap within 400ms opens a tab. Lineage pills double-click open a tab. `DRAG_PX = 6`. Other pointer/hover/animation gaps vs the reference DebugPage/FocusSpace are listed on the PR.

## 0.4.2 — 2026-10-16

- Offline V debug view reaches feature parity with the reference debug page structure (generic V-model only; no branded lockup or product names). One self-contained file, inline CSS/JS/SVG, no CDN.
- Landing camera: `measurePose` fly-in/out (translate3d + scale, 600ms), reduced-motion skip, CODING at `z: -120`, perspective floor grid (`FLOOR` / `floorGridPath`) with near/far masks and horizon, rail polylines (`railPoints`) plus pulse, hot/hover halos, status donut and pills.
- Globe icon (inline SVG) opens World. Focus graph: Connections rings and published edges, kind tabs, pan/zoom, See connection, lineage panel. Spec **Review** opens a ReviewQueue of published items (Keep/Rewrite/Reject in local storage, not SSOT); auto flags include lineage gaps and lint for that id.

## 0.4.1 — 2026-10-16

- Slash menu showed each step twice (`commands/<name>.md` and `skills/<name>/SKILL.md` shared `usr`, `docs`, `catchup`, `setup-aid`, `v-view`). Commands stay the user `/` entries. Colliding skills renamed so they no longer share those names:
  - `skills/usr` → `skills/aid-usr-flow`
  - `skills/docs` → `skills/aid-docs`
  - `skills/catchup` → `skills/aid-catchup`
  - `skills/setup-aid` → `skills/aid-setup` (`/setup-aid` unchanged)
  - `skills/v-view` → `skills/aid-v-view`
- Those five skills drop `disable-model-invocation: true` (Cursor's public skill docs: that flag makes a skill slash-only; the agent will not auto-apply it) and set `user-invocable: false`. Cursor CLI honours `user-invocable: false` (hide from `/`, agent still loads). Cursor's public skill/plugin docs do not list `user-invocable`; the IDE `/` menu still lists skills by name, so the rename is what stops the duplicate.

## 0.4.0 — 2026-10-16

- V debug view: `scripts/vmodel_vview.py` + `v-view` skill (renamed `aid-v-view` in 0.4.1), owned by ssot-gate and run on every publish. Writes `.vmodel/docs/v-view.html` (one self-contained offline HTML file, inline JS/CSS, no CDN) from registries, `graph/edges.json`, `@trace` hits and lint flags.
- Landing is a V (left: USR / Requirements / Functional / System / Unit; Coding; right: test levels) with a donut and status pills. Per-level spec and test lists. Focus walks USR↔REQ↔FNC/API↔CMP/INT↔UNT↔code `@trace`↔TST. World pans the whole graph. Review queue lists lint flags (broken `@trace`, orphan UNT, planned TST with no code, missing links).
- `/v-view` rebuilds and opens the page. `/docs` and kettle example regenerate it. Generic V-model only.

## 0.3.0 — 2026-10-16

- Adept designs every user-facing screen before coding (`skills/ui-design/SKILL.md`): layout, visual hierarchy, spacing and type scale, colour and contrast (WCAG AA), every state (empty, loading, error, hover, focus, disabled), keyboard/accessibility, responsive breakpoints. Design is recorded in `UNT.ui` or an SSOT doc; code must follow it. Language/framework-agnostic except the confirmed TOL. No new agent.
- Last Boss is a stage-by-stage checklist (REQ quality, FNC, CMP/INT, UNT, code, tests) plus a strict front-end review against that UI design using screenshots or the running app. Done means proven; she never marks anything passed.
- `/usr` spawns Last Boss after each stage before moving on, and again before Done.
- Lint `--code` and ssot-gate publish: flag a planned TST that has no test in code carrying `@trace TST-{PROJECT}-NNN`, alongside the existing UNT `@trace` checks. Kettle example tests under `examples/electric-kettle/tests/` tag `TST-KTL-001..012`.

## 0.2.0 — 2026-10-16

- Stack/setup check: agents never guess language or tooling.
- New `tools-manager` agent owns `TOL-{PROJECT}-NNN` (language, framework, package manager, test runner, linter, deploy target, versions). Proposes only; does not code or set style.
- New `stack-detect` skill reads repo manifests and lock/CI files, shows evidence, and asks the user to confirm or change. Empty or unclear repos are questions, not defaults.
- `/setup-aid` runs stack-detect, publishes confirmed TOL via ssot-gate, and writes a stack summary into `.cursor/rules/aid-config.mdc`.
- Hard gate: `/usr`, adept and test-master stop if there is no confirmed TOL; they ask or run stack-detect.
- Adept is language-agnostic: follows the TOL stack, uses that language's `comment_syntax` for `@trace`, and runs the TOL test runner.
- Schema, lint and kettle example: TOL kind and `uses` edges; lint flags a project with code but no TOL. `TOL-KTL-001..006` (Python, pytest, matching `src/*.py`).

## 0.1.1 — 2026-10-16

- Code traceability: no explanatory comments; each implementing function/module carries `@trace UNT-{PROJECT}-NNN` only.
- `vmodel_lint.py --code <dir>` flags orphan tags, untagged published units and malformed tags.
- ssot-gate /usr /catchup run lint with `--code` on publish.
- Kettle example: `examples/electric-kettle/src/` tagged for UNT-KTL-001..005.

## 0.1.0 — 2026-10-16

- First release: Cursor Plugin packaging of the A.I.D V-model / MBSE team.
- Commands: `/usr`, `/catchup`, `/docs`, `/setup-aid`.
- Agents: req-guardian, functional-specs, system-designer, unit-designer, test-master, ssot-gate, last-boss, researcher, adept.
- Project-local SSOT under `.vmodel/` with lint, baselines and offline docs (Mermaid SysML views + trace matrix).
- Worked example: smart electric kettle (`KTL`).
