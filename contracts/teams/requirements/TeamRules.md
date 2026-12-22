# Requirements team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| USR | req-guardian | who, why, spoken constraints, source, date and effort are present |
| REQ | req-guardian | it derives from a USR and acceptance is a pass/fail measure |
| RSH | researcher | the question, answer, sources and date are present |
| STD | researcher | a coding or naming standard is proposed for Records to publish |
| VOC | researcher | a vocabulary entry is proposed for Records to publish |

## Authority
| Action | Who |
|---|---|
| propose:USR | req-guardian |
| propose:REQ | req-guardian |
| propose:RSH | researcher |
| propose:STD | researcher |
| propose:VOC | researcher |

## Coordination
The leader assigns needs, requirements and research. A small job MAY go from AID straight to the member who owns that output.

## Dependencies
None. Work waits only where an issue says "blocked by".

## Teamwork
req-guardian owns needs and requirements. researcher owns cited research and reuse-scans. Research is never a requirement. A direction change needs the user.

## Rules

### TEAM-requirements-01 One ask, one bucket
Each ask MUST land in exactly one bucket: new requirement, amendment, defect, adjustment, implementation, design choice, or needs clarifying. Unrelated goals MUST NOT be merged into one USR.
