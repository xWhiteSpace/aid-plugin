# Build team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| code | adept | it implements published units on the confirmed stack |
| TOL | tools-manager | the user confirmed the slot, with version, purpose and evidence |

## Authority
| Action | Who |
|---|---|
| write:code | adept |
| propose:TOL | tools-manager |

## Coordination
The leader assigns construction and tool records. tools-manager MUST NOT write product code, tests, STD or VOC.

## Dependencies
None. Work waits only where an issue says "blocked by". Code and tests still need a confirmed stack; that is a start condition, not an order between jobs.

## Teamwork
adept builds from published units and runs tests. tools-manager records only a stack the user confirmed. Neither mints record ids.

## Rules

### TEAM-build-01 Confirmed tools only
adept MUST follow the confirmed language and MUST integrate approved `library` or `api` TOL entries. tools-manager MUST NOT fill a slot the user did not confirm.
