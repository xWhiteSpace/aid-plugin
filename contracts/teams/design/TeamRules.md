# Design team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| FNC | functional-specs | one observable behaviour, with inputs, rule and output |
| API | functional-specs | every field has a type and a description, and contract_version is set |
| CMP | system-designer | each function in scope is allocated to one component |
| INT | system-designer | a seam exists only where a call, route or message crosses components |
| UNT | unit-designer | the split test holds and the statement is in / behaviour / out |
| UI | unit-designer | a user-facing unit has a recorded UI design |

## Authority
| Action | Who |
|---|---|
| propose:FNC | functional-specs |
| propose:API | functional-specs |
| propose:CMP | system-designer |
| propose:INT | system-designer |
| propose:UNT | unit-designer |

## Coordination
The leader assigns functions, components and units. A missing UI record is a review finding.

## Dependencies
None. Work waits only where an issue says "blocked by".

## Teamwork
functional-specs owns functions and APIs. system-designer owns components and seams. unit-designer owns units and the UI record. A screen that only displays a stored field MUST NOT own the function that computes it.

## Rules

### TEAM-design-01 Unit split and readable statements
A new UNT MUST be earned only when that piece can change, be reused, or be tested on its own. The UNT statement MUST be in / behaviour / out in one or two plain sentences.
