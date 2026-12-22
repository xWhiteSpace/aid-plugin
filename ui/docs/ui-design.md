# Local A.I.D web UI — design record

Adept UI-design skill. One shell: ribbon, GitHub nav, center views, chat rail. Code must follow this record.

Confirmed stack (user-locked, all-free): TypeScript, React, Vite, `@xyflow/react` + `@dagrejs/dagre` (MIT), `react-resizable-panels` Panels (MIT, the dockable layout — do not write a second one), Agno AgentOS + A2A Cards (Apache-2.0), GitHub Issues/Projects as source of truth. No JointJS+, no Control Plane Pro, no component kit. Icons are inline SVG. Chat prefers a local Cursor SDK endpoint when `AID_CURSOR_SDK_URL` is set; otherwise the same panel talks to AgentOS / a local stub.

## Layout

Ribbon on top, status on the bottom, and Panels between them. Panels are `react-resizable-panels`' `Workspace`: tabsets are blocks. Drag a tab onto an edge of another block to split, onto its tab list to stack, and drag the divider to resize. Collapse and Full sit on each block's toolbar. Full covers the other blocks; Restore puts them back. Ctrl+M (keyboard move) moves the focused tab. The arrangement is saved in `localStorage` key `aid-ui-workspace-v2`. Reset layout restores the default. No overlapping chrome except modal dialogs and floating blocks the user tears out.

| Region | Position | Role |
|---|---|---|
| Ribbon | Top, full width, 152px | Dark ribbon: tab strip 32px, then that tab's groups only. Tabs are the softwares (GitHub, Cursor, AI Team Manager). A tab shows its sections (group label under the cluster). It does not show the other softwares. 32px icon, 11px name under the icon. A command focuses that block, or adds the tab back if it was closed. |
| Panels | Between ribbon and status, fills the rest | Blocks, not a fixed 3-column grid. Default (wide): GitHub 240px · center tabs · Chat 320px. Default (under 900px, only when nothing is saved): the same three blocks stacked. Center tabs: Projects (selected), Issues, Repository, Preview, Hierarchy, AI Team. GitHub and Chat start collapsible. An 8px divider sits between neighboring blocks. |
| Status | Bottom, 28px | Live vs stub: GitHub, Agno, A2A, chat adapter. Reset layout. |

Hidden until needed: Hire / Edit / Delete dialogs; confirm-delete; Preview file picker. A closed block comes back from its ribbon command. Side blocks collapse to their tab strip when the window is too narrow.

Primary vs supporting: the open blocks are the work. Ribbon focuses a block (and engineer CRUD). GitHub supplies source-of-truth context. Chat may cite visible issues. Any block can be resized, stacked, split, collapsed, or expanded to fill the panels.

Alignment: ribbon tabs left-aligned on the window chrome. The open tab's sections are left-aligned with 8px inner padding. Switching a tab only changes which sections are on the ribbon; it does not change the center. A command does. Neighboring blocks are separated by the standard 8px divider. Density is compact. The tab is the pane title; do not repeat it as a second heading. No extra UI kit: the ribbon, panels, and controls are styled in this record.

### Standard divider

One desktop splitter between every pair of blocks, including after a split, stack, collapse, or narrow stacked layout.

- `Workspace` renders a real `Separator` from `renderSeparator`, sized from the split orientation.
- Track: 8px, filled with `--bg-app`, so neighboring blocks stay visually separate.
- Resting mark: 1px `--line` down the center of the track.
- Hover, keyboard focus, and drag: the 1px line uses `--accent`. The whole 8px track does not flash solid accent.
- Cursor: `col-resize` on a vertical divider, `row-resize` on a horizontal divider.
- Hit target is the 8px track itself, so tab drag and pane resize do not fight.
- Keyboard: Tab to the divider; Left/Right on a vertical divider, or Up/Down on a horizontal divider, resize the blocks on either side.

## Visual hierarchy

1. Selected software tab, its pressed command, and the selected window tab (what you are looking at).
2. Center content (board, chart, preview, issue detail).
3. Selected GitHub issue in the left nav and issue chips in chat.
4. Status text and muted group labels.

One primary action per view: Projects → open issue; Hierarchy → rewire or place a node; AI Team → Hire Engineer (graph); Chat → Send; Preview → Open file.

Size, weight, position: ribbon icons 32px, command labels 11px/400, group labels 11px/600. Pane heading 16px/600. Body 13px/400. Status 11px.

## Spacing and type scale

