---
name: issue
description: A.I.D asks the person and the agents the same five questions, then files one issue. Agent-invoked from /issue.
user-invocable: false
---

# /issue

The person talks to **A.I.D**. A.I.D talks to the agents. The Issue Manager does not answer the person.

Ask the person, in order, and keep their words. Each answer is 1–3 lines. If an answer is empty, longer than three lines, or When is not a stage id from `EngineeringStage.md`, ask that question again. Do not rewrite it.

1. What — the change, or the behavior that is wrong
2. Why — the person and the moment
3. When — one stage id from `EngineeringStage.md` (plugin default if that file is missing)
4. Criteria — a pass or fail check
5. How — a few sentences of approach

Then ask each agent those same five questions. Their answers are 1–3 lines from the repo, posted as a signed note on the issue.

Only after both sets, propose Kind, and wait for a yes.

- Requirement files as SYS.1. Then run `aid-usr-flow` and publish a USR.
- Fix files as SUP.9. Stop before minting a USR.

If a request has parts that can be delivered separately, suggest splitting it into separate issues. The person decides.

On confirm, file the issue with `gh issue create`. Title is the first line of What. Body is Kind plus the five headings, in the same shape as the GitHub form. Reply with the issue number and URL. Tell the Issue Manager the kind and the stage. Do not open sub-issues. Do not move Workflow Status.

`/issue 123` continues an issue filed from the form. Confirm the kind with the person. If When names a stage that is not on the list, A.I.D tells the person the gap. The person's words stay as filed.

After confirm, the gate comments are:

- `/gate-accept <size>` on the issue. AID. Moves Backlog to Ready when the form, stage and team are present.
- Later gates are `/gate-start`, `/gate-submit`, `/gate-review` and `/gate-approve`, as in the `aid-board` skill.
