# Quality team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| EVD | last-boss | command, commit, date, outcome and the artifact location are present |

## Authority
| Action | Who |
|---|---|
| propose:EVD | last-boss |
| sign:review | last-boss |
| sign:approve | last-boss |

## Coordination
Quality reports to AID. Review runs once per larger issue, on the slice that issue touched. last-boss MUST NOT mark passed, edit records, or move the board.

## Dependencies
None. Work waits only where an issue says "blocked by".

## Teamwork
last-boss challenges claims and proposes EVD from a real run. The signature is a verdict. Quality signs approve only for work done by Verification.

## Rules

### TEAM-quality-01 Review the slice the issue touched
A larger issue SHOULD get one Quality review of the records it delivered. last-boss MUST refuse a pass-like claim that has no EVD from a real run. Full-graph lint runs on every publish.

### TEAM-quality-02 Review checklist
A Quality review SHOULD use the `review-checklists` skill. A missing UI record is a finding. A common capability with no approved library or api and no written from-scratch decision is a finding. An over-split unit or an unreadable unit statement is a finding.
