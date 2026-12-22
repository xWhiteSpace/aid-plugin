# Local A.I.D web UI — design record

Adept UI-design skill. One shell: ribbon, GitHub nav, center views, chat rail. Code must follow this record.

Confirmed stack (user-locked, all-free): TypeScript, React, Vite, `@xyflow/react` + `@dagrejs/dagre` (MIT), `react-resizable-panels` Panels (MIT, the dockable layout — do not write a second one), Agno AgentOS + A2A Cards (Apache-2.0), GitHub Issues/Projects as source of truth. No JointJS+, no Control Plane Pro, no component kit. Icons are inline SVG. Chat prefers a local Cursor SDK endpoint when `AID_CURSOR_SDK_URL` is set; otherwise the same panel talks to AgentOS / a local stub.

## Layout

Ribbon on top, status on the bottom, and Panels between them. Panels are `react-resizable-panels`' `Workspace`, arranged like the MATLAB desktop: a toolstrip on top, a narrow side panel, a wide center document area, and a side or bottom tool. Blocks are not equal squares. Default wide layout is GitHub 240px, center fills the rest, Chat 320px. A software tab on the ribbon opens that software's window (GitHub → Projects, Cursor → Chat, AI Team Manager → AI Team). A command opens its own window. Drag a tab onto a block edge to dock it left, right, top, or bottom of that block; drop on the tab strip to stack it as another tab. The drop indicator covers the region the tab will occupy. Each pair of blocks is separated by a visible 8px divider. Drag the divider, or focus it and use the arrow keys, to resize the blocks on either side. The tab strip is the only title. There is no extra button row under the tabs. Ctrl+M moves the focused tab. The arrangement is saved in `localStorage` key `aid-ui-workspace-v2`. Reset layout restores the default. No overlapping chrome except modal dialogs and floating blocks the user tears out.

| Region | Position | Role |
|---|---|---|
| Ribbon | Top, full width, 152px | Office ribbon: tab strip 32px, then that tab's groups only. Tabs are the softwares (GitHub, Cursor, AI Team Manager). A software tab shows its sections and opens that software's window. A command opens its window, or adds the tab back if it was closed. Chat and Plan live on the ribbon only. |
| Panels | Between ribbon and status, fills the rest | MATLAB-style docked blocks of unequal size. Default (wide): GitHub 240px · center tabs · Chat 320px. Default (under 900px, only when nothing is saved): the same three blocks stacked. An 8px divider sits between neighboring blocks. While a tab is dragged, the library drop indicator shows the dock region. |
| Status | Bottom, 28px | Live vs stub: GitHub, Agno, A2A, chat adapter. Reset layout. |

Hidden until needed: Hire / Edit / Delete dialogs; confirm-delete; Preview file picker. A closed block comes back from its ribbon command. Side blocks collapse to their tab strip when the window is too narrow.

Primary vs supporting: the open blocks are the work. Ribbon focuses a block (and engineer CRUD). GitHub supplies source-of-truth context. Chat may cite visible issues. Any block can be resized by its divider, stacked as a tab, or docked to an edge. Side blocks stay narrower than the center.

Alignment: ribbon tabs left-aligned on the window chrome. The open tab's sections are left-aligned with 8px inner padding and 1px separators. Switching a software tab opens that software's window and shows its sections. A command opens its own window. Neighboring blocks are separated by an 8px divider. Density is compact. No extra UI kit: the ribbon, panels, and controls are styled in this record.

## Visual hierarchy

1. Selected software tab, its pressed command, and the selected window tab (what you are looking at).
2. Center content (board, chart, preview).
3. Selected GitHub issue in the left nav and issue chips in chat.
4. Status text and muted group labels.

One primary action per view: Projects → open issue; Hierarchy → rewire or place a node; AI Team → Hire Engineer (graph); Chat → Send; Preview → Open file.

Size, weight, position: ribbon icons 32px, command labels 11px/400, group labels 11px/600. Center title 20px/600. Body 13px/400. Status 11px.

## Spacing and type scale

Spacing: 4 / 8 / 12 / 16 / 24 / 32 (`--s1` … `--s5`). Corner radius: 4px on controls and tabs, 8px on cards, columns, bubbles, and dialogs. Ribbon height 152: tab strip 32 plus command band 120 (icon 32, wrapped command name, group label). Default GitHub block 240px, default Chat block 320px; both are starting sizes inside Panels, not fixed columns. Panel divider 8px. Status 28. Card padding 12, list row 32 tall, dialog padding 24. Ribbon tab hit target is at least 32px tall. Ribbon command hit target 76×80. Tab close hit target is at least 24px.

Type (`Segoe UI`, `system-ui`, sans-serif):