Spacing: 4 / 8 / 12 / 16 / 24 / 32 (`--s1` … `--s6`). Corner radius: 8px on controls and tabs (`--radius`), 12px on cards, columns, bubbles, and dialogs (`--radius-card`). Ribbon height 152: tab strip 32 plus command band 120 (icon 32, wrapped command name, group label). Default GitHub block 240px, default Chat block 320px; both are starting sizes inside Panels, not fixed columns. Divider 8px. Status 28. Card padding 12, list row 36 tall, dialog padding 24. Ribbon tab hit target is at least 32px tall. Ribbon command hit target 76×80. Block toolbar buttons are at least 24px.

Type (`Segoe UI`, `system-ui`, sans-serif):

| Token | Size | Line | Weight | Use |
|---|---|---|---|---|
| caption | 11 | 16 | 400 | ribbon command name, status, chips |
| group | 11 | 16 | 600 | ribbon group label |
| body | 13 | 20 | 400 | lists, chat, forms |
| subtitle | 16 | 24 | 600 | pane titles, dialog titles |
| title | 20 | 28 | 600 | view heading inside a pane |

Do not sprinkle ad-hoc pixels outside this scale and the ribbon/nav/rail/divider constants.

## Colour and contrast

Finished dark desktop. Surfaces are layered: app `#141414`, ribbon `#1A1A1A`, pane `#1E1E1E`, raised card `#252525`. Controls, cards, columns, bubbles, and dialogs use 8px or 12px corners. Native inputs, selects, and textareas use the same fill, border, and corner as the buttons. Target WCAG 2.2 AA (4.5:1 text, 3:1 UI).

| Token | Value | On | Ratio (target) |
|---|---|---|---|
| `--ink` | `#F2F2F2` | `--bg-pane` `#1E1E1E` | 14.8:1 |
| `--muted` | `#C4C4C4` | `#1E1E1E` | 9.6:1 |
| `--bg-app` | `#141414` | — | — |
| `--bg-ribbon` | `#1A1A1A` | — | — |
| `--bg-pane` | `#1E1E1E` | — | — |
| `--bg-raised` | `#252525` | `--ink` | 13.6:1 |
| `--line` | `#6E6E6E` | — | 3.2:1 UI vs pane |
| `--accent` | `#6CB6FF` | `#1E1E1E` | 7.4:1 |
| `--accent-soft` | `#1A3A5C` | `--ink` | 9.1:1 |
| `--danger` | `#F1707A` | `#1E1E1E` | 6.1:1 |
| `--success` | `#6CCB7A` | `#1E1E1E` | 8.0:1 |
| `--focus` | `#6CB6FF` 2px solid, 2px offset | any | 3:1 UI |
| `--disabled` | `#8A8A8A` on `#141414` plus not-allowed cursor | — | not colour-only |
| kind USR | bar `#C4A5F5` | — | |
| kind REQ | bar `#6CB6FF` | — | |
| kind FNC | bar `#6CCB7A` | — | |
| kind CMP | bar `#F0A36B` | — | |
| kind UNT | bar `#5ED0D4` | — | |
| kind TST | bar `#F1707A` | — | |

Selected software tab: `--bg-ribbon` fill joined to the command band, `--accent` label, weight 600, `--accent` 2px bottom bar, `aria-selected`. Other tabs: `--ink` on `--bg-app`. Selected ribbon command: `--accent-soft` fill, `--accent` 2px bottom bar, `--ink` label. Hover: `#2A2A2A`. Do not encode selection by colour alone (aria-selected / aria-pressed / aria-current).

## Every state

| State | What the user sees and can do |
|---|---|
| empty | Left nav: “No issues in this repository” + how to set token. Center Projects: empty columns with “No cards”. Hierarchy: “Hire an engineer or load GitHub issues”. Chat: “Ask about a visible issue. Drop an issue here.” Preview: “Open a chart, image, PDF, or HTML.” Repository with no selection: “Select a repository in the GitHub nav.” |
| loading | Pane skeleton stripes; ribbon stays clickable; Send disabled with “Sending”. Status shows “Loading GitHub…”. |
| error | Banner in the pane: message + Retry. Chat shows a failed bubble with Retry. Dialogs keep the form. |
| hover | Ribbon/list rows `#2A2A2A`. Cards and org nodes get a 1px `--accent` outline. Divider line turns `--accent`. |
| focus | 2px `--focus` ring on every control; not colour-only. Divider uses `--accent` line plus the focus ring. |
| disabled | `--disabled` ink, 0.5 opacity, `not-allowed`. Plugin agents cannot be deleted; Delete explains why. Mic disabled when Speech Recognition is missing. |
| selected | Software tab `aria-selected`. Ribbon command `aria-pressed`. Nav `aria-current`. Org node accent outline + selected class. |
| offline/stub | Status: “GitHub stub”, “Agno stub”, “Chat local”. Demo data is labelled Stub in the pane. |
| dirty | Hire/Edit Save enabled only when id+name are non-empty. |
| drop-target | Chat pane dashed `--accent` outline while dragging an issue. While a tab is dragged, the drop indicator covers the dock region. |

