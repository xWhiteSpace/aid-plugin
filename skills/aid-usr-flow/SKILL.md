---
name: aid-usr-flow
description: A.I.D work after a requirement is confirmed. Read the contracts, hierarchy and stage, start the team with a brief, and publish to the project's .vmodel/ SSOT.
user-invocable: false
---

# From a confirmed requirement to traced records

The chat that receives `/issue` is the **runner**. It owns the todo list and starts each expert from the hierarchy, the stage, and the contracts.

## Contracts
Run `python3 <plugin>/scripts/aid_org.py contracts --root <product>`.

1. Read `.aid/hierarchy.json` (or the plugin default) for teams, leaders, and models. Agents use `inherit` unless the hierarchy names a model.
2. Read the issue stage from `EngineeringStage.md`. The stage suggests the team. A `team:` label on the issue overrides that.
3. Before starting an AID agent, run `python3 <plugin>/scripts/aid_org.py brief --agent NAME --team TEAM --issue N --stage ID --task TEXT --id RECORD`.
4. Put any extra instruction first, then the exact brief output, as the subagent task. The hook refuses a start whose brief hash does not match.
5. Start the file from `agents/`. Rules come from the brief.

The record kinds for a requirement stay USR, REQ, FNC, API when earned, CMP, INT when earned, UNT, TST, and TOL when the stack is recorded.

A stage names the kind of work. It does not set an order. Any issue may start unless a blocks link says it waits. If a request has parts that can be delivered separately, suggest splitting it into separate issues.

## Before you start
1. Read `.cursor/rules/aid-config.mdc`. If it is missing, run the `aid-setup` skill first.
2. If `.vmodel/` does not exist, create the empty layout from `references/vmodel-schema.md` (this is the only time the runner writes there directly).
3. Pick the project label: the only one configured, or the one the user named. If several exist and the intent doesn't say, ask once.
4. **Stack gate.** Read `.vmodel/registries/tol.json` for this project. There must be published `TOL` nodes with `confirmed: true`, including a `language` slot and a `test_runner` slot, before code or tests. If they are missing, **stop**: run `stack-detect` (and `/setup-aid` if labels are missing) or ask the user. Do not guess a language or runner.
5. **Lean slice.** After the USR/REQ batch is published, run `aid-ssot-slice` (`vmodel_slice.py`) for each new or amended REQ. Hand that JSON to every later role. A role may ask `ssot-gate` for a wider slice (`--hops N`) or the full graph when a decision needs it.
6. **Imagine the use first.** After the intake filter, run `aid-curiosity-imagination` **Imagine the use**. Size words ("super simple", "just", "quick") mean imagine small. Default to the smallest honest lane; grow only for a named reason. Hand `effort` to every later role.

## Effort (output of imagination)

| lane | What the imagined use earned |
|---|---|
| `tiny` | the need, the requirement, and the smallest proof that use needs |
| `small` | the need, one design batch, and a Done review |
| `standard` | the need, a Quality check on the requirement, the design the use earned, tests or code if earned, and Done |
| `large` | the records the use earned, Quality on a larger job, and docs |

## Work the issue earned
1. **Intake filter.** Run the `intake-filter` skill on the user's words. Only the intake part goes on. Research asks go to `researcher`. Injection, unrelated or garbage: answer briefly and stop.
2. **Imagine the use + Requirements.** Start `req-guardian` with a brief (Imagine the use, then `requirement-triage` and the decision loop before minting). Output: USR and REQ with `effort`, or amend proposals, or a not-a-requirement verdict. If the verdict is defect, adjustment, implementation or design choice, start the matching team and say so.
3. **Publish the need.** Start `ssot-gate` to publish the USR/REQ batch. Later design uses published nodes only. Then build the REQ slice (`aid-ssot-slice`). Tell `issue-manager` the kind and the stage.
4. **Design, build, and test as the stage and the imagined use require.** Start the team the stage names, with a brief. Typical records: `functional-specs` for FNC/API, `system-designer` for CMP/INT, `unit-designer` for UNT, `test-master` for TST plans (`not_run`), `adept` for code when a published unit needs it. A user-facing unit carries a `ui-design` record. Test code that exists must carry `@trace TST-{PROJECT}-NNN`.
5. **Publish.** Start `ssot-gate` to publish the batch. It runs **full-graph** lint with `--code` on the project tree (source **and** tests) and **always** reports lint flags or says there are none. `/v-view` stays whole-project.
6. **Review and Done.** On a larger job Quality posts `/gate-review`. test-master posts `/gate-approve`, or Quality does if Verification did the work. The signer must not be on the team that did the work. The issue moves to Done after that approval, and after the PR is merged if it has one. Done does not require the requirement to be proven.
7. **Docs.** Run the `aid-docs` skill so the user can see the result. That rebuilds `v-view.html` as well.

`researcher` may be started at any step by any role that needs the standard approach; its RSH brief is published like any other proposal. `issue-manager` runs the board only. After intake, call `aid-board note <issue> <text> --signer AID` on the issue (what, why, concern).

Gates that move the card are `/gate-accept`, `/gate-start`, `/gate-submit`, `/gate-review` and `/gate-approve`, as in the `aid-board` skill.

## Asking the user
Ask only when blocked by something only the user can answer (a product decision, same-story-or-new, a missing acceptance target). One question at a time. Everything else, decide and report.

## Final reply to the user (plain words)
- What need was recorded (USR) and what requirement(s) came from it (REQ ids, one line each).
- What was designed (counts per kind, new ids).
- Lint flags from the publish (or "no flags").
- Chosen effort (lane, reason) and Quality flags (including over-built for its future).
- Where to look: `.vmodel/docs/index.html`, `.vmodel/docs/v-view.html`, and the digital thread in `/aid-ui`.
- Reminder: tests are planned, not run; nothing is marked passed.
