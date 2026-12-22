# A.I.D plugin

**A.I.D** (Agent Intake & Design) is a Cursor plugin that turns a plain-words need into traced V-model / MBSE records in **your** project under `.vmodel/`.

An agent is a skilled expert. Contracts tell it how this organization, this project, and its team work. A hierarchy file says who leads whom. An engineering stage says what kind of work an issue is. An issue is one piece of work. It waits for another issue only when you add a blocks link.

```text
   Requirements          Acceptance tests
        |                       ^
    10|   Functions / APIs        System tests
        |                       ^
   Components / seams    Integration tests
        |                       ^
      Units  ---- Coding ----  Unit tests
```

## Install (your own GitHub repo)

This is a **Cursor Plugin** (manifest at `.cursor-plugin/plugin.json`).
    20|
### Local (try it tonight)

1. Copy this folder to `~/.cursor/plugins/local/aid-plugin`  
   (or clone your repo there). Symlinks that point outside that folder are skipped by Cursor.
2. Restart Cursor, or run **Developer: Reload Window**.
3. Open **Customize** and confirm skills, agents and commands appear.
4. In a product repo, run `/setup-aid` (contracts, hierarchy, stages, stack, `.vmodel/`, issue form, gate Action, and the GitHub board), then `/issue`.

Team admins may need **Allow Local Plugin Imports** on (Dashboard → Settings → Security & Identity).
    30|
### From your GitHub repo (team)