## Keyboard and accessibility

Tab order: the selected software tab, then that tab's commands left to right, then left nav, center, chat (model, mode, composer, send). Other software tabs are not tab stops (Left/Right moves them). Dialogs trap focus; first field focused on open; Escape closes; return focus to the command that opened it.

- Enter on a ribbon command activates it. Choosing a software tab does not.
- Left/Right on the tab strip changes software and shows only that tab's sections. Home/End go to the first/last software. Down moves into the first command of the open tab.
- Left/Right on a command move within the open tab only (across its sections). Home/End go to the first/last command on that tab. Up returns to the software tab. Arrows move focus; they do not run the command.
- Left nav: Up/Down between issues; Enter opens the Issues block.
- Panels tabs: arrow keys move between tabs in a block. Ctrl+M starts moving the focused tab; arrow keys pick the drop target, Enter drops it, Escape cancels. Delete or Backspace closes the focused tab.
- Divider: Tab to the divider. Left/Right on a vertical divider, or Up/Down on a horizontal divider, resize the blocks on either side.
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
| <900 | First visit (no saved layout): GitHub, center, and Chat stacked. A saved layout is kept; collapsible side blocks collapse when they do not fit. The open tab's sections scroll horizontally; status wraps. Every software stays reachable from the tab strip. All commands reopen a closed block. The same 8px divider sits between stacked blocks. |

## Cursor / chat

Composer, thread, Plan/Chat toggle, model select, mic (Web Speech API, free), speak-last (speechSynthesis). Issue refs from visible GitHub issues. Adapter order: Cursor SDK URL → Agno AgentOS run → local stub. The panel is the same in all three; only the transport changes. Bubbles are rounded; user bubbles use `--accent-soft`.

## GitHub views

- Left nav: repository rows, issue rows with kind + number + title, project rows, Insert issue.
- Repository: name, description, GitHub link, and counts of issues and projects.
- Issues: list on the left of the pane, detail on the right (or below when the pane is narrow): number, title, state, kind, labels, body.
- Projects: columns with raised cards. Each card shows kind, title, and issue number. Clicking the card or the issue number opens the issue.

## Org / hierarchy

React Flow on a dark dotted grid. The view toggle lays the same tree top to bottom or left to right. Department = group node; role = engineer node (plugin `agents/*.md` or hired); reporting = one parent edge, rewired live by dragging a handle or dragging the edge onto a new node; Delete on a selected edge disconnects it. A deliverable hangs off a role and is tagged with a GitHub issue number + V-model kind (USR, REQ, FNC, CMP, UNT, TST). Dragged positions are saved with the tree. GitHub Issues/Projects remain source of truth; local `.aid/org.json` is the offline cache. Nodes are rounded raised cards.

## AI Team (center)

Not a card grid and not A2A JSON. A React Flow graph on the same dark canvas (same MIT stack, no JointJS+):

- Agent node (240×168): **name** (subtitle 16/600), **role** (engineer id, caption), **department** (caption muted), **deliverable kinds** as USR/REQ/FNC/CMP/UNT/TST pills (letters + colour bar, not colour-only). Hire/Edit/Delete use `engineerId`, not the displayed role string.
- Department and root nodes (caption/subtitle) with hierarchy **edges** (root → department → agent).
- Layout is a row-major cluster grid (3 department columns, agents stacked only under their department). Nodes do not overlap. Initial viewport is zoom 0.85 pinned to the A.I.D root so names stay ≥13px; pan down for later rows.
- Hire: toolbar + empty state. Edit: double-click agent or node Edit. Delete: node Delete on hired agents only (plugin agents disabled with reason). Ribbon Hire/Edit/Delete still open the same dialogs. Selected agent is `aria-selected` plus accent outline.
- Empty: “No engineers. Hire one to extend the plugin team.” Loading: skeleton in the pane. Error: banner + Retry.

## Safari

Bind loopback on **127.0.0.1 and ::1** so `http://127.0.0.1:7777/aid-ui` and `http://localhost:7777/aid-ui` both work (Safari often resolves localhost to IPv6). No Chrome-only APIs: drag-drop uses `text/plain`; Speech Recognition uses `webkitSpeechRecognition` when needed; height uses `%` with `dvh` fallback; `-webkit-user-select` / `-webkit-appearance` on graph and form controls. Flex `gap` and CSS grid only (Safari 14.1+). No `:has()`-only layout, no `oklch`, no File System Access API.
