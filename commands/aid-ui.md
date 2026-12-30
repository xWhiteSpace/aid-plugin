---
name: aid-ui
description: Run the local A.I.D web UI (Microsoft-style ribbon, GitHub explorer, org chart, chat). GitHub Issues/Projects are source of truth. Agno AgentOS + A2A locally. No Control Plane Pro. No JointJS+.
---
Start the local A.I.D UI from this plugin.

1. From the plugin root, build the frontend once for the port 7777 server. For hot reload, keep the backend running and use `npm run dev` in `ui/frontend`, then open http://127.0.0.1:5173/:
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
4. Optional env: `GITHUB_TOKEN` (live Issues/Projects), `AID_GITHUB_REPO=owner/name`, `CURSOR_API_KEY` (Cursor account models for chat), `AID_CURSOR_SDK_URL` (optional custom chat URL), `AID_GITHUB_STUB=1` (force demo GitHub).
5. For chat, create a user API key on the Cursor dashboard API Keys page and set `CURSOR_API_KEY` before `python3 ui/run.py`. Restart the backend after setting the key. Do not put the key in the browser or in git.

The shell is a Microsoft-style ribbon over Panels: a repository file explorer on the left, center views, and chat on the right, with a 1px hairline between blocks. Identity for plugin agents is `agents/*.md`. Leader profiles live in `agents/profiles/`. Hired engineers persist under `.aid/engineers/`. Profile edits autosave to `.aid/agents/<id>.json`. The leader hierarchy is built from those profiles, with typed edges `reports-to`, `owns-stage`, and `produces`. The AI Team Manager ribbon opens leader profiles and typed edges as settings, and keeps AI Team and Hierarchy as center charts. Hierarchy is a React Flow + Dagre chart on an infinite dotted grid. Node moves, edge rewires, and profile edits autosave to version-controlled files. `GET /api/org` returns the local `.aid/org.json` save when it exists; a GitHub hierarchy reload does not replace it. Development holds Conceptual, Prototype, and Digital Twin. Tell A.I.D in chat the idea, the test, or the product; A.I.D writes the React Flow nodes and edges to `.aid/workspace/conceptual.json`, `.aid/workspace/prototype.json`, and `.aid/workspace/digital-twin.json`. Prototype harness nodes stay in the prototype file. After A.I.D writes a graph, drag a node and the move autosaves.
