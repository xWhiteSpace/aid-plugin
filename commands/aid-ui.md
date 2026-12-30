---
name: aid-ui
description: Run the local A.I.D web UI (ribbon, GitHub nav, org chart, chat). GitHub Issues/Projects are source of truth. Agno AgentOS + A2A locally. No Control Plane Pro. No JointJS+.
---
Start the local A.I.D UI from this plugin.

1. From the plugin root, build the frontend once (or use `npm run dev` in `ui/frontend` on port 5173):
   ```
   cd ui/frontend && npm install && npm run build
   ```
2. Install Python deps (Agno AgentOS is Apache-2.0; skip hosted Control Plane Pro):
   ```
   pip install -r ui/backend/requirements.txt
   ```
3. Run:
   ```
   python3 ui/run.py
   ```
   Open http://127.0.0.1:7777/aid-ui or http://localhost:7777/aid-ui (Safari: either; binds IPv4 and IPv6 loopback). Also `/`.
4. Optional env: `GITHUB_TOKEN` (live Issues/Projects), `AID_GITHUB_REPO=owner/name`, `AID_MODEL` (Agno runs), `AID_CURSOR_SDK_URL` (right-rail Cursor SDK), `AID_GITHUB_STUB=1` (force demo GitHub).

Identity for plugin agents is `agents/*.md`. Leader profiles live in `agents/profiles/`. Hired engineers persist under `.aid/engineers/`. Profile edits autosave to `.aid/agents/<id>.json`. The leader hierarchy is built from those profiles, with typed edges `reports-to`, `owns-stage`, and `produces`. The AI Team Manager ribbon opens the leader profiles, the hierarchy, and the typed edges as settings. Hierarchy is a React Flow + Dagre chart on an infinite dotted grid. Node moves, edge rewires, and profile edits autosave to version-controlled files. `GET /api/org` returns the local `.aid/org.json` save when it exists; a GitHub hierarchy reload does not replace it. The center Development workspace opens Digital Twin. Switch Conceptual, Prototype, and Digital Twin above the chart. Tell A.I.D in chat the idea, the test, or the product; A.I.D writes the React Flow nodes and edges to `.aid/workspace/conceptual.json`, `.aid/workspace/prototype.json`, and `.aid/workspace/digital-twin.json`. Prototype harness nodes stay in the prototype file. After A.I.D writes a graph, drag a node and the move autosaves.
