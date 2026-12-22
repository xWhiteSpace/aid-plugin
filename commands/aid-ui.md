---
name: aid-ui
description: Run the local A.I.D web UI (ribbon, GitHub nav, hierarchy, digital thread, workspace, chat, optional terminal). GitHub Issues/Projects are source of truth. Agno AgentOS + A2A locally. No Control Plane Pro. No JointJS+.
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
5. Optional terminal: Cursor ribbon → Terminal. Off until you turn it on for the session. Shell works with no AI CLI. Install the Cursor CLI and sign in on your Mac before using Cursor CLI.

Identity for plugin agents is `agents/*.md`. Hired engineers persist under `.aid/engineers/`. Hierarchy is a dark React Flow + Dagre chart. Switch it top to bottom or left to right, drag cards, and rewire connections live. It is stored in `.aid/hierarchy.json`. Positions are stored in `.aid/canvases/hierarchy.layout.json`.

The digital thread reads `.aid/cache/index.sqlite` and shows stage lanes, drawers, and flow highlighting. Rebuild the index with `python3 scripts/aid_index.py`. Workspace canvases save as JSON Canvas files in `.aid/canvases/`.