1. Push this repository to GitHub (public for the public marketplace, any visibility for a team marketplace).
2. **Teams / Enterprise:** Dashboard → Plugins & MCPs → Add Marketplace → Import from Repo → paste the URL. Set access, then teammates install from **Customize**.
3. **Public Cursor Marketplace:** submit at [cursor.com/marketplace/publish](https://cursor.com/marketplace/publish). Plugins are reviewed; there is no "paste a URL and install" path for personal use outside local / team marketplace.

Verified from [cursor.com/docs/plugins](https://cursor.com/docs/plugins) and [Plugins reference](https://cursor.com/docs/plugins/building).

## How work is organized

    40|### Contracts

| File | Written by | Says |
|---|---|---|
| `.aid/OrgRules.md` | the plugin, copied at setup | how every AID organization works |
| `.aid/CustomOrgRules.md` | you | your changes to OrgRules |
| `.aid/ProjectRules.md` | you | facts and rules of this repository |
| `.aid/teams/<team>/TeamRules.md` | default from AID, then you | outputs, coordination, who may sign what |
| `.aid/EngineeringStage.md` | default from AID, then you | the list of stages |

    50|Locked rules always win. Otherwise the closest rule wins: TeamRules, then ProjectRules, then CustomOrgRules, then OrgRules. A script builds a **brief** for each task. A hook refuses to start an AID agent without a valid brief.

### Hierarchy and teams

`.aid/hierarchy.json` places all 11 agents in six teams. You edit it on the Hierarchy canvas.

| Team | Leader | Members | Delivers |
|---|---|---|---|
| Requirements | req-guardian | researcher | needs, requirements, research |
| Design | system-designer | functional-specs, unit-designer | functions, interfaces, components, units |
    60|| Build | adept | tools-manager | code, UI design, approved tools |
| Verification | test-master | | tests, final sign-off |
| Quality | last-boss | | independent reviews |
| Records | ssot-gate | issue-manager | published records, board |

Quality reports to AID, so a team does not review its own work. AID starts a leader for a larger job and a member for a small job.

### Stages

A stage says **what kind** of engineering work an issue is. The column says **how far along** it is. A stage never makes work wait. Defaults use the process ids and names of Automotive SPICE® 4.1. Edit `.aid/EngineeringStage.md` to add, rename, reorder, or map a stage. An issue carries exactly one stage as a GitHub label such as `stage:SWE.3`.

    70|### Issues

Each issue is one piece of work. If a request has parts that can be delivered separately, AID suggests splitting it into separate issues, and you decide.

Any issue may start at any time. A **blocks** link is the only thing that makes work wait. That link exists only when you or someone on GitHub adds it.

Columns: Backlog, Ready, In progress, In review, Done.

| Move | Gate | Signed by |
|---|---|---|
    80|| Backlog → Ready | `/gate-accept` | AID |
| Ready → In progress | `/gate-start` | the team doing the work |
| In progress → In review | `/gate-submit` | the team doing the work |
| stays In review | `/gate-review` | Quality, on larger jobs |
| In review → Done | `/gate-approve`, then merge if there is a PR | test-master, or Quality if Verification did the work |

Done means: no column was skipped, someone outside the team approved it, every pass it claims has passing evidence, its records are published, and its PR is merged if it has one. An issue may be Done while its requirement is not yet proven. The requirement itself shows *proven*, *not proven* or *failing*.

For one release, older gate names still work as aliases on a current issue. `/issue-manager migrate` lists leftover work from an earlier board layout; `--undo` restores from the log.

    90|## Main command: `/issue`

1. Intake filter (project ask vs research vs junk).
2. A.I.D asks What, Why, When, Criteria, and How, then asks the agents the same five. When is a stage id from `EngineeringStage.md`.
3. Confirm Kind (Requirement or Fix) and the stage. A.I.D files one issue.
4. The brief names the team, the stage, and the merged rules. AID starts the leader on a larger job, or the member on a small job.
5. Agents propose records. **ssot-gate** publishes them into `.vmodel/`.
6. Gates move the card. `/docs` builds the pictures. `/aid-ui` opens the digital thread and the workspace.

Other commands: `/setup-aid`, `/catchup`, `/docs`, `/v-view`, `/issue-manager`, `/aid-ui`. Matching skills use internal `aid-*` names so the `/` menu lists every step once. `/issue` is the only start.
   100|
## Hard rules

- Only **ssot-gate** writes published registries, through `scripts/vmodel_publish.py`.
- Nothing is marked passed without evidence (EVD).
- Projects are isolated (no cross-project edges).
- Ids: `USR|REQ|FNC|API|CMP|INT|UNT|TST|TOL|…-{PROJECT}-NNN`.
- **No guessed stack.** Code and tests wait until the user has confirmed TOL entries.
- **UI is designed before it is coded.** Adept follows `ui-design`.
- **Imagine first**, then Curiosity → Imagination → Intelligence. Effort matches the imagined use.
   110|- **Lean slice first.** Agents start from `vmodel_slice.py` for the record in the brief.
- **Reuse first.** Common capabilities go through a Researcher reuse-scan and a Tools Manager `TOL`.
- **Issue Manager** runs the GitHub Project. Only a signed `/gate-` comment moves Workflow Status.

Existing SSOT scripts stay Python 3.8+, no packages. The local web UI under `ui/` uses React + Agno AgentOS (see below).

## Board (`/issue-manager`)

The GitHub Project is a **view** of issues and published records. `/issue-manager setup` creates a Project with Workflow Status. Each issue has its own column. Agents post signed notes. No proof, no move.

```bash
   120|python3 scripts/vmodel_board.py .vmodel setup
python3 scripts/vmodel_board.py .vmodel status
python3 scripts/vmodel_board.py .vmodel attach 12 USR-APP-001 --kind Requirement --stage SYS.2 --what "Boil water"
python3 scripts/vmodel_board.py .vmodel gate --body "/gate-accept small" --issue 12 --signer AID
python3 scripts/vmodel_board.py .vmodel note 12 "what I did, why, concern" --signer req-guardian
python3 scripts/vmodel_board.py .vmodel trail USR-APP-001 --system
```

## Index, digital thread, and workspace

   130|GitHub, git and `.vmodel/` stay the truth. `scripts/aid_index.py` builds `.aid/cache/index.sqlite` from those sources plus `.aid/`. You can delete the index and rebuild it. Links you add or hide live in `.aid/relationships.jsonl`.

The **digital thread** is a read-only view of that index on the shared dark canvas: one lane per stage, property drawers, and flow highlighting from a need through to evidence. Relationship editing saves drafts, then writes each link to its own home.

A **workspace** canvas holds notes, items, files, and groups. It is saved as a JSON Canvas 1.0 file in `.aid/canvases/`.

## How A.I.D stays lean

- **`scripts/vmodel_slice.py`** writes a small offline JSON around one record id: that node, neighbors within 2 edges, registry entries, project TOL, and open lint flags for those ids.
- Each role **starts from the slice** named in the brief. If a decision needs a neighbor outside it, the role asks for a wider slice or the full graph.
   140|- Publish lint and `/v-view` stay whole-project.

## Layout

```text
.cursor-plugin/plugin.json   # Cursor Plugin manifest
plugin.json                  # Agent Plugins companion
agents/                      # expertise only: req-guardian, adept, last-boss, …
contracts/                   # OrgRules, team defaults, stages, hierarchy
skills/                      # aid-usr-flow, aid-setup, aid-board, aid-docs, …
   150|commands/                    # /issue /issue-manager /catchup /docs /setup-aid /v-view /aid-ui
rules/                       # always-on V-model core
scripts/                     # aid_org.py, aid_index.py, vmodel_publish.py, vmodel_board.py, …
references/vmodel-schema.md  # .vmodel/ schema
ui/                          # local web UI (Agno AgentOS + A2A + React Flow)
```

A product repo also keeps `.aid/` (contracts, hierarchy, stages, relationships, canvases) and `.vmodel/` (published records).

## Local web UI (`/aid-ui`)
   160|
A local browser shell for the A.I.D team. GitHub Issues and Projects are the source of truth. Agent runtime is **Agno AgentOS** on localhost (Apache-2.0). Interop is **A2A Agent Cards**. Hierarchy, AI Team, the digital thread, and the workspace share one dark **React Flow 13** canvas (MIT). This does **not** use JointJS+ or Agno Control Plane Pro.

```bash
cd ui/frontend && npm install && npm run build
pip install -r ui/backend/requirements.txt
python3 ui/run.py
```

Open http://127.0.0.1:7777/aid-ui or http://localhost:7777/aid-ui (Safari: either works; the server binds IPv4 and IPv6 loopback). Same app at `/`. Or `cd ui/frontend && npm run dev` on port 5173 while the API runs on 7777.
   170|
| Layer | Live when | Otherwise |
|---|---|---|
| GitHub Issues/Projects | `GITHUB_TOKEN` or `gh auth` | Demo stub repo/issues/board (`AID_GITHUB_STUB=1` forces stub) |
| Hierarchy | `.aid/hierarchy.json` | `contracts/hierarchy.default.json`; import from `.aid/org.json` or `[AID] Hierarchy` |
| Index | `.aid/cache/index.sqlite` | rebuilt from `.aid/`, `.vmodel/`, git and GitHub |
| Agno AgentOS | `agno` installed | API + A2A still served by FastAPI |
| Agent runs | `AID_MODEL` (and provider key) | Chat stub names the missing adapter |
| Cursor SDK chat | `AID_CURSOR_SDK_URL` | Same chat panel, Agno then stub |
| Voice | Browser Speech Recognition / speechSynthesis | Mic disabled |
   180|| Terminal | Turned on for the session | Off; shell needs no AI CLI |

Ribbon tabs, one software at a time: **GitHub** (Repository, Issues, Projects, Preview, Thread, Workspace), **Cursor** (Chat, Plan, Terminal), **AI Team Manager** (AI Team; Engineers: Hire, Edit, Delete; Hierarchy). The area under the ribbon is Panels (`react-resizable-panels`, MIT). Chat can cite visible issues (`#N`). Plugin identity is `agents/*.md`. Hired engineers live in `.aid/engineers/`.

The terminal panel is off by default. A plain shell always works. Cursor CLI is preferred and never required. OpenCode is the fallback. The panel never installs a CLI.

UI design: `ui/docs/ui-design.md`. Frontend tests/lint: `cd ui/frontend && npm test && npm run lint`. Backend: `PYTHONPATH=ui/backend python3 -m unittest discover -s ui/backend/tests`.