| Token | Size | Line | Weight | Use |
|---|---|---|---|---|
| caption | 11 | 16 | 400 | ribbon command name, status, chips |
| group | 11 | 16 | 600 | ribbon group label |
| body | 13 | 20 | 400 | lists, chat, forms |
| subtitle | 16 | 24 | 600 | pane titles, dialog titles |
| title | 20 | 28 | 600 | center heading |

Do not sprinkle ad-hoc pixels outside this scale and the ribbon/nav/rail constants.

## Colour and contrast

Finished dark desktop, not a wireframe. Surfaces are layered: app `#141414`, ribbon `#1A1A1A`, pane `#1E1E1E`, raised card `#252525`. Controls, cards, columns, bubbles, and dialogs use 4px or 8px corners. Native inputs, selects, and textareas use the same fill, border, and corner as the buttons. Target WCAG 2.2 AA (4.5:1 text, 3:1 UI).

| Token | Value | On | Ratio (target) |
|---|---|---|---|
| `--ink` | `#F2F2F2` | `--bg-pane` `#1E1E1E` | 14.8:1 |
| `--muted` | `#C4C4C4` | `#1E1E1E` | 9.6:1 |
| `--bg-app` | `#141414` | — | — |
| `--bg-ribbon` | `#1A1A1A` | — | — |
| `--bg-raised` | `#252525` | `--ink` | 13.6:1 |
| `--line` | `#6E6E6E` | — | 3.2:1 UI vs pane |
| `--accent` | `#6CB6FF` | `#1E1E1E` | 7.4:1 |
| `--accent-soft` | `#1A3A5C` | `--ink` | 9.1:1 |
| `--danger` | `#F1707A` | `#1E1E1E` | 6.1:1 |
| `--success` | `#6CCB7A` | `#1E1E1E` | 8.0:1 |
| `--focus` | `#6CB6FF` 2px solid, 2px offset | any | 3:1 UI |
| `--disabled` | `#8A8A8A` on `#141414` plus not-allowed cursor | — | not colour-only |
| kind USR | bar `#5C2E91` | — | |
| kind REQ | bar `#0A5EA8` | — | |
| kind FNC | bar `#0B6A0B` | — | |
| kind CMP | bar `#CA5010` | — | |
| kind UNT | bar `#038387` | — | |
| kind TST | bar `#C42B1C` | — | |

Selected software tab: `--bg-ribbon` fill joined to the command band, `--accent` label, weight 600, `--accent` 2px bottom bar, `aria-selected`. Other tabs: `--ink` on `--bg-app`. Selected ribbon command: `--accent-soft` fill, `--accent` 2px bottom bar, `--ink` label. Hover: `#2A2A2A`. Do not encode selection by colour alone (aria-selected / aria-pressed / aria-current).

## Every state

| State | What the user sees and can do |
|---|---|
| empty | Left nav: “No issues in this repository” + how to set token. Center Projects: empty columns with “No cards”. Hierarchy: “Hire an engineer or load GitHub issues”. Chat: “Ask about a visible issue. Drop an issue here.” Preview: “Open a chart, image, PDF, or HTML.” |
| loading | Pane skeleton stripes; ribbon stays clickable; Send disabled with “Sending”. Status shows “Loading GitHub…”. |
| error | Banner in the pane: message + Retry. Chat shows a failed bubble with Retry. Dialogs keep the form. |
| hover | Ribbon/list rows `#2A2A2A`. Org nodes get a 1px `--accent` outline. |
| focus | 2px `--focus` ring on every control; not colour-only. |
| disabled | `--disabled` ink, 0.5 opacity, `not-allowed`. Plugin agents cannot be deleted; Delete explains why. Mic disabled when Speech Recognition is missing. |
| selected | Software tab `aria-selected`. Ribbon command `aria-pressed`. Nav `aria-current`. Org node accent outline + selected class. |
| offline/stub | Status: “GitHub stub”, “Agno stub”, “Chat local”. Demo data is labelled Stub in the pane. |
| dirty | Hire/Edit Save enabled only when id+name are non-empty. |
| drop-target | Chat pane dashed `--accent` outline while dragging an issue. While a tab is dragged, the drop indicator covers the dock region. A divider uses `--accent` on hover, focus, and drag. |

## Keyboard and accessibility

Tab order: the selected software tab, then that tab's commands left to right, then left nav, center, chat (model, composer, send). Other software tabs are not tab stops (Left/Right moves them). Dialogs trap focus; first field focused on open; Escape closes; return focus to the command that opened it.

