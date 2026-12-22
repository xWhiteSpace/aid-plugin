# Records team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| published records | ssot-gate | schema, ids, links, versions and isolation hold |
| board | issue-manager | columns move only with the proof that gate requires |

## Authority
| Action | Who |
|---|---|
| publish | ssot-gate |
| board | issue-manager |

## Coordination
The leader assigns publish and board work. Exactly one agent in the organization holds `publish`.

## Dependencies
None. Work waits only where an issue says "blocked by".

## Teamwork
ssot-gate accepts or refuses proposals and publishes. issue-manager runs the board. issue-manager MUST NOT answer the person, classify the issue, design, code, or test. The board is not published truth.

## Rules

### TEAM-records-01 One publisher on this team
Only ssot-gate MAY hold `publish`. issue-manager MUST NOT write `.vmodel/` registries.
