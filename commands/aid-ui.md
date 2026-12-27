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

The shell is a Microsoft-style ribbon over Panels: a repository file explorer on the left, center views, and chat on the right, with a 1px hairline between blocks. Identity for plugin agents is `agents/*.md`. Hired engineers persist under `.aid/engineers/`. Hierarchy is a React Flow + Dagre chart on an infinite dotted grid. Switch it top to bottom or left to right, drag cards, and rewire connections live. It is stored as a GitHub issue when a token is present, else `.aid/org.json`.