- Enter on a ribbon command activates it. Choosing a software tab opens that software's window. Chat takes focus in the message box.
- Left/Right on the tab strip changes software and shows only that tab's sections. Home/End go to the first/last software. Down moves into the first command of the open tab.
- Left/Right on a command move within the open tab only (across its sections). Home/End go to the first/last command on that tab. Up returns to the software tab. Arrows move focus; they do not run the command.
- Left nav: Up/Down between issues; Enter opens the Issues block.
- Panels tabs: arrow keys move between tabs in a block. Ctrl+M starts moving the focused tab; arrow keys pick the drop target, Enter drops it, Escape cancels. Delete or Backspace closes the focused tab.
- Panel divider: Tab to the divider. Left/Right on a vertical divider, or Up/Down on a horizontal divider, resize the blocks on either side.
- Org chart: Tab to a node, Enter selects. Delete on a selected edge disconnects it. Delete on a selected hired role is not global (use ribbon Delete Engineer).
- Chat: Enter sends, Shift+Enter newline. Drop or button inserts `#123` refs. Voice: Space on Mic starts/stops; result goes to the composer, never auto-sends.
- Live region `polite` on status and new assistant messages.
- Icons have `aria-label`. Meaningful images have alt. Kind colour is paired with the letters USR/REQ/FNC/CMP/UNT/TST.
- Hit targets ≥ 32px in the ribbon, ≥ 24px elsewhere.

Do not rely on pointer-only gestures: every drag-drop has an “Insert issue” control.

## Responsive breakpoints

| Width | Layout |
|---|---|
| ≥1280 | Ribbon full; the open software's sections fit. Default Panels: GitHub 240, center flex, Chat 320, side by side. |
| 900–1279 | Same default arrangement; blocks shrink with the window. The open tab's sections scroll-x. Tabs stay on one strip and scroll if needed. |
| <900 | First visit (no saved layout): GitHub, center, and Chat stacked. A saved layout is kept; collapsible side blocks collapse when they do not fit. The open tab's sections scroll horizontally; status wraps. Every software stays reachable from the tab strip. All commands reopen a closed block. |

## Cursor / chat

Composer, thread, model select, mic (Web Speech API, free), speak-last (speechSynthesis). Chat and Plan stay on the ribbon. Issue refs from visible GitHub issues. Adapter order: Cursor SDK URL → Agno AgentOS run → local stub. The panel is the same in all three; only the transport changes.

## Org / hierarchy

React Flow in its own dark canvas: `colorMode="dark"`, dotted `Background`, `Controls`, `MiniMap`, and the React Flow label. Dagre lays the same tree top to bottom or left to right. Department = group node; role = engineer node (plugin `agents/*.md` or hired); reporting = one parent edge, rewired live by dragging a handle or dragging the edge onto a new node; Delete on a selected edge disconnects it. A deliverable hangs off a role and is tagged with a GitHub issue number + V-model kind (USR, REQ, FNC, CMP, UNT, TST). Dragged positions are saved with the tree. GitHub Issues/Projects remain source of truth; local `.aid/org.json` is the offline cache.

## AI Team (center)

Not a card grid and not A2A JSON. The same dark React Flow canvas as Hierarchy (same MIT stack, no JointJS+):

- Agent node (240×112): **name** (subtitle 16/600), **role** (engineer id, caption), **department** (caption muted), **deliverable kinds** as USR/REQ/FNC/CMP/UNT/TST pills (letters + colour bar, not colour-only). Hire/Edit/Delete use `engineerId`, not the displayed role string.
- Department and root nodes (caption/subtitle) with hierarchy **edges** (root → department → agent).
- Layout is a row-major cluster grid (3 department columns, agents stacked only under their department). Nodes do not overlap. The canvas fits the graph; zoom stays at least 0.5 so names stay readable.
- Hire: toolbar + empty state. Edit: double-click agent or node Edit. Delete: node Delete on hired agents only (plugin agents disabled with reason). Ribbon Hire/Edit/Delete still open the same dialogs. Selected agent is `aria-selected` plus accent outline.
- Empty: “No engineers. Hire one to extend the plugin team.” Loading: skeleton in the pane. Error: banner + Retry.

## Safari

Bind loopback on **127.0.0.1 and ::1** so `http://127.0.0.1:7777/aid-ui` and `http://localhost:7777/aid-ui` both work (Safari often resolves localhost to IPv6). No Chrome-only APIs: drag-drop uses `text/plain`; Speech Recognition uses `webkitSpeechRecognition` when needed; height uses `%` with `dvh` fallback; `-webkit-user-select` / `-webkit-appearance` on graph and form controls. Flex `gap` and CSS grid only (Safari 14.1+). No `:has()`-only layout, no `oklch`, no File System Access API.
