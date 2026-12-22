---
name: aid-board
description: GitHub Project (v2) for A.I.D. The Issue Manager empties Backlog. Each issue is one piece of work. Agent-invoked from /issue-manager.
user-invocable: false
---

# Board (GitHub Project v2)

The board is a **view** of SSOT plus GitHub. Only the **Issue Manager** writes dashboards, system comments, and Workflow Status. Agents post signed notes. They do not move a card.

Each issue is one piece of work. It has no sub-issues and no steps to tick off. It waits only when a blocks link says so. An issue with no links can start.

The stage label names the kind of work. The stage suggests the team. A `team:` label overrides that.

Workflow Status: Backlog, Ready, In progress, In review, Done. Never skip. No proof, no move. The proof is a `/gate-` comment whose first line is the token. GitHub records the comment. The local script moves the card. Agents do not set the column themselves.

- `/gate-accept <size>` — AID. Form complete, stage and team present. Backlog to Ready. Size is tiny, small, standard or large.
- `/gate-start` — the team doing the work. Nothing blocking. Stack confirmed if the task writes code or tests. Ready to In progress.
- `/gate-submit` — the team doing the work. A linked PR or published records. In progress to In review.
- `/gate-review` — Quality, on larger jobs. The review verdict. Stays In review. `fail` returns the same issue to In progress.
- `/gate-approve` — test-master, or Quality if Verification did the work. Every claimed pass needs passing evidence. The signer's team must not have done the work. `fail` returns the issue to In progress. If there is a PR, approve allows the merge, and the card moves to Done after it.

Old names `/gate-Parent-accept`, `/gate-Parent-breakdown`, `/gate-Sub-issue-start`, `/gate-Sub-issue-review-accept` and `/gate-PR-accept` work as aliases for one release, on issues that have no sub-issues.

Done means: no column skipped, someone outside the team approved it, every claimed pass has passing evidence, records are published, and the PR is merged if it has one. An issue may be Done while its requirement is not yet proven.

A gate comment from someone who is not the owner, a member, or a collaborator is ignored.

## Commands

```
python3 <plugin>/scripts/vmodel_board.py .vmodel setup
python3 <plugin>/scripts/vmodel_board.py .vmodel check --body "..." --allowed SYS.2,SWE.3
python3 <plugin>/scripts/vmodel_board.py .vmodel attach 12 USR-APP-001 --kind Requirement --stage SYS.2 --what "Boil water"
python3 <plugin>/scripts/vmodel_board.py .vmodel gate --body "/gate-accept small" --issue 12 --signer AID
python3 <plugin>/scripts/vmodel_board.py .vmodel gate-sync --issue 12
python3 <plugin>/scripts/vmodel_board.py .vmodel migrate
python3 <plugin>/scripts/vmodel_board.py .vmodel note 12 "what I did, why, concern" --signer req-guardian
python3 <plugin>/scripts/vmodel_board.py .vmodel trail USR-APP-001
```

`migrate` first lists what it would do. Open sub-issues become normal issues with a relates-to link to the old parent. Closed ones are left alone. `--apply` writes the change. The log allows undo with `--undo`.

## Comments

1. **Dashboard** (`<!-- aid-dashboard -->`) — edited in place. The issue lists its column, stage, team, blockers, records and PR.
2. **System** (`<!-- aid-system -->`, starts with `[system]`) — Issue Manager. Column moves and gate results.
3. **Note** (`<!-- aid-note -->`) — one agent, 1–3 lines, signed. Never edit another agent's comment.

`.vmodel/board-log.jsonl` copies the same lines. Signer label is Issue Manager.
